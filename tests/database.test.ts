import { PGlite } from "@electric-sql/pglite";
import { beforeAll, afterAll, describe, it, expect } from "vitest";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
const owner = "11111111-1111-4111-8111-111111111111",
  other = "22222222-2222-4222-8222-222222222222";
let db: PGlite;
beforeAll(async () => {
  db = new PGlite();
  await db.exec(
    `create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;grant usage on schema auth to authenticated;grant execute on function auth.uid() to authenticated;insert into auth.users values('${owner}'),('${other}');create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);`,
  );
  const migration = await readFile(
    "supabase/migrations/001_engine.sql",
    "utf8",
  );
  await db.exec(
    migration.replace("create extension if not exists pgcrypto;", ""),
  );
  await db.exec("grant usage on schema public to authenticated;");
});
afterAll(async () => {
  await db?.close();
});
async function campaign() {
  const id = randomUUID();
  await db.query("insert into campaigns(id,owner_id,name) values($1,$2,$3)", [
    id,
    owner,
    "Fictional campaign",
  ]);
  return id;
}
async function prospect(c: string, email = `${randomUUID()}@example.com`) {
  const id = randomUUID();
  await db.query(
    "insert into prospects(id,owner_id,campaign_id,name,email,website,contact_source) values($1,$2,$3,$4,$5,$6,$7)",
    [
      id,
      owner,
      c,
      "Fictional business",
      email,
      "https://example.com",
      "User provided fictional contact",
    ],
  );
  return id;
}
describe("actual PostgreSQL migration safeguards", () => {
  it("invalidates existing draft approval when prospect facts change", async () => {
    const c = await campaign();
    const p = await prospect(c);
    const d = randomUUID();
    await db.query(
      "insert into email_drafts(id,owner_id,campaign_id,prospect_id,subject,body) values($1,$2,$3,$4,$5,$6)",
      [d, owner, c, p, "Review me", "Draft using old facts"],
    );
    await db.query("update email_drafts set status='approved' where id=$1", [
      d,
    ]);
    await db.query("select approve_campaign($1,$2,false)", [owner, c]);
    await db.query("update prospects set name=$1 where id=$2", [
      "Changed fictional business",
      p,
    ]);
    expect(
      (
        await db.query<{ status: string }>(
          "select status from email_drafts where id=$1",
          [d],
        )
      ).rows[0].status,
    ).toBe("draft");
    expect(
      (
        await db.query<{ status: string }>(
          "select status from campaigns where id=$1",
          [c],
        )
      ).rows[0].status,
    ).toBe("draft");
  });
  it("generates profile ownership and keeps OAuth tokens unreadable", async () => {
    await db.query("insert into profiles(id,sender_name) values($1,$2)", [
      owner,
      "Fictional test sender",
    ]);
    expect(
      (
        await db.query<{ owner_id: string }>(
          "select owner_id from profiles where id=$1",
          [owner],
        )
      ).rows[0].owner_id,
    ).toBe(owner);
    await db.exec(
      `set role authenticated;set request.jwt.claim.sub='${owner}';`,
    );
    try {
      await expect(db.query("select * from gmail_connections")).rejects.toThrow(
        "permission denied",
      );
    } finally {
      await db.exec("reset role");
    }
  });
  it("rejects prospect 51 at the database boundary", async () => {
    const c = await campaign();
    for (let i = 0; i < 50; i++) await prospect(c);
    await expect(prospect(c)).rejects.toThrow("50");
    const { rows } = await db.query<{ count: number }>(
      "select count(*)::int as count from prospects where campaign_id=$1",
      [c],
    );
    expect(rows[0].count).toBe(50);
  });
  it("enforces RLS reads and denies authenticated writes and service RPCs", async () => {
    const c = await campaign();
    await db.exec(
      `set role authenticated;set request.jwt.claim.sub='${other}';`,
    );
    try {
      expect(
        (await db.query("select * from campaigns where id=$1", [c])).rows,
      ).toHaveLength(0);
      await expect(
        db.query("insert into campaigns(owner_id,name) values($1,$2)", [
          other,
          "Attacker",
        ]),
      ).rejects.toThrow();
      await expect(
        db.query("select claim_send($1,$2)", [owner, randomUUID()]),
      ).rejects.toThrow("permission denied");
    } finally {
      await db.exec("reset role");
    }
  });
  it("rejects cross-tenant foreign keys", async () => {
    const c = await campaign();
    await expect(
      db.query(
        "insert into prospects(owner_id,campaign_id,name,email,website,contact_source) values($1,$2,$3,$4,$5,$6)",
        [
          other,
          c,
          "Foreign",
          "foreign@example.com",
          "https://example.com",
          "Fictional test",
        ],
      ),
    ).rejects.toThrow("foreign key");
  });
  it("claims each approved send once and enforces suppression inside the claim", async () => {
    const c = await campaign();
    const p = await prospect(c);
    const d = randomUUID();
    await db.query(
      "insert into email_drafts(id,owner_id,campaign_id,prospect_id,subject,body) values($1,$2,$3,$4,$5,$6)",
      [d, owner, c, p, "Subject", "Draft body"],
    );
    await db.query("update email_drafts set status='approved' where id=$1", [
      d,
    ]);
    await db.query("select approve_campaign($1,$2,false)", [owner, c]);
    await db.query("select approve_campaign($1,$2,true)", [owner, c]);
    await db.query(
      "insert into suppressions(owner_id,email) select owner_id,email from prospects where id=$1",
      [p],
    );
    expect(
      (
        await db.query<{ claim_send: boolean }>("select claim_send($1,$2)", [
          owner,
          d,
        ])
      ).rows[0].claim_send,
    ).toBe(false);
    const c2 = await campaign();
    const p2 = await prospect(c2);
    const d2 = randomUUID();
    await db.query(
      "insert into email_drafts(id,owner_id,campaign_id,prospect_id,subject,body) values($1,$2,$3,$4,$5,$6)",
      [d2, owner, c2, p2, "Subject", "Draft body"],
    );
    await db.query("update email_drafts set status='approved' where id=$1", [
      d2,
    ]);
    await db.query("select approve_campaign($1,$2,false)", [owner, c2]);
    await db.query("select approve_campaign($1,$2,true)", [owner, c2]);
    expect(
      (
        await db.query<{ claim_send: boolean }>("select claim_send($1,$2)", [
          owner,
          d2,
        ])
      ).rows[0].claim_send,
    ).toBe(true);
    expect(
      (
        await db.query<{ claim_send: boolean }>("select claim_send($1,$2)", [
          owner,
          d2,
        ])
      ).rows[0].claim_send,
    ).toBe(false);
  });
  it("fulfills duplicate and asynchronous-success events exactly once", async () => {
    const c = await campaign();
    const p = await prospect(c);
    const order = randomUUID(),
      session = `cs_test_${randomUUID()}`;
    await db.query(
      "insert into payments(id,owner_id,prospect_id,stripe_session_id) values($1,$2,$3,$4)",
      [order, owner, p, session],
    );
    const first = await db.query<{ fulfill_payment: string }>(
      "select fulfill_payment($1,$2,$3,$4)",
      [order, session, "evt_paid", "pi_test"],
    );
    const repeat = await db.query<{ fulfill_payment: string }>(
      "select fulfill_payment($1,$2,$3,$4)",
      [order, session, "evt_paid", "pi_test"],
    );
    const asyncEvent = await db.query<{ fulfill_payment: string }>(
      "select fulfill_payment($1,$2,$3,$4)",
      [order, session, "evt_async_paid", "pi_test"],
    );
    expect(first.rows[0]).toEqual(repeat.rows[0]);
    expect(first.rows[0]).toEqual(asyncEvent.rows[0]);
    const result = await db.query<{ n: number }>(
      "select count(*)::int n from chatbots where payment_id=$1",
      [order],
    );
    expect(result.rows[0].n).toBe(1);
  });
});
