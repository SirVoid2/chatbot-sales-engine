import { allowOrigin, chat, publicBot } from "@/lib/chat";
import { failure, json, rateLimit } from "@/lib/security";
function cors(origin: string) {
  return {
    "Access-Control-Allow-Origin": origin,
    Vary: "Origin",
    "Cache-Control": "no-store",
  };
}
export async function OPTIONS(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const bot = await publicBot((await params).id);
    const origin = req.headers.get("origin");
    allowOrigin(bot, origin);
    return new Response(null, {
      headers: {
        ...cors(origin!),
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type",
      },
    });
  } catch (e) {
    return failure(e);
  }
}
export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const bot = await publicBot((await params).id);
    const origin =
      req.headers.get("origin") ||
      (req.headers.get("sec-fetch-site") === "same-origin"
        ? new URL(req.url).origin
        : null);
    const config = allowOrigin(bot, origin);
    return Response.json({ config }, { headers: cors(origin!) });
  } catch (e) {
    return failure(e);
  }
}
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const bot = await publicBot((await params).id);
    const origin = req.headers.get("origin");
    allowOrigin(bot, origin);
    await rateLimit(
      `chat:${bot.id}:${req.headers.get("x-vercel-forwarded-for") || "local"}`,
      15,
    );
    return Response.json(await chat(bot, await json(req)), {
      headers: cors(origin!),
    });
  } catch (e) {
    return failure(e);
  }
}
