import Stripe from "stripe";
import { admin, demoState, get, insert, list, rpc, update } from "./db";
import { appUrl, externalOperations, mock, required } from "./env";
import { PRICE, Row } from "./model";
import { createZip } from "./zip";
import { sendMail } from "./gmail";
import {readOfferToken,offerUrl} from './offer-link';
export function stripe() {
  return new Stripe(required("STRIPE_SECRET_KEY"), {
    maxNetworkRetries: 2,
    timeout: 20000,
  });
}
export function verifiedEvent(
  raw: string,
  signature: string,
  secret = required("STRIPE_WEBHOOK_SECRET"),
) {
  return new Stripe(
    process.env.STRIPE_SECRET_KEY || "sk_test_placeholder",
  ).webhooks.constructEvent(raw, signature, secret);
}
export function validateSession(session: Stripe.Checkout.Session, order: Row) {
  if (
    session.payment_status !== "paid" ||
    session.amount_total !== order.amount || ![19900, PRICE].includes(Number(order.amount)) ||
    session.currency !== "usd" ||
    session.mode !== "payment" ||
    session.metadata?.order_id !== order.id ||
    session.metadata?.owner_id !== order.owner_id ||
    session.metadata?.prospect_id !== order.prospect_id ||
    session.id !== order.stripe_session_id
  )
    throw new Error("Payment does not match the recorded USD order");
}
export async function checkout(owner: string, prospectId: string) {
  const p = await get("prospects", prospectId, owner);
  if (!mock()) externalOperations();
  const order = await insert("payments", owner, {
    prospect_id: p.id,
    amount: PRICE,
    currency: "usd",
    status: "pending",
  });
  if (mock()) {
    await update("payments", order.id, owner, {
      stripe_session_id: `mock_${order.id}`,
    });
    return { order_id: order.id, url: `/payments?mockOrder=${order.id}` };
  }
  return createSession(order,p,appUrl()+'/payments');
}
async function createSession(order:Row,p:Row,returnUrl:string){
  const owner=order.owner_id;
  const session = await stripe().checkout.sessions.create(
    {
      mode: "payment",
      customer_email: String(p.email),
      line_items: [
        {
          price_data: {
            currency: "usd",
            unit_amount: Number(order.amount),
            product_data: {
              name: "Custom AI website chatbot — one-time purchase",
            },
          },
          quantity: 1,
        },
      ],
      metadata: { order_id: order.id, owner_id: owner, prospect_id: p.id },
      success_url: returnUrl+'?checkout=returned',
      cancel_url: returnUrl+'?checkout=cancelled',
    },
    { idempotencyKey: order.id },
  );
  await update("payments", order.id, owner, { stripe_session_id: session.id });
  return { order_id: order.id, url: session.url };
}
export async function businessOffer(token:string){
  const {owner,draftId}=readOfferToken(token);
  const draft=await get('email_drafts',draftId,owner,true);
  if(!['sent','sending','uncertain'].includes(String(draft.status)))throw Error('Offer unavailable');
  const prospect=await get('prospects',String(draft.prospect_id),owner,true);
  return {owner,draftId,prospect};
}
export async function buyOffer(token:string){
  const {owner,draftId,prospect}=await businessOffer(token);
  if(!mock())externalOperations();
  let order:Row;
  if(mock()){
    // No await between the lookup and the in-memory insert.
    const current=demoState().payments.find(p=>p.offer_draft_id===draftId&&['paid','pending'].includes(String(p.status)));
    order=current??await insert('payments',owner,{offer_draft_id:draftId,prospect_id:prospect.id,status:'pending',currency:'usd',amount:PRICE});
  }else order=await rpc('reserve_offer_order',{p_owner:owner,p_draft:draftId}) as Row;
  if(order.status==='paid')return {status:'paid'};
  if(mock())return {status:'demo',order_id:order.id};
  if(order.stripe_session_id){
    const session=await stripe().checkout.sessions.retrieve(String(order.stripe_session_id));
    if(session.status==='open'&&session.url)return {url:session.url};
    if(session.status==='expired') {
      // The verified expiry webhook unlocks a fresh order for the same link.
      throw Error('Checkout expired. Try again after Stripe processes the expiry.');
    }
    return {status:'processing'};
  }
  return createSession(order,prospect,offerUrl(owner,draftId));
}
const demoFulfillments = new Map<string, Promise<Row>>();
export async function fulfillDemo(owner: string, id: string) {
  const key = `${owner}:${id}`;
  const existing = demoFulfillments.get(key);
  if (existing) return existing;
  const promise = fulfillDemoOnce(owner, id);
  demoFulfillments.set(key, promise);
  try {
    return await promise;
  } finally {
    demoFulfillments.delete(key);
  }
}
async function fulfillDemoOnce(owner: string, id: string) {
  const order = await get("payments", id, owner);
  const existing = (await list("deliveries", owner)).find(
    (d) => d.payment_id === id,
  );
  if (existing) return existing;
  const p = await get("prospects", String(order.prospect_id), owner);
  await update("payments", id, owner, { status: "paid" });
  let customer = (await list("customers", owner)).find(
    (c) => c.prospect_id === p.id,
  );
  customer ??= await insert("customers", owner, {
    prospect_id: p.id,
    name: p.name,
    email: p.email,
  });
  const bot = await insert("chatbots", owner, {
    customer_id: customer.id,
    payment_id: id,
    active: false,
    config: {
      name: p.name,
      greeting: "Hello! How can we help?",
      color: "#0f766e",
      contact_url: p.website,
      allowed_origin: appUrl(),
      escalation:
        "Please contact the business through its official website for this information.",
    },
  });
  return insert("deliveries", owner, {
    payment_id: id,
    customer_id: customer.id,
    chatbot_id: bot.id,
    status: "pending",
  });
}
export async function fulfillEvent(event: Stripe.Event) {
  if (
    ![
      "checkout.session.completed",
      "checkout.session.async_payment_succeeded",
      "checkout.session.async_payment_failed",
      "checkout.session.expired",
    ].includes(event.type)
  )
    return;
  if (event.livemode && process.env.LIVE_OPERATIONS_ENABLED !== "true")
    throw new Error("Live webhook processing is disabled");
  const session = event.data.object as Stripe.Checkout.Session;
  const id = session.metadata?.order_id;
  if (!id) throw new Error("Missing order metadata");
  const { data: order, error } = await admin()
    .from("payments")
    .select("*")
    .eq("id", id)
    .single();
  if (error || !order) throw new Error("Unknown order");
  if (
    session.id !== order.stripe_session_id ||
    session.metadata?.owner_id !== order.owner_id ||
    session.metadata?.prospect_id !== order.prospect_id
  )
    throw new Error("Session metadata mismatch");
  // Event recording never suppresses retries of unfinished fulfillment.
  const { error: eventError } = await admin()
    .from("processed_webhook_events")
    .upsert(
      { owner_id: order.owner_id, event_id: event.id },
      { onConflict: "event_id", ignoreDuplicates: true },
    );
  if (eventError) throw eventError;
  if (
    event.type.endsWith("async_payment_failed") ||
    event.type.endsWith("expired")
  ) {
    if (session.id !== order.stripe_session_id)
      throw new Error("Session mismatch");
    if (order.status !== "paid") {
      const { error: updateError } = await admin()
        .from("payments")
        .update({
          status: event.type.endsWith("expired") ? "expired" : "failed",
        })
        .eq("id", id)
        .neq("status", "paid");
      if (updateError) throw updateError;
    }
    return;
  }
  if (session.payment_status !== "paid") return;
  validateSession(session, order);
  const deliveryId = await rpc("fulfill_payment", {
    p_order: id,
    p_session: session.id,
    p_event: event.id,
    p_intent:
      typeof session.payment_intent === "string"
        ? session.payment_intent
        : session.payment_intent?.id || null,
  });
  await packageDelivery(order.owner_id, deliveryId);
}
export async function packageDelivery(owner: string, id: string) {
  let delivery = await get("deliveries", id, owner, true);
  if (
    delivery.status === "sent" ||
    delivery.status === "sending" ||
    delivery.status === "uncertain"
  )
    return delivery;
  const bot = await get("chatbots", String(delivery.chatbot_id), owner, true);
  const path = `${owner}/${delivery.id}/chatbot.zip`;
  if (!delivery.path) {
    const zip = await createZip(appUrl(), bot.id, bot.config);
    if (!mock()) {
      const { error } = await admin()
        .storage.from("deliveries")
        .upload(path, zip, { contentType: "application/zip", upsert: true });
      if (error) throw error;
    }
    if (mock())
      delivery = await update("deliveries", id, owner, {
        path,
        status: "ready",
      });
    else {
      // Do not let a concurrent packaging request reset a sending/sent email claim.
      const { error } = await admin()
        .from("deliveries")
        .update({ path, status: "ready" })
        .eq("id", id)
        .eq("owner_id", owner)
        .eq("status", "pending")
        .is("path", null);
      if (error) throw error;
      delivery = await get("deliveries", id, owner, true);
    }
  }
  if (mock() || process.env.LIVE_OPERATIONS_ENABLED !== "true") return delivery;
  // A compare-and-set claim prevents concurrent webhooks from sending twice.
  const { data, error } = await admin()
    .from("deliveries")
    .update({ status: "sending" })
    .eq("id", id)
    .eq("owner_id", owner)
    .eq("status", "ready")
    .select("id");
  if (error) throw error;
  if (!data?.length) return delivery;
  try {
    const customer = await get(
      "customers",
      String(delivery.customer_id),
      owner,
      true,
    );
    const url = await downloadUrl(owner, id);
    const message = await sendMail(
      owner,
      String(customer.email),
      "Your custom website chatbot is ready",
      `Thank you for your one-time purchase.\nHosted chatbot: ${appUrl()}/chat/${bot.id}\nDownload (expires in 1 hour): ${url}\nInstallation instructions are inside the ZIP. Open the installation guide to add the widget to your business website.`,
      false,
    );
    return update("deliveries", id, owner, {
      status: "sent",
      message_id: message.id,
    });
  } catch {
    await update("deliveries", id, owner, { status: "uncertain" });
    throw new Error(
      "Delivery email requires manual review; ZIP is available through the dashboard",
    );
  }
}
export async function downloadUrl(owner: string, id: string) {
  const d = await get("deliveries", id, owner, true);
  if (!d.path) throw new Error("Package is not ready");
  if (mock()) return `/api/download/${id}`;
  const { data, error } = await admin()
    .storage.from("deliveries")
    .createSignedUrl(String(d.path), 3600);
  if (error) throw error;
  return data.signedUrl;
}
export function resetDemo() {
  delete (globalThis as typeof globalThis & { salesDemo?: unknown }).salesDemo;
  demoState();
}
