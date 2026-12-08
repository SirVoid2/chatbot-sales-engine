import { parse } from "csv-parse/sync";
import { z } from "zod";
import { audit, get, insert, list, rpc, update } from "./db";
import {
  botConfig,
  checkCampaignSize,
  checkSend,
  emailOutput,
  prospectInput,
  Row,
} from "./model";
import { mock } from "./env";
import { generateEmail, generateConfig } from "./groq";
import { research } from "./research";
import { sendMail } from "./gmail";
import {enqueue,ensureSubscribed} from './dispatch';
import {withPurchaseLink} from './offer-link';
import {
  checkout,
  downloadUrl,
  fulfillDemo,
  packageDelivery,
} from "./payments";
const id = (v: unknown) => z.uuid().parse(v);
async function editableCampaign(owner: string, campaignId: unknown) {
  if (!campaignId) return;
  const c = await get("campaigns", String(campaignId), owner);
  if (["confirmed", "sent"].includes(String(c.status)))
    throw new Error("Confirmed campaigns are immutable");
  return c;
}
export async function approveCampaign(
  owner: string,
  campaignId: string,
  confirm: boolean,
) {
  const c = await get("campaigns", campaignId, owner);
  if (!["draft", "approved"].includes(String(c.status)))
    throw new Error("Campaign cannot be changed");
  const prospects = (await list("prospects", owner)).filter(
    (p) => p.campaign_id === c.id,
  );
  const drafts = await list("email_drafts", owner);
  if (
    !prospects.length ||
    prospects.some(
      (p) =>
        !drafts.some(
          (d) =>
            d.prospect_id === p.id &&
            d.campaign_id === c.id &&
            d.status === "approved",
        ),
    )
  )
    throw new Error("Approve one draft per prospect first");
  if (confirm && c.status !== "approved")
    throw new Error("Approve the campaign first");
  if (mock())
    await update("campaigns", c.id, owner, {
      status: confirm ? "confirmed" : "approved",
      confirmed_at: confirm ? new Date().toISOString() : null,
    });
  else
    await rpc("approve_campaign", {
      p_owner: owner,
      p_campaign: c.id,
      p_confirm: confirm,
    });
}
export async function sendDraft(owner: string, draft: Row) {
  const c = await get("campaigns", String(draft.campaign_id), owner);
  const p = await get("prospects", String(draft.prospect_id), owner);
  const suppressed = (await list("suppressions", owner, true)).some(
    (s) => s.email === p.email,
  );
  checkSend(draft, c, p, suppressed);
  if (mock()) {
    if (draft.status !== "approved") throw new Error("Already claimed");
    draft.status = "sending";
  } else if (!(await rpc("claim_send", { p_owner: owner, p_draft: draft.id })))
    throw new Error("Send blocked: suppression, status or duplicate claim");
  try {
    const result = await sendMail(
      owner,
      String(p.email),
      String(draft.subject),
      withPurchaseLink(String(draft.body),owner,draft.id),true,()=>ensureSubscribed(owner,String(p.email)),
    );
    if (mock()) {
      await update("email_drafts", draft.id, owner, {
        status: "sent",
        sent_at: new Date().toISOString(),
        gmail_message_id: result.id,
      });
      await insert("email_events", owner, {
        draft_id: draft.id,
        status: "sent",
        message_id: result.id,
      });
    } else
      await rpc("finish_send", {
        p_owner: owner,
        p_draft: draft.id,
        p_message: result.id,
        p_status: "sent",
      });
  } catch {
    if (mock())
      await update("email_drafts", draft.id, owner, { status: "uncertain" });
    else
      await rpc("finish_send", {
        p_owner: owner,
        p_draft: draft.id,
        p_message: null,
        p_status: "uncertain",
      });
    throw new Error(
      "Send outcome requires manual review; automatic retries are blocked",
    );
  }
}
export async function act(
  owner: string,
  input: Record<string, unknown>,
): Promise<unknown> {
  const action = z.string().parse(input.action);
  let result: unknown = { ok: true };
  switch (action) {
    case "campaign.create": {
      const name = z.string().min(1).max(160).parse(input.name);
      result = await insert("campaigns", owner, { name, status: "draft" });
      break;
    }
    case "prospect.import": {
      if (input.attestation !== true)
        throw new Error(
          "Confirm that contacts were user-provided, not purchased or harvested",
        );
      const campaign = id(input.campaign_id);
      await editableCampaign(owner, campaign);
      const csv = z.string().max(120000).parse(input.csv);
      const rows = parse(csv, {
        columns: true,
        skip_empty_lines: true,
        bom: true,
        trim: true,
      }) as Record<string, string>[];
      const prospects = z
        .array(prospectInput)
        .min(1)
        .max(50)
        .parse(rows.map((p) => ({ ...p, campaign_id: campaign })));
      const existing = await list("prospects", owner);
      checkCampaignSize(
        existing.filter((p) => p.campaign_id === campaign).length +
          prospects.length,
      );
      const emails = new Set(existing.map((p) => p.email));
      for (const p of prospects) {
        if (emails.has(p.email))
          throw new Error("Duplicate email in import or existing prospects");
        emails.add(p.email);
      }
      if (mock()) {
        for (const p of prospects)
          await insert("prospects", owner, {
            ...p,
            status: "new",
            research: "",
          });
        await update("campaigns", campaign, owner, { status: "draft" });
      } else {
        const { admin } = await import("./db");
        const { error } = await admin()
          .from("prospects")
          .insert(prospects.map((p) => ({ ...p, owner_id: owner })));
        if (error) throw error;
      }
      result = { imported: prospects.length };
      break;
    }
    case "prospect.edit": {
      const p = await get("prospects", id(input.id), owner);
      await editableCampaign(owner, p.campaign_id);
      const values = prospectInput.omit({ campaign_id: true }).parse(input);
      result = await update("prospects", p.id, owner, {
        ...values,
        research: "",
        status: "new",
      });
      for (const d of (await list("email_drafts", owner)).filter(
        (d) => d.prospect_id === p.id,
      ))
        await update("email_drafts", d.id, owner, { status: "draft" });
      break;
    }
    case "prospect.research": {
      const p = await get("prospects", id(input.id), owner);
      await editableCampaign(owner, p.campaign_id);
      result = await update("prospects", p.id, owner, {
        research: mock()
          ? `Fictional demonstration business: ${p.name}. No external website was contacted.`
          : await research(String(p.website)),
        status: "researched",
      });
      break;
    }
    case "draft.generate": {
      const campaign = id(input.id);
      await editableCampaign(owner, campaign);
      const prospects = (await list("prospects", owner)).filter(
        (p) => p.campaign_id === campaign,
      );
      if (!prospects.length) throw new Error("Import prospects first");
      const existing = await list("email_drafts", owner);
      const pending=prospects.filter(p=>!existing.some(d=>d.prospect_id===p.id&&d.campaign_id===campaign));
      const batch=pending.slice(0,z.number().int().min(1).max(50).default(50).parse(input.batchSize));
      for (const p of batch) {
        const email = await generateEmail(p);
        await insert("email_drafts", owner, {
          campaign_id: campaign,
          prospect_id: p.id,
          ...email,
          status: "draft",
        });
      }
      result={remaining:pending.length-batch.length,total:prospects.length};
      break;
    }
    case "draft.edit": {
      const d = await get("email_drafts", id(input.id), owner);
      await editableCampaign(owner, d.campaign_id);
      if (["sending", "sent", "uncertain"].includes(String(d.status)))
        throw new Error("Draft is immutable");
      result = await update("email_drafts", d.id, owner, {
        ...emailOutput.parse(input),
        status: "draft",
      });
      await update("campaigns", String(d.campaign_id), owner, {
        status: "draft",
      });
      break;
    }
    case "draft.approve": {
      const d = await get("email_drafts", id(input.id), owner);
      await editableCampaign(owner, d.campaign_id);
      if (d.status !== "draft")
        throw new Error("Only an editable draft can be approved");
      await update("email_drafts", d.id, owner, { status: "approved" });
      break;
    }
    case "campaign.approve":
      await approveCampaign(owner, id(input.id), false);
      break;
    case "campaign.confirm": {
      if (input.confirmation !== "CONFIRM CAMPAIGN")
        throw new Error("Type CONFIRM CAMPAIGN to confirm");
      await approveCampaign(owner, id(input.id), true);
      break;
    }
    case 'campaign.launch':{
      if(input.confirmation!=='SEND APPROVED EMAILS')throw Error('Type SEND APPROVED EMAILS to launch');
      const campaignId=id(input.id);
      if(mock()){
        const campaign=await get('campaigns',campaignId,owner);
        if(campaign.status==='approved')await approveCampaign(owner,campaignId,true);
      }
      await enqueue(owner,campaignId);result={queued:true};break;
    }
    case "campaign.send": {
      if (input.confirmation !== "SEND APPROVED EMAILS")
        throw new Error("Type SEND APPROVED EMAILS to send");
      const c = await get("campaigns", id(input.id), owner);
      if (c.status !== "confirmed")
        throw new Error("Final campaign confirmation is required");
      if(c.dispatch_state)throw Error('Campaign dispatch is managed by the automatic sender.');
      const drafts = (await list("email_drafts", owner)).filter(
        (d) => d.campaign_id === c.id && d.status === "approved",
      );
      for (const d of drafts) await sendDraft(owner, d);
      const remaining = (await list("email_drafts", owner)).filter(
        (d) => d.campaign_id === c.id && d.status !== "sent",
      );
      if (!remaining.length)
        await update("campaigns", c.id, owner, { status: "sent" });
      break;
    }
    case "checkout":
      result = await checkout(owner, id(input.id));
      break;
    case "payment.simulate": {
      if (!mock()) throw new Error("Mock operation unavailable");
      const d = await fulfillDemo(owner, id(input.id));
      result = await packageDelivery(owner, d.id);
      break;
    }
    case "delivery.package":
      result = await packageDelivery(owner, id(input.id));
      break;
    case "delivery.download":
      result = { url: await downloadUrl(owner, id(input.id)) };
      break;
    case "bot.suggest": {
      const b = await get("chatbots", id(input.id), owner);
      if (mock()) {
        result = { config: b.config };
        break;
      }
      result = {
        config: await generateConfig({
          config: b.config,
          knowledge: (await list("chatbot_knowledge", owner)).filter(
            (k) => k.chatbot_id === b.id && k.approved,
          ),
        }),
      };
      break;
    }
    case "bot.save": {
      const b = await get("chatbots", id(input.id), owner);
      const config = botConfig.parse(input.config);
      const content = z.string().max(20000).parse(input.knowledge);
      const approved = input.approved === true;
      const active = input.active === true;
      if (active && (!approved || !content.trim()))
        throw new Error("Approve knowledge before activation");
      result = await update("chatbots", b.id, owner, { config, active: false });
      const old = (await list("chatbot_knowledge", owner)).find(
        (k) => k.chatbot_id === b.id,
      );
      if (old)
        await update("chatbot_knowledge", old.id, owner, { content, approved });
      else
        await insert("chatbot_knowledge", owner, {
          chatbot_id: b.id,
          content,
          approved,
        });
      await update("chatbots", b.id, owner, { active });
      break;
    }
    case "settings.save": {
      const values = z
        .object({
          sender_name: z
            .string()
            .min(1)
            .max(100)
            .refine((v) => !/[\r\n]/.test(v)),
          sender_email: z.email(),
          mailing_address: z.string().min(10).max(500),
        })
        .parse(input);
      const profile = (await list("profiles", owner))[0];
      result = profile
        ? await update("profiles", owner, owner, values)
        : await insert("profiles", owner, { ...values, id: owner });
      break;
    }
    case "suppress": {
      const email = z.email().parse(input.email).toLowerCase();
      if (
        !(await list("suppressions", owner, true)).some(
          (s) => s.email === email,
        )
      )
        await insert("suppressions", owner, {
          email,
          reason: "manual opt-out",
        });
      break;
    }
    default:
      throw new Error("Unknown action");
  }
  await audit(
    owner,
    action,
    String(input.id || input.campaign_id || "dashboard"),
  );
  return result;
}
