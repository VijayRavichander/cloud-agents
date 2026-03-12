import { after } from "next/server";
import { z } from "zod";
import { executeChatTurn } from "@/lib/claude-chat";
import { appendUserMessage, getChatSnapshot } from "@/lib/chat-store";

const sendMessageSchema = z.object({
  message: z.string().trim().min(1),
});

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  context: { params: Promise<{ chatId: string }> },
) {
  const { chatId } = await context.params;
  const body = await request.json().catch(() => null);
  const parsed = sendMessageSchema.safeParse(body);

  if (!parsed.success) {
    return Response.json(
      {
        error: "Message is required.",
      },
      { status: 400 },
    );
  }

  const currentChat = getChatSnapshot(chatId);
  if (!currentChat) {
    return Response.json(
      {
        error: "Chat not found.",
      },
      { status: 404 },
    );
  }

  try {
    const nextTurn = appendUserMessage(chatId, parsed.data.message);

    if (!nextTurn) {
      return Response.json(
        {
          error: "Chat not found.",
        },
        { status: 404 },
      );
    }

    after(async () => {
      await executeChatTurn(chatId, nextTurn.turnId, parsed.data.message);
    });
  } catch (error) {
    return Response.json(
      {
        error: error instanceof Error ? error.message : "Claude is still working on the current message.",
      },
      { status: 409 },
    );
  }

  return Response.json({
    chatId,
  });
}
