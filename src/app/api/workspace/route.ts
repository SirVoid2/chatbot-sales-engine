import { requireUser } from "@/lib/auth";
import { workspace } from "@/lib/workspace";
import { failure, rateLimit } from "@/lib/security";
export async function GET() {
  try {
    const owner = await requireUser();
    await rateLimit(`read:${owner}`, 60);
    return Response.json(await workspace(owner), {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (e) {
    return failure(e);
  }
}
