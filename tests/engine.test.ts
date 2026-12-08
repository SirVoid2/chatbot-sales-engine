import { beforeEach, describe, expect, it, vi } from "vitest";
import { randomBytes } from "node:crypto";
import JSZip from "jszip";
import Stripe from "stripe";
import { act, sendDraft } from "@/lib/engine";
import {
  DEMO_OWNER,
  assertOwner,
  checkCampaignSize,
  PRICE,
  Row,
} from "@/lib/model";
import { demoState, insert, list } from "@/lib/db";
import {
  resetDemo,
  fulfillDemo,
  packageDelivery,
  verifiedEvent,
  validateSession,
} from "@/lib/payments";
import { createZip } from "@/lib/zip";
import {
  encrypt,
  decrypt,
  unsubscribeToken,
  verifyUnsubscribe,
  sameOrigin,
} from "@/lib/security";
import { safeAddress } from "@/lib/research";
import { mime } from "@/lib/gmail";
import { allowOrigin, chat } from "@/lib/chat";
vi.mock("@/lib/auth", () => ({ supabase: vi.fn() }));
beforeEach(() => {
  process.env.MOCK_MODE = "true";
  process.env.APP_URL = "http://localhost:3000";
  process.env.TOKEN_ENCRYPTION_KEY = randomBytes(32).toString("base64");
  resetDemo();
});
const campaign = () => demoState().campaigns[0];
async function ready() {
  const c = campaign();
  await act(DEMO_OWNER, { action: "draft.generate", id: c.id });
  for (const d of demoState().email_drafts)
    await act(DEMO_OWNER, { action: "draft.approve", id: d.id });
  await act(DEMO_OWNER, { action: "campaign.approve", id: c.id });
  await act(DEMO_OWNER, {
    action: "campaign.confirm",
    id: c.id,
    confirmation: "CONFIRM CAMPAIGN",
  });
  return c;
}
describe("campaign workflow", () => {
  it("enforces the exact maximum", () => {
    expect(() => checkCampaignSize(50)).not.toThrow();
    expect(() => checkCampaignSize(51)).toThrow("50");
  });
  it("rejects import overflow atomically and requires provenance", async () => {
    const csv =
      "name,email,website,contact_source\n" +
      Array.from(
        { length: 48 },
        (_, i) =>
          `Fictional ${i},f${i}@example.com,https://example.com,user provided`,
      ).join("\n");
    await expect(
      act(DEMO_OWNER, {
        action: "prospect.import",
        campaign_id: campaign().id,
        csv,
        attestation: true,
      }),
    ).rejects.toThrow("50");
    expect(demoState().prospects).toHaveLength(3);
    await expect(
      act(DEMO_OWNER, {
        action: "prospect.import",
        campaign_id: campaign().id,
        csv,
      }),
    ).rejects.toThrow("Confirm");
  });
  it("rejects foreign-tenant ownership", async () => {
    expect(() => assertOwner(campaign(), "other")).toThrow("unauthorized");
    await expect(
      act("22222222-2222-4222-8222-222222222222", {
        action: "draft.generate",
        id: campaign().id,
      }),
    ).rejects.toThrow("unauthorized");
  });
  it("generation never sends and approval gates confirmation", async () => {
    const c = campaign();
    await act(DEMO_OWNER, { action: "draft.generate", id: c.id });
    expect(demoState().email_events).toHaveLength(0);
    await expect(
      act(DEMO_OWNER, { action: "campaign.approve", id: c.id }),
    ).rejects.toThrow("Approve");
    await expect(
      act(DEMO_OWNER, {
        action: "campaign.send",
        id: c.id,
        confirmation: "SEND APPROVED EMAILS",
      }),
    ).rejects.toThrow("confirmation");
  });
  it("editing clears draft and campaign approval", async () => {
    const c = campaign();
    await act(DEMO_OWNER, { action: "draft.generate", id: c.id });
    for (const d of demoState().email_drafts)
      await act(DEMO_OWNER, { action: "draft.approve", id: d.id });
    await act(DEMO_OWNER, { action: "campaign.approve", id: c.id });
    const d = demoState().email_drafts[0];
    await act(DEMO_OWNER, {
      action: "draft.edit",
      id: d.id,
      subject: "A revised invitation",
      body: "A carefully edited commercial email about a $200 USD website chatbot.",
    });
    expect(d.status).toBe("draft");
    expect(c.status).toBe("draft");
  });
  it("enforces suppression and blocks duplicate sends", async () => {
    await ready();
    const d = demoState().email_drafts[0];
    const p = demoState().prospects.find((p) => p.id === d.prospect_id)!;
    await act(DEMO_OWNER, { action: "suppress", email: p.email });
    await expect(sendDraft(DEMO_OWNER, d)).rejects.toThrow("suppressed");
    const other = demoState().email_drafts[1];
    await sendDraft(DEMO_OWNER, other);
    await expect(sendDraft(DEMO_OWNER, other)).rejects.toThrow("duplicate");
    expect(demoState().email_events).toHaveLength(1);
  });
  it("locks confirmed campaigns against edits", async () => {
    await ready();
    await expect(
      act(DEMO_OWNER, {
        action: "draft.edit",
        id: demoState().email_drafts[0].id,
        subject: "Changed",
        body: "This is an edited message with enough text.",
      }),
    ).rejects.toThrow("immutable");
  });
});
describe("payments and product delivery", () => {
  it("serializes concurrent mock fulfillment calls", async () => {
    const p = demoState().prospects[0];
    const order = await insert("payments", DEMO_OWNER, {
      prospect_id: p.id,
      amount: PRICE,
      currency: "usd",
      status: "pending",
    });
    const results = await Promise.all(
      Array.from({ length: 8 }, () => fulfillDemo(DEMO_OWNER, order.id)),
    );
    expect(new Set(results.map((r) => r.id)).size).toBe(1);
    expect(demoState().chatbots).toHaveLength(1);
  });
  it("verifies raw Stripe signatures and rejects tampering", () => {
    const payload = JSON.stringify({
      id: "evt_test",
      object: "event",
      type: "checkout.session.completed",
      data: { object: {} },
    });
    const secret = "whsec_local_test";
    const header = Stripe.webhooks.generateTestHeaderString({
      payload,
      secret,
    });
    expect(verifiedEvent(payload, header, secret).id).toBe("evt_test");
    expect(() => verifiedEvent(payload + " ", header, secret)).toThrow();
    expect(() => verifiedEvent(payload, "invalid", secret)).toThrow();
  });
  it("requires paid status, amount, currency and matching metadata", () => {
    const order = {
      id: "order",
      created_at: new Date().toISOString(),
      owner_id: DEMO_OWNER,
      prospect_id: "p",
      stripe_session_id: "cs_test", amount: PRICE,
    } as Row;
    const s = {
      id: "cs_test",
      payment_status: "paid",
      mode: "payment",
      amount_total: PRICE,
      currency: "usd",
      metadata: {
        order_id: "order",
        created_at: new Date().toISOString(),
        owner_id: DEMO_OWNER,
        prospect_id: "p",
      },
    } as unknown as Stripe.Checkout.Session;
    expect(() => validateSession(s, order)).not.toThrow();
    for (const change of [
      { amount_total: 100 },
      { currency: "eur" },
      { payment_status: "unpaid" },
      { id: "another" },
    ])
      expect(() => validateSession({ ...s, ...change }, order)).toThrow();
  });
  it("provisions exactly once on repeat fulfillment and packages a usable ZIP", async () => {
    const p = demoState().prospects[0];
    const o = await insert("payments", DEMO_OWNER, {
      prospect_id: p.id,
      amount: PRICE,
      currency: "usd",
      status: "pending",
    });
    const a = await fulfillDemo(DEMO_OWNER, o.id);
    const b = await fulfillDemo(DEMO_OWNER, o.id);
    expect(a.id).toBe(b.id);
    await packageDelivery(DEMO_OWNER, a.id);
    expect(await list("customers", DEMO_OWNER)).toHaveLength(1);
    expect(demoState().chatbots).toHaveLength(1);
    const bot = demoState().chatbots[0];
    const zip = await JSZip.loadAsync(
      await createZip("https://engine.example.com", bot.id, bot.config),
    );
    expect(Object.keys(zip.folder("website-chatbot")!.files).filter(k => !k.endsWith("/")).map(k => k.split("/").pop()).sort()).toEqual([
      "INSTALLATION.md",
      "README.md",
      "config.json",
      "install-snippet.html",
      "widget.css",
      "widget.js",
    ]);
    expect(await zip.file("website-chatbot/INSTALLATION.md")!.async("string")).toContain(
      bot.id,
    );
    expect(await zip.file("website-chatbot/widget.js")!.async("string")).not.toContain(
      "GROQ_API_KEY",
    );
  });
  it("isolates approved knowledge by chatbot and tenant", async () => {
    const b = await insert("chatbots", DEMO_OWNER, {
      active: true,
      config: {
        name: "Demo",
        greeting: "Hello",
        color: "#123456",
        contact_url: "https://example.com",
        allowed_origin: "https://example.com",
        escalation: "Please contact our team.",
      },
    });
    await insert("chatbot_knowledge", DEMO_OWNER, {
      chatbot_id: b.id,
      content: "Approved FAQ: we offer design services.",
      approved: true,
    });
    await insert("chatbot_knowledge", "other", {
      chatbot_id: b.id,
      content: "SECRET_OTHER_TENANT",
      approved: true,
    });
    await insert("chatbot_knowledge", DEMO_OWNER, {
      chatbot_id: "other",
      content: "SECRET_OTHER_BOT",
      approved: true,
    });
    await insert("chatbot_knowledge", DEMO_OWNER, {
      chatbot_id: b.id,
      content: "UNAPPROVED",
      approved: false,
    });
    const response = await chat(b, { question: "What services do you offer?" });
    expect(response.answer).toContain("design");
    expect(response.answer).not.toContain("SECRET");
    expect(response.answer).not.toContain("UNAPPROVED");
    expect(() => allowOrigin(b, "https://attacker.example")).toThrow("origin");
  });
});
describe("boundary security", () => {
  it("blocks SSRF IP ranges", () => {
    for (const ip of [
      "127.0.0.1",
      "10.0.0.1",
      "169.254.169.254",
      "192.168.0.1",
      "::1",
      "::ffff:127.0.0.1",
      "fc00::1",
    ])
      expect(safeAddress(ip)).toBe(false);
    expect(safeAddress("8.8.8.8")).toBe(true);
  });
  it("authenticates encrypted refresh tokens", () => {
    const e = encrypt("secret-refresh-token");
    expect(e).not.toContain("secret");
    expect(decrypt(e)).toBe("secret-refresh-token");
    process.env.TOKEN_ENCRYPTION_KEY = randomBytes(32).toString("base64");
    expect(() => decrypt(e)).toThrow();
  });
  it("signs permanent opt-out tokens and rejects forgery", () => {
    const token = unsubscribeToken(DEMO_OWNER, "TEST@example.com");
    expect(verifyUnsubscribe(token).email).toBe("test@example.com");
    expect(() => verifyUnsubscribe(token + "tampered")).toThrow();
  });
  it("rejects cross-origin dashboard mutations and header injection", () => {
    expect(() =>
      sameOrigin(
        new Request("http://localhost:3000/api/action", {
          headers: { origin: "https://evil.example" },
        }),
      ),
    ).toThrow();
    expect(() =>
      mime(
        "victim@example.com\r\nBcc: other@example.com",
        "Hello",
        "Body",
        DEMO_OWNER,
        {
          name: "Sender",
          email: "sender@example.com",
          address: "123 Test Street",
        },
      ),
    ).toThrow("header");
    const message = mime(
      "test@example.com",
      "A $200 chatbot",
      "Commercial email",
      DEMO_OWNER,
      {
        name: "Sender",
        email: "sender@example.com",
        address: "123 Test Street",
      },
    );
    expect(message).toContain("List-Unsubscribe:");
    expect(message).toContain("MIME-Version: 1.0");
  });
});

