import { publicBot } from "@/lib/chat";
import { botConfig } from "@/lib/model";
import ChatPreview from "@/components/chat-preview";
import { notFound } from "next/navigation";
import Link from "next/link";
export const dynamic = "force-dynamic";
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const b = await publicBot(id).catch(() => null);
  if (!b) notFound();
  const parsed = botConfig.safeParse(b.config);
  if (!parsed.success) notFound();
  const config = parsed.data;
  return (
    <main className="standalone">
      <span className="eyebrow">BUSINESS ASSISTANT</span>
      <h1>{config.name}</h1>
      <p>{config.greeting}</p>
      <ChatPreview id={id} />
      <a href={config.contact_url}>Official contact page →</a>
      <p className="muted">
        Answers use business knowledge reviewed and approved by the operator.
      </p>
      <Link href={`/widget-preview/${id}`}>Try the embeddable widget →</Link>
    </main>
  );
}
