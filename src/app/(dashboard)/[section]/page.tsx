import { notFound } from "next/navigation";
import { pageUser } from "@/lib/auth";
import { list } from "@/lib/db";
import { mock, appUrl } from "@/lib/env";
import { workspace } from "@/lib/workspace";
import Dashboard from "@/components/dashboard";
export const dynamic = "force-dynamic";
const sections = [
  "overview",
  "prospects",
  "campaigns",
  "drafts",
  "customers",
  "payments",
  "chatbots",
  "deliveries",
  "settings",
];
export default async function Page({
  params,
}: {
  params: Promise<{ section: string }>;
}) {
  const { section } = await params;
  if (!sections.includes(section)) notFound();
  const owner = await pageUser();
  const [data, connections] = await Promise.all([
    workspace(owner),
    list("gmail_connections", owner, true),
  ]);
  const connection = connections[0];
  return (
    <Dashboard
      baseUrl={appUrl()}
      section={section}
      data={data}
      mockMode={mock()}
      gmailEmail={connection ? String(connection.email) : null}
    />
  );
}
