import { requireUser } from "@/lib/auth";
import { get } from "@/lib/db";
import { mock } from "@/lib/env";
import { downloadUrl } from "@/lib/payments";
import { failure } from "@/lib/security";
import { createZip } from "@/lib/zip";
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const owner = await requireUser();
    const { id } = await params;
    const d = await get("deliveries", id, owner);
    if (!d.path) throw new Error("Package not ready");
    if (!mock()) return Response.redirect(await downloadUrl(owner, id));
    const b = await get("chatbots", String(d.chatbot_id), owner);
    const data = await createZip("http://localhost:3000", b.id, b.config);
    return new Response(new Uint8Array(data), {
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": 'attachment; filename="chatbot.zip"',
        "Cache-Control": "private, no-store",
      },
    });
  } catch (e) {
    return failure(e);
  }
}
