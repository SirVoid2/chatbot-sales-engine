import { createServerClient } from "@supabase/ssr";
import { NextRequest, NextResponse } from "next/server";
import { mock, required } from "./lib/env";
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  if (mock()) return response;
  if(!process.env.NEXT_PUBLIC_SUPABASE_URL||!process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY){
    if(request.nextUrl.pathname==='/setup')return response;
    if(request.nextUrl.pathname.startsWith('/api/'))return NextResponse.json({error:'Supabase is not configured'},{status:503});
    return NextResponse.redirect(new URL('/setup',request.url));
  }
  const client = createServerClient(
    required("NEXT_PUBLIC_SUPABASE_URL"),
    required("NEXT_PUBLIC_SUPABASE_ANON_KEY"),
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (values) => {
          values.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          values.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, {
              ...options,
              httpOnly: true,
              sameSite: "lax",
              secure: process.env.NODE_ENV === "production",
            }),
          );
        },
      },
    },
  );
  await client.auth.getUser();
  return response;
}
export const config = {
  matcher: [
    "/((?!api/jobs/dispatch|api/offer/checkout|offer/|api/stripe/webhook|api/chat|api/unsubscribe|unsubscribe|widget|_next/static|_next/image|favicon.ico).*)",
  ],
};
