import { getChatSnapshot } from "@/lib/chat-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ chatId: string }> },
) {
  const { chatId } = await context.params;
  const chat = getChatSnapshot(chatId);

  if (!chat) {
    return Response.json(
      {
        error: "Chat not found.",
      },
      { status: 404 },
    );
  }

  return Response.json(chat);
}
