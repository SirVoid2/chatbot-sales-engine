import { z } from "zod";
import { admin, demoState, insert } from "./db";
import { mock, appUrl } from "./env";
import { botConfig, Row } from "./model";
import { answer } from "./groq";
import { rateLimit } from "./security";
export async function publicBot(id: string) {
  z.uuid().parse(id);
  if (mock()) {
    const b = demoState().chatbots.find((b) => b.id === id);
    if (!b) throw new Error("Chatbot unavailable");
    return b;
  }
  const { data, error } = await admin()
    .from("chatbots")
    .select("*")
    .eq("id", id)
    .eq("active", true)
    .single();
  if (error || !data) throw new Error("Chatbot unavailable");
  return data as Row;
}
export function allowOrigin(bot: Row, origin: string | null) {
  const c = botConfig.parse(bot.config);
  if (!bot.active)
    throw new Error("Chatbot is awaiting configuration and activation");
  if (
    !origin ||
    ![new URL(c.allowed_origin).origin, new URL(appUrl()).origin].includes(
      origin,
    )
  )
    throw new Error("Website origin is not allowed");
  return c;
}
export async function chat(bot: Row, input: unknown) {
  const value = z
    .object({
      question: z.string().trim().min(1).max(1500),
      lead: z
        .object({
          name: z.string().min(1).max(100),
          email: z.email(),
          consent: z.literal(true),
        })
        .optional(),
    })
    .parse(input);
  const config = botConfig.parse(bot.config);
  let knowledge: Row[];
  if (mock())
    knowledge = demoState().chatbot_knowledge.filter(
      (k) =>
        k.chatbot_id === bot.id &&
        k.owner_id === bot.owner_id &&
        k.approved === true,
    );
  else {
    const { data, error } = await admin()
      .from("chatbot_knowledge")
      .select("*")
      .eq("chatbot_id", bot.id)
      .eq("owner_id", bot.owner_id)
      .eq("approved", true);
    if (error) throw error;
    knowledge = data as Row[];
  }
  await rateLimit(`bot:${bot.id}`, 60);
  if (value.lead)
    await insert("leads", bot.owner_id, { chatbot_id: bot.id, ...value.lead });
  return {
    answer: await answer(
      value.question,
      knowledge
        .map((k) => String(k.content))
        .join("\n")
        .slice(0, 20000),
      config.escalation,
    ),
    contact_url: config.contact_url,
  };
}
