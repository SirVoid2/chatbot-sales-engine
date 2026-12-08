"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
export default function Login() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <main className="login">
      <div className="login-brand">◈ &nbsp; CHATBOT SALES ENGINE</div>
      <section>
        <span className="eyebrow">YOUR NEXT CONVERSATION STARTS HERE</span>
        <h1>
          Small campaigns.
          <br />
          Thoughtful connections.
        </h1>
        <p>
          Sign in to manage prospects, review outreach and deliver custom
          website chatbots.
        </p>
        <form
          method="post"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError("");
            const f = new FormData(e.currentTarget);
            try {
              const r = await fetch("/api/auth", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(Object.fromEntries(f)),
              });
              const data = await r.json();
              if (!r.ok) throw Error(data.error);
              router.push("/overview");
              router.refresh();
            } catch (e) {
              setError((e as Error).message);
              setBusy(false);
            }
          }}
        >
          <label>
            Email
            <input
              name="email"
              type="email"
              autoComplete="username"
              required
            />
          </label>
          <label>
            Password
            <input
              name="password"
              type="password"
              autoComplete="current-password"
              required
              minLength={8}
            />
          </label>
          <button disabled={busy}>
            {busy ? "Signing in…" : "Open workspace →"}
          </button>
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
        </form>
        <small>
          Sign in with your verified workspace account.
        </small>
      </section>
      <div className="login-note">
        Built around approval. Designed for trust.
      </div>
    </main>
  );
}
