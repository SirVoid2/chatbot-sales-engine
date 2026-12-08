import { fulfillEvent, verifiedEvent } from "@/lib/payments";
import { readBody } from "@/lib/security";
export const runtime = "nodejs";
export async function POST(req: Request) {
  let event;
  try {
    const raw = await readBody(req, 250000);
    if (raw.length > 250000)
      return new Response("Payload too large", { status: 413 });
    event = verifiedEvent(raw, req.headers.get("stripe-signature") || "");
  } catch {
    return new Response("Invalid webhook signature", { status: 400 });
  }
  try {
    await fulfillEvent(event);
    return Response.json({ received: true });
  } catch {
    console.error(
      JSON.stringify({ event: "webhook_failed", eventId: event.id }),
    );
    return new Response("Webhook processing failed; retry is safe", {
      status: 500,
    });
  }
}
