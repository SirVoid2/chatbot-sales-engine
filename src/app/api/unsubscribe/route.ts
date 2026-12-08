import { admin, insert, list } from "@/lib/db";
import { mock } from "@/lib/env";
import { failure, rateLimit, verifyUnsubscribe } from "@/lib/security";
export async function POST(req: Request) {
  try {
    const form = await req.formData();
    const token = String(form.get("token") || "");
    if (token.length > 2000) throw new Error("Invalid token");
    const { owner, email } = verifyUnsubscribe(token);
    await rateLimit(`unsubscribe:${owner}:${email}`, 10);
    if (mock()) {
      if (
        !(await list("suppressions", owner, true)).some(
          (s) => s.email === email,
        )
      )
        await insert("suppressions", owner, { email, reason: "opt-out" });
    } else {
      const { error } = await admin()
        .from("suppressions")
        .upsert(
          { owner_id: owner, email, reason: "opt-out" },
          { onConflict: "owner_id,email", ignoreDuplicates: true },
        );
      if (error) throw error;
    }
    return new Response(
      "<!doctype html><html><body><h1>You are unsubscribed</h1><p>No further campaign emails will be sent to this address.</p></body></html>",
      { headers: { "Content-Type": "text/html; charset=utf-8" } },
    );
  } catch (e) {
    return failure(e);
  }
}
