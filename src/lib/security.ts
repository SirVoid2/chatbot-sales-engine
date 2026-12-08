import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  createHmac,
  timingSafeEqual,
} from "node:crypto";
import { mock, required, appUrl } from "./env";
import { rpc } from "./db";
export function sameOrigin(req: Request) {
  if (req.headers.get("origin") !== new URL(appUrl()).origin)
    throw new Error("Invalid request origin");
}
export function encrypt(value: string) {
  const key = Buffer.from(required("TOKEN_ENCRYPTION_KEY"), "base64");
  if (key.length !== 32) throw new Error("Encryption key must be 32 bytes");
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([c.update(value, "utf8"), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), encrypted]).toString("base64");
}
export function decrypt(value: string) {
  const b = Buffer.from(value, "base64");
  const c = createDecipheriv(
    "aes-256-gcm",
    Buffer.from(required("TOKEN_ENCRYPTION_KEY"), "base64"),
    b.subarray(0, 12),
  );
  c.setAuthTag(b.subarray(12, 28));
  return Buffer.concat([c.update(b.subarray(28)), c.final()]).toString("utf8");
}
export function unsubscribeToken(owner: string, email: string) {
  const body = Buffer.from(
    JSON.stringify({ owner, email: email.toLowerCase() }),
  ).toString("base64url");
  const sig = createHmac(
    "sha256",
    mock() ? "demo-only-secret" : required("UNSUBSCRIBE_SECRET"),
  )
    .update(body)
    .digest("base64url");
  return `${body}.${sig}`;
}
export function verifyUnsubscribe(token: string) {
  const [body, sig] = token.split(".");
  if (!body || !sig) throw new Error("Invalid unsubscribe link");
  const expected = unsubscribeTokenFromBody(body);
  const a = Buffer.from(sig),
    b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b))
    throw new Error("Invalid unsubscribe link");
  const data = JSON.parse(Buffer.from(body, "base64url").toString());
  if (typeof data.owner !== "string" || typeof data.email !== "string")
    throw new Error("Invalid unsubscribe link");
  return data as { owner: string; email: string };
}
function unsubscribeTokenFromBody(body: string) {
  return createHmac(
    "sha256",
    mock() ? "demo-only-secret" : required("UNSUBSCRIBE_SECRET"),
  )
    .update(body)
    .digest("base64url");
}
const buckets = new Map<string, { n: number; until: number }>();
export async function rateLimit(key: string, limit = 20) {
  if (mock()) {
    const now = Date.now();
    let b = buckets.get(key);
    if (!b || b.until < now) {
      b = { n: 0, until: now + 60000 };
      buckets.set(key, b);
    }
    if (++b.n > limit) throw new Error("Rate limit exceeded");
    return;
  }
  const hash = createHmac("sha256", required("UNSUBSCRIBE_SECRET"))
    .update(key)
    .digest("hex");
  if (!(await rpc("consume_rate_limit", { p_key: hash, p_limit: limit })))
    throw new Error("Rate limit exceeded");
}
export async function readBody(req: Request, maxBytes = 150000) {
  if (Number(req.headers.get("content-length") || 0) > maxBytes)
    throw new Error("Request too large");
  const reader = req.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      throw new Error("Request too large");
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}
export async function json(req: Request) {
  return JSON.parse(await readBody(req));
}
export function failure(error: unknown) {
  const message = error instanceof Error ? error.message : "Request failed";
  console.error(
    JSON.stringify({
      event: "request_failed",
      category: message === "Unauthorized" ? "auth" : "validation_or_provider",
    }),
  );
  const status =
    message === "Unauthorized"
      ? 401
      : message.includes("Rate limit")
        ? 429
        : 400;
  return Response.json(
    {
      error: message.includes("configured")
        ? message
        : message.length < 220
          ? message
          : "Request failed",
    },
    { status },
  );
}
