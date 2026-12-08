import { cookies } from "next/headers";
import { supabase } from "@/lib/auth";
import { mock } from "@/lib/env";
import { failure, json, sameOrigin, rateLimit } from "@/lib/security";
import { z } from "zod";
export async function POST(req: Request) {
  try {
    sameOrigin(req);
    await rateLimit(
      `login:${req.headers.get("x-vercel-forwarded-for") || "local"}`,
      10,
    );
    const input = await json(req);
    const jar = await cookies();
    if (input.action === "logout") {
      if (mock()) jar.delete("demo-session");
      else await (await supabase()).auth.signOut();
      return Response.json({ ok: true });
    }
    if (mock()) {
      if (
        !/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.get("host") || "")
      )
        throw new Error("Mock login is restricted to loopback");
      jar.set("demo-session", "local-demo", {
        httpOnly: true,
        sameSite: "lax",
        secure: false,
        path: "/",
      });
      return Response.json({ ok: true });
    }
    const values = z
      .object({ email: z.email(), password: z.string().min(8).max(128) })
      .parse(input);
    const { error } = await (await supabase()).auth.signInWithPassword(values);
    if (error)
      throw new Error(
        "Sign-in failed. Check credentials and email verification.",
      );
    return Response.json({ ok: true });
  } catch (e) {
    return failure(e);
  }
}
