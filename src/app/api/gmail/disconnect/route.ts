import { requireUser } from "@/lib/auth";
import { admin, audit, list } from "@/lib/db";
import { mock } from "@/lib/env";
import { decrypt, failure, sameOrigin } from "@/lib/security";
export async function POST(req: Request) {
  try {
    sameOrigin(req);
    const owner = await requireUser();
    if (!mock()) {
      const connection = (await list("gmail_connections", owner, true))[0];
      if (connection) {
        const res = await fetch("https://oauth2.googleapis.com/revoke", {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            token: decrypt(String(connection.encrypted_refresh_token)),
          }),
          signal: AbortSignal.timeout(15000),
        });
        if (!res.ok && res.status !== 400)
          throw new Error("Google revocation failed; retry disconnect");
        const { error } = await admin()
          .from("gmail_connections")
          .delete()
          .eq("owner_id", owner);
        if (error) throw error;
      }
    }
    await audit(owner, "gmail.disconnected", "settings");
    return Response.json({ ok: true });
  } catch (e) {
    return failure(e);
  }
}
