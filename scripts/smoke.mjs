import assert from "node:assert/strict";
import JSZip from "jszip";
const base = process.env.TEST_BASE_URL || "http://localhost:3000";
assert.match(
  new URL(base).hostname,
  /^(localhost|127\.0\.0\.1)$/,
  "Smoke tests are loopback-only.",
);
let cookie = "";
async function request(
  path,
  { method = "GET", body, origin = base, auth = true } = {},
) {
  const response = await fetch(base + path, {
    method,
    headers: {
      ...(body ? { "Content-Type": "application/json" } : {}),
      Origin: origin,
      ...(auth && cookie ? { Cookie: cookie } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    redirect: "manual",
  });
  return response;
}
async function action(body) {
  const res = await request("/api/action", { method: "POST", body });
  const result = await res.json();
  assert.equal(res.status, 200, JSON.stringify(result));
  return result;
}
assert.equal((await request("/api/workspace", { auth: false })).status, 401);
const login = await request("/api/auth", {
  method: "POST",
  body: { email: "demo@example.com", password: "local-demo-only" },
});
assert.equal(login.status, 200, "Start the dev server in mock mode.");
cookie = login.headers
  .getSetCookie()
  .map((v) => v.split(";")[0])
  .join("; ");
const overview = await (await request("/overview")).text();
assert.match(overview, /Mock mode/, "Refusing to mutate a non-mock workspace.");
assert.equal(
  (
    await request("/api/action", {
      method: "POST",
      body: { action: "campaign.create", name: "CSRF should fail" },
      origin: "https://evil.example",
    })
  ).status,
  400,
);
const c = await action({
  action: "campaign.create",
  name: "HTTP integration — fictional contacts",
});
const email = `smoke-${Date.now()}@example.com`;
await action({
  action: "prospect.import",
  campaign_id: c.id,
  attestation: true,
  csv: `name,email,website,contact_source\nFictional HTTP Studio,${email},https://example.com,Fictional test fixture`,
});
await action({ action: "draft.generate", id: c.id });
assert.equal(
  (
    await request("/api/action", {
      method: "POST",
      body: {
        action: "campaign.send",
        id: c.id,
        confirmation: "SEND APPROVED EMAILS",
      },
    })
  ).status,
  400,
);
let data = await (await request("/api/workspace")).json();
const p = data.prospects.find((p) => p.email === email);
const draft = data.email_drafts.find((d) => d.prospect_id === p.id);
assert.equal(draft.status, "draft");
assert.equal(
  data.email_events.filter((e) => e.draft_id === draft.id).length,
  0,
);
await action({
  action: "draft.edit",
  id: draft.id,
  subject: "A fictional $200 assistant",
  body: "A commercial demonstration of a custom website chatbot for exactly $200 USD, one time.",
});
await action({ action: "draft.approve", id: draft.id });
await action({ action: "campaign.approve", id: c.id });
await action({
  action: "campaign.confirm",
  id: c.id,
  confirmation: "CONFIRM CAMPAIGN",
});
await action({
  action: "campaign.send",
  id: c.id,
  confirmation: "SEND APPROVED EMAILS",
});
assert.equal(
  (
    await request("/api/action", {
      method: "POST",
      body: {
        action: "campaign.send",
        id: c.id,
        confirmation: "SEND APPROVED EMAILS",
      },
    })
  ).status,
  400,
);
const order = await action({ action: "checkout", id: p.id });
await action({ action: "payment.simulate", id: order.order_id });
await action({ action: "payment.simulate", id: order.order_id });
data = await (await request("/api/workspace")).json();
const bots = data.chatbots.filter((b) => b.payment_id === order.order_id);
assert.equal(bots.length, 1);
const bot = bots[0];
const delivery = data.deliveries.find((d) => d.payment_id === order.order_id);
await action({
  action: "bot.save",
  id: bot.id,
  config: { ...bot.config, allowed_origin: base },
  knowledge:
    "Fictional HTTP Studio offers approved demonstration design services.",
  approved: true,
  active: true,
});
const reply = await request(`/api/chat/${bot.id}`, {
  method: "POST",
  body: { question: "What do you offer?" },
});
assert.equal(reply.status, 200);
assert.match((await reply.json()).answer, /demonstration design/);
assert.equal(
  (
    await request(`/api/chat/${bot.id}`, {
      method: "POST",
      origin: "https://evil.example",
      body: { question: "Hello" },
    })
  ).status,
  400,
);
assert.equal(
  (await request(`/api/download/${delivery.id}`, { auth: false })).status,
  401,
);
const download = await request(`/api/download/${delivery.id}`);
assert.equal(download.status, 200);
assert.match(download.headers.get("content-type"), /application\/zip/);
const zip = await JSZip.loadAsync(await download.arrayBuffer());
assert.ok(zip.file("INSTALLATION.md"));
assert.ok(zip.file("widget.js"));
for (const page of [
  "prospects",
  "campaigns",
  "drafts",
  "customers",
  "payments",
  "chatbots",
  "deliveries",
  "settings",
])
  assert.equal((await request("/" + page)).status, 200, page);
assert.equal(
  (
    await request("/api/stripe/webhook", {
      method: "POST",
      body: { id: "forged" },
    })
  ).status,
  400,
);
console.log(
  "PASS: HTTP auth, CSRF, CSV, approval gates, duplicate send prevention, payment idempotency, tenant chat, private ZIP and all dashboard routes. No external calls.",
);
