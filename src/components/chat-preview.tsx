"use client";
import { useState } from "react";
export default function ChatPreview({ id }: { id: string }) {
  const [messages, setMessages] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  return (
    <>
      <div aria-live="polite">
        {messages.map((m, i) => (
          <p className="chat-message" key={i}>
            {m}
          </p>
        ))}
      </div>
      <form
        method="post"
        onSubmit={async (e) => {
          e.preventDefault();
          const f = e.currentTarget;
          const question = String(new FormData(f).get("question"));
          setMessages((m) => [...m, question]);
          setBusy(true);
          try {
            const r = await fetch(`/api/chat/${id}`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ question }),
            });
            const d = await r.json();
            setMessages((m) => [...m, d.answer || d.error]);
            f.reset();
          } finally {
            setBusy(false);
          }
        }}
      >
        <label>
          Your question
          <input name="question" required maxLength={1500} />
        </label>
        <button disabled={busy}>Ask the assistant</button>
      </form>
    </>
  );
}
