import { z } from "zod";
const httpUrl = z
  .url()
  .max(2048)
  .refine(
    (v) => ["http:", "https:"].includes(new URL(v).protocol),
    "Use an HTTP or HTTPS URL",
  );
export const prospectInput = z.object({
  name: z.string().trim().min(1).max(160),
  email: z
    .email()
    .max(254)
    .transform((v) => v.toLowerCase()),
  website: httpUrl,
  contact_source: z.string().min(3).max(500),
  campaign_id: z.uuid().optional(),
});
export const emailOutput = z.object({
  subject: z
    .string()
    .min(1)
    .max(160)
    .refine((v) => !/[\r\n]/.test(v)),
  body: z.string().min(20).max(8000),
});
export const botConfig = z.object({
  name: z.string().min(1).max(100),
  greeting: z.string().min(1).max(500),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  contact_url: httpUrl,
  allowed_origin: httpUrl,
  escalation: z.string().min(10).max(500),
});
export type Row = {
  id: string;
  owner_id: string;
  created_at: string;
  [key: string]: unknown;
};
export type Table =
  | "profiles"
  | "prospects"
  | "campaigns"
  | "email_drafts"
  | "email_events"
  | "suppressions"
  | "customers"
  | "payments"
  | "chatbots"
  | "chatbot_knowledge"
  | "deliveries"
  | "processed_webhook_events"
  | "gmail_connections"
  | "audit_logs"
  | "leads";
export const tables: Table[] = [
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
  "processed_webhook_events",
  "gmail_connections",
  "audit_logs",
  "leads",
];
export const PRICE = 20000;
export const DEMO_OWNER = "11111111-1111-4111-8111-111111111111";
export function assertOwner(
  row: Row | undefined,
  owner: string,
): asserts row is Row {
  if (!row || row.owner_id !== owner)
    throw new Error("Not found or unauthorized");
}
export function checkCampaignSize(size: number) {
  if (size > 50) throw new Error("A campaign can contain at most 50 prospects");
}
export function checkSend(
  draft: Row,
  campaign: Row,
  prospect: Row,
  suppressed: boolean,
) {
  if (suppressed) throw new Error("Recipient is suppressed");
  if (
    draft.status !== "approved" ||
    campaign.status !== "confirmed" ||
    draft.sent_at
  )
    throw new Error(
      "Draft and campaign must be approved and finally confirmed; duplicate sends are blocked",
    );
  if (
    draft.owner_id !== prospect.owner_id ||
    draft.owner_id !== campaign.owner_id
  )
    throw new Error("Tenant mismatch");
}
