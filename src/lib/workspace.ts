import { list } from "./db";
import { Table } from "./model";
export async function workspace(owner: string) {
  const names: Table[] = [
    "profiles",
    "prospects",
    "campaigns",
    "email_drafts",
    "email_events",
    "suppressions",
    "customers",
    "payments",
    "chatbots",
    "chatbot_knowledge",
    "deliveries",
    "leads",
  ];
  return Object.fromEntries(
    await Promise.all(names.map(async (t) => [t, await list(t, owner)])),
  );
}
