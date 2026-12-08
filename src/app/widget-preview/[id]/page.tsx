import Script from "next/script";
import { notFound } from "next/navigation";
import { publicBot } from "@/lib/chat";
import { botConfig } from "@/lib/model";
import { appUrl } from "@/lib/env";
export const dynamic = "force-dynamic";
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const bot = await publicBot(id).catch(() => null);
  if (!bot) notFound();
  const config = botConfig.parse(bot.config);
  return (
    <main className="standalone">
      <span className="eyebrow">LIVE WIDGET PREVIEW</span>
      <h1>{config.name}</h1>
      <p>
        This page loads the same embeddable widget supplied in your installation
        ZIP. Open the chat button in the lower-right corner to try it.
      </p>
      <a href={config.contact_url}>Official contact page →</a>
      <Script
        src="/widget.js"
        strategy="afterInteractive"
        data-chatbot={id}
        data-host={appUrl()}
      />
    </main>
  );
}
