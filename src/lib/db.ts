import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { mock, required } from "./env";
import { Row, Table, tables, DEMO_OWNER, assertOwner } from "./model";
import { supabase } from "./auth";
type State = Record<Table, Row[]>;
const globalStore = globalThis as typeof globalThis & { salesDemo?: State };
export function demoState() {
  if (!globalStore.salesDemo) {
    const s = Object.fromEntries(
      tables.map((t) => [t, []]),
    ) as unknown as State;
    const now = new Date().toISOString();
    const row = (v: object) => ({
      id: randomUUID(),
      owner_id: DEMO_OWNER,
      created_at: now,
      ...v,
    });
    const c = row({ name: "Neighborhood launch", status: "draft" });
    s.campaigns.push(c);
    ["Juniper Studio", "Maple & Moss", "Lumen Workshop"].forEach((name, i) =>
      s.prospects.push(
        row({
          name,
          email: `hello${i + 1}@example.com`,
          website: "https://example.com",
          contact_source: "Fictional demo data",
          campaign_id: c.id,
          research: "",
          status: "new",
        }),
      ),
    );
    s.profiles.push({
      id: DEMO_OWNER,
      owner_id: DEMO_OWNER,
      created_at: now,
      sender_name: "Demo Sales Team",
      sender_email: "sales@example.com",
      mailing_address: "Fictional address — replace before sending",
    });
    globalStore.salesDemo = s;
  }
  return globalStore.salesDemo;
}
export function admin() {
  return createClient(
    required("NEXT_PUBLIC_SUPABASE_URL"),
    required("SUPABASE_SERVICE_ROLE_KEY"),
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
}
export async function list(
  table: Table,
  owner: string,
  service = false,
): Promise<Row[]> {
  if (mock()) return demoState()[table].filter((r) => r.owner_id === owner);
  const db = service ? admin() : await supabase();
  const { data, error } = await db
    .from(table)
    .select("*")
    .eq("owner_id", owner)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data as Row[];
}
export async function get(
  table: Table,
  id: string,
  owner: string,
  service = false,
) {
  let row: Row | undefined;
  if(mock()) row=demoState()[table].find(r=>r.id===id&&r.owner_id===owner);
  else {
    const {data,error}=await (service?admin():await supabase()).from(table).select('*').eq('id',id).eq('owner_id',owner).maybeSingle();
    if(error)throw error;
    row=data as Row|undefined;
  }
  assertOwner(row, owner);
  return row;
}
export async function insert(
  table: Table,
  owner: string,
  values: Record<string, unknown>,
  service = true,
): Promise<Row> {
  const row = { ...values, id: values.id || randomUUID(), owner_id: owner };
  if (mock()) {
    const r = { ...row, created_at: new Date().toISOString() } as Row;
    demoState()[table].push(r);
    return r;
  }
  const payload: Record<string, unknown> = { ...row };
  if (table === "profiles") delete payload.owner_id;
  const { data, error } = await (service ? admin() : await supabase())
    .from(table)
    .insert(payload)
    .select()
    .single();
  if (error) throw error;
  return data as Row;
}
export async function update(
  table: Table,
  id: string,
  owner: string,
  values: Record<string, unknown>,
  service = true,
) {
  if (mock()) {
    const r = await get(table, id, owner);
    Object.assign(r, values);
    return r;
  }
  const { data, error } = await (service ? admin() : await supabase())
    .from(table)
    .update(values)
    .eq("id", id)
    .eq("owner_id", owner)
    .select()
    .single();
  if (error) throw error;
  return data as Row;
}
export async function audit(owner: string, action: string, entity: string) {
  await insert("audit_logs", owner, { action, entity }, true);
}
export async function rpc(name: string, args: Record<string, unknown>) {
  const { data, error } = await admin().rpc(name, args);
  if (error) throw error;
  return data;
}
