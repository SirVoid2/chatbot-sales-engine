import { createServerClient } from "@supabase/ssr";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { mock, required } from "./env";
import { DEMO_OWNER } from "./model";
export async function supabase() {
  const jar = await cookies();
  return createServerClient(
    required("NEXT_PUBLIC_SUPABASE_URL"),
    required("NEXT_PUBLIC_SUPABASE_ANON_KEY"),
    {
      cookies: {
        getAll: () => jar.getAll(),
        setAll: (values) => {
          try {
            values.forEach(({ name, value, options }) =>
              jar.set(name, value, {
                ...options,
                httpOnly: true,
                sameSite: "lax",
                secure: process.env.NODE_ENV === "production",
              }),
            );
          } catch {
            /* Read-only server component; route handlers refresh cookies. */
          }
        },
      },
    },
  );
}
export async function user() {
  if (mock()) {
    const h = await headers();
    if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(h.get("host") || ""))
      throw new Error("Mock mode is restricted to loopback");
    return (await cookies()).get("demo-session")?.value === "local-demo"
      ? DEMO_OWNER
      : null;
  }
  const s = await supabase();
  const { data, error } = await s.auth.getUser();
  return error ? null : data.user?.id || null;
}
export async function requireUser() {
  const id = await user();
  if (!id) throw new Error("Unauthorized");
  return id;
}
export async function pageUser() {
  const id = await user();
  if (!id) redirect("/login");
  return id;
}
