import { cookies } from "next/headers";
import { requireUser } from "@/lib/auth";
import { admin, audit } from "@/lib/db";
import { appUrl, required } from "@/lib/env";
import { encrypt, failure } from "@/lib/security";
export async function GET(req: Request) {
  try {
    const owner = await requireUser();
    const url = new URL(req.url);
    const jar = await cookies();
    const expected = jar.get("gmail-state")?.value;
    jar.delete({ name: "gmail-state", path: "/api/gmail" });
    if (!expected || url.searchParams.get("state") !== expected)
      throw new Error("OAuth state mismatch");
    const code = url.searchParams.get("code");
    if (!code) throw new Error("Google authorization was not completed");
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: required("GOOGLE_CLIENT_ID"),
        client_secret: required("GOOGLE_CLIENT_SECRET"),
        redirect_uri: required("GOOGLE_REDIRECT_URI"),
        grant_type: "authorization_code",
        code,
      }),
      signal: AbortSignal.timeout(15000),
    });
    if (!tokenRes.ok) throw new Error("OAuth token exchange failed");
    const tokens = await tokenRes.json();
    if (!tokens.refresh_token)
      throw new Error(
        "Google did not return a refresh token; reconnect with consent",
      );
    const userRes = await fetch(
      "https://openidconnect.googleapis.com/v1/userinfo",
      {
        headers: { Authorization: `Bearer ${tokens.access_token}` },
        signal: AbortSignal.timeout(15000),
      },
    );
    const info = await userRes.json();
    if (!userRes.ok || !info.email_verified || !info.email)
      throw new Error("Google email could not be verified");
    const { error } = await admin()
      .from("gmail_connections")
      .upsert(
        {
          owner_id: owner,
          email: info.email,
          encrypted_refresh_token: encrypt(tokens.refresh_token),
        },
        { onConflict: "owner_id" },
      );
    if (error) throw error;
    await audit(owner, "gmail.connected", String(info.email));
    return Response.redirect(`${appUrl()}/settings?gmail=connected`);
  } catch (e) {
    return failure(e);
  }
}
