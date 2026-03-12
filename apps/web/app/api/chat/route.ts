import { after } from "next/server";
import { z } from "zod";
import { executeChatTurn } from "@/lib/claude-chat";
import { createChat } from "@/lib/chat-store";

const createChatSchema = z.object({
  message: z.string().trim().min(1),
});

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const parsed = createChatSchema.safeParse(body);

  if (!parsed.success) {
    return Response.json(
      {
        error: "Message is required.",
      },
      { status: 400 },
    );
  }

  const chat = createChat(parsed.data.message);

  after(async () => {
    await executeChatTurn(chat.snapshot.id, chat.turnId, parsed.data.message);
  });

  return Response.json({
    chatId: chat.snapshot.id,
  });
}
