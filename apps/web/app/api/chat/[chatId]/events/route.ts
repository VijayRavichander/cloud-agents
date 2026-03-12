import { getChatSnapshot, listChatEventEntries, subscribeToChatEvents } from "@/lib/chat-store";
import type { ChatEventEntry } from "@/lib/chat-types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const encoder = new TextEncoder();

function encodeSseEntry(entry: ChatEventEntry) {
  return encoder.encode(`id: ${entry.id}\ndata: ${JSON.stringify(entry.event)}\n\n`);
}

export async function GET(
  request: Request,
  context: { params: Promise<{ chatId: string }> },
) {
  const { chatId } = await context.params;
  const chat = getChatSnapshot(chatId);

  if (!chat) {
    return new Response("Chat not found", { status: 404 });
  }

  const lastEventId = Number.parseInt(request.headers.get("last-event-id") ?? "0", 10);
  const replayAfterId = Number.isFinite(lastEventId) ? lastEventId : 0;

  let unsubscribe = () => {};
  let heartbeat: ReturnType<typeof setInterval> | undefined;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoder.encode("retry: 2000\n\n"));

      const existingEntries = listChatEventEntries(chatId, replayAfterId) ?? [];
      for (const entry of existingEntries) {
        controller.enqueue(encodeSseEntry(entry));
      }

      unsubscribe = subscribeToChatEvents(chatId, (entry) => {
        controller.enqueue(encodeSseEntry(entry));
      });

      heartbeat = setInterval(() => {
        controller.enqueue(encoder.encode(": keep-alive\n\n"));
      }, 15_000);
    },
    cancel() {
      unsubscribe();
      if (heartbeat) {
        clearInterval(heartbeat);
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "Content-Type": "text/event-stream; charset=utf-8",
    },
  });
}
