import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { requireUser } from "@/lib/auth";
import { appUrl, mock, required } from "@/lib/env";
import { failure } from "@/lib/security";
export async function GET() {
  try {
    await requireUser();
    if (mock()) return Response.redirect(`${appUrl()}/settings?gmail=mock`);
    const state = randomBytes(32).toString("base64url");
    (await cookies()).set("gmail-state", state, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 600,
      path: "/api/gmail",
    });
    const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    url.search = new URLSearchParams({
      client_id: required("GOOGLE_CLIENT_ID"),
      redirect_uri: required("GOOGLE_REDIRECT_URI"),
      response_type: "code",
      scope: "openid email https://www.googleapis.com/auth/gmail.send",
      access_type: "offline",
      prompt: "consent",
      state,
    }).toString();
    return Response.redirect(url);
  } catch (e) {
    return failure(e);
  }
}
