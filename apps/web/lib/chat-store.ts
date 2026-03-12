import type { ClaudeStreamEvent } from "./claude-stream";
import type {
  ChatAssistantMessage,
  ChatEventEntry,
  ChatMessage,
  ChatPreview,
  ChatQuestion,
  ChatSession,
  ChatSnapshot,
  ChatTurn,
  ChatTurnActivity,
} from "./chat-types";

type StoredChatSession = ChatSession & { nextEventId: number };
type ChatEventSubscriber = (entry: ChatEventEntry) => void;

type ChatStoreState = {
  chats: Map<string, StoredChatSession>;
  subscribers: Map<string, Set<ChatEventSubscriber>>;
};

declare global {
  var __codegenChatStore: ChatStoreState | undefined;
}

const store =
  globalThis.__codegenChatStore ??
  (globalThis.__codegenChatStore = {
    chats: new Map<string, StoredChatSession>(),
    subscribers: new Map<string, Set<ChatEventSubscriber>>(),
  });

function now() {
  return new Date().toISOString();
}

function createMessage(role: ChatMessage["role"], text: string, createdAt = now()): ChatMessage {
  return {
    id: crypto.randomUUID(),
    role,
    text,
    createdAt,
  };
}

function createTurn(text: string, createdAt = now(), id = crypto.randomUUID()): ChatTurn {
  return {
    id,
    userMessage: createMessage("user", text, createdAt),
    activities: [],
    status: "running",
    createdAt,
  };
}

function toSnapshot(session: StoredChatSession): ChatSnapshot {
  return {
    id: session.id,
    status: session.status,
    sandboxId: session.sandboxId,
    claudeSessionId: session.claudeSessionId,
    turns: session.turns,
    preview: session.preview,
    error: session.error,
  };
}

function broadcastChatEvent(id: string, entry: ChatEventEntry) {
  const subscribers = store.subscribers.get(id);
  if (!subscribers) {
    return;
  }

  for (const subscriber of subscribers) {
    subscriber(entry);
  }
}

function withSnapshotEvent(session: StoredChatSession) {
  const entry: ChatEventEntry = {
    id: session.nextEventId,
    event: {
      type: "snapshot",
      snapshot: toSnapshot(session),
    },
    createdAt: now(),
  };

  return {
    entry,
    session: {
      ...session,
      events: [...session.events, entry],
      nextEventId: session.nextEventId + 1,
    },
  };
}

function commitSession(id: string, session: StoredChatSession) {
  const next = withSnapshotEvent(session);
  store.chats.set(id, next.session);
  broadcastChatEvent(id, next.entry);
  return next.session;
}

function mutateSession(
  id: string,
  updater: (session: StoredChatSession) => StoredChatSession | null,
) {
  const current = store.chats.get(id);
  if (!current) {
    return null;
  }

  const next = updater(current);
  if (!next) {
    return null;
  }

  return commitSession(id, next);
}

function updateTurn(
  session: StoredChatSession,
  turnId: string,
  updater: (turn: ChatTurn) => ChatTurn,
) {
  const index = session.turns.findIndex((turn) => turn.id === turnId);
  if (index === -1) {
    return null;
  }

  const turns = [...session.turns];
  const currentTurn = turns[index];
  if (!currentTurn) {
    return null;
  }

  turns[index] = updater(currentTurn);
  const nextTurn = turns[index];
  if (!nextTurn) {
    return null;
  }

  return {
    session: {
      ...session,
      turns,
    },
    turn: nextTurn,
  };
}

function upsertAssistantMessage(turn: ChatTurn, text: string, updatedAt = now()) {
  const nextText = text.trim();
  if (!nextText) {
    return turn;
  }

  const assistantMessage: ChatAssistantMessage = {
    text: nextText,
    createdAt: turn.assistantMessage?.createdAt ?? updatedAt,
    updatedAt,
  };

  return {
    ...turn,
    assistantMessage,
  };
}

function mergeOutput(existing: string | undefined, incoming: string | undefined) {
  if (!incoming?.trim()) {
    return existing;
  }

  if (!existing?.trim()) {
    return incoming.trim();
  }

  if (existing.includes(incoming.trim())) {
    return existing;
  }

  return `${existing.trim()}\n\n${incoming.trim()}`;
}

function findActivityIndex(turn: ChatTurn, toolUseId: string | undefined) {
  if (!toolUseId) {
    return -1;
  }

  return turn.activities.findIndex((activity) => activity.toolUseId === toolUseId);
}

function createFallbackQuestion(question: ChatQuestion, answerText: string, answeredAt: string) {
  return {
    ...question,
    status: "answered" as const,
    answerText,
    answeredAt,
  };
}

function markLatestQuestionAnswered(turns: ChatTurn[], answerText: string, answeredAt: string) {
  for (let index = turns.length - 1; index >= 0; index -= 1) {
    const turn = turns[index];
    if (!turn || turn.question?.status !== "pending") {
      continue;
    }

    const nextTurns = [...turns];
    const nextTurn: ChatTurn = {
      ...turn,
      question: createFallbackQuestion(turn.question, answerText, answeredAt),
      status: turn.status === "awaiting_user" ? "completed" : turn.status,
    };
    nextTurns[index] = nextTurn;
    return nextTurns;
  }

  return turns;
}

function completeTurn(
  session: StoredChatSession,
  turnId: string,
  options: { text?: string; isError: boolean },
): StoredChatSession | null {
  const timestamp = now();
  const updated = updateTurn(session, turnId, (turn) => {
    let nextTurn = turn;

    if (options.text?.trim()) {
      nextTurn = upsertAssistantMessage(nextTurn, options.text, timestamp);
    }

    return {
      ...nextTurn,
      completedAt: nextTurn.completedAt ?? timestamp,
      status: options.isError
        ? "error"
        : nextTurn.question?.status === "pending"
          ? "awaiting_user"
          : "completed",
    };
  });

  if (!updated) {
    return null;
  }

  return {
    ...updated.session,
    status: options.isError ? "error" : "idle",
    error:
      options.isError
        ? options.text?.trim() || updated.turn.assistantMessage?.text || "Claude run failed."
        : undefined,
  };
}

export function createChat(initialMessage: string) {
  const id = crypto.randomUUID();
  const createdAt = now();
  const turn = createTurn(initialMessage, createdAt);

  const session: StoredChatSession = {
    id,
    status: "running",
    turns: [turn],
    preview: {
      status: "idle",
    },
    events: [],
    nextEventId: 1,
  };

  const next = commitSession(id, session);

  return {
    snapshot: toSnapshot(next),
    turnId: turn.id,
  };
}

export function getChatSnapshot(id: string) {
  const session = store.chats.get(id);
  return session ? toSnapshot(session) : null;
}

export function getChatSession(id: string) {
  return store.chats.get(id) ?? null;
}

export function listChatEventEntries(id: string, afterId = 0) {
  const session = store.chats.get(id);
  if (!session) {
    return null;
  }

  return session.events.filter((entry) => entry.id > afterId);
}

export function subscribeToChatEvents(id: string, subscriber: ChatEventSubscriber) {
  const subscribers = store.subscribers.get(id) ?? new Set<ChatEventSubscriber>();
  subscribers.add(subscriber);
  store.subscribers.set(id, subscribers);

  return () => {
    const current = store.subscribers.get(id);
    if (!current) {
      return;
    }

    current.delete(subscriber);
    if (current.size === 0) {
      store.subscribers.delete(id);
    }
  };
}

export function appendUserMessage(id: string, text: string) {
  const createdAt = now();
  const nextTurn = createTurn(text, createdAt);

  const session = mutateSession(id, (current) => {
    if (current.status === "running") {
      throw new Error("Claude is still working on the current message.");
    }

    return {
      ...current,
      status: "running",
      error: undefined,
      turns: [...markLatestQuestionAnswered(current.turns, text, createdAt), nextTurn],
    };
  });

  return session
    ? {
        snapshot: toSnapshot(session),
        turnId: nextTurn.id,
      }
    : null;
}

export function applyClaudeTurnEvent(id: string, turnId: string, event: ClaudeStreamEvent) {
  const session = mutateSession(id, (current) => {
    switch (event.type) {
      case "assistant-text": {
        const updated = updateTurn(current, turnId, (turn) =>
          upsertAssistantMessage(turn, event.text),
        );
        return updated?.session ?? null;
      }

      case "tool-use": {
        const timestamp = now();
        const updated = updateTurn(current, turnId, (turn) => {
          const activityIndex = findActivityIndex(turn, event.toolUseId);
          const activity: ChatTurnActivity = {
            id: event.toolUseId ?? crypto.randomUUID(),
            toolUseId: event.toolUseId,
            toolName: event.toolName,
            label: event.label,
            description: event.description,
            command: event.command,
            state: "running",
            startedAt: timestamp,
          };

          if (activityIndex === -1) {
            return {
              ...turn,
              activities: [...turn.activities, activity],
            };
          }

          const activities = [...turn.activities];
          const currentActivity = activities[activityIndex];
          if (!currentActivity) {
            return turn;
          }

          activities[activityIndex] = {
            ...currentActivity,
            ...activity,
            startedAt: currentActivity.startedAt,
          };

          return {
            ...turn,
            activities,
          };
        });
        return updated?.session ?? null;
      }

      case "tool-result": {
        const timestamp = now();
        const updated = updateTurn(current, turnId, (turn) => {
          const activityIndex = findActivityIndex(turn, event.toolUseId);

          if (activityIndex === -1) {
            return {
              ...turn,
              activities: [
                ...turn.activities,
                {
                  id: event.toolUseId ?? crypto.randomUUID(),
                  toolUseId: event.toolUseId,
                  toolName: "Tool",
                  label: "Tool result",
                  output: event.output,
                  state: event.isError ? "error" : "success",
                  startedAt: timestamp,
                  completedAt: timestamp,
                  backgroundTaskId: event.backgroundTaskId,
                },
              ],
            };
          }

          const activities = [...turn.activities];
          const currentActivity = activities[activityIndex];
          if (!currentActivity) {
            return turn;
          }

          activities[activityIndex] = {
            ...currentActivity,
            output: mergeOutput(currentActivity.output, event.output),
            state: event.isError ? "error" : "success",
            completedAt: timestamp,
            backgroundTaskId: event.backgroundTaskId ?? currentActivity.backgroundTaskId,
          };

          return {
            ...turn,
            activities,
          };
        });
        return updated?.session ?? null;
      }

      case "question": {
        const timestamp = now();
        const updated = updateTurn(current, turnId, (turn) => ({
          ...turn,
          question: {
            id: event.toolUseId ?? crypto.randomUUID(),
            status: "pending",
            questions: event.questions,
            createdAt: timestamp,
          },
        }));
        return updated?.session ?? null;
      }

      case "result":
        return completeTurn(current, turnId, {
          text: event.text,
          isError: event.isError,
        });
    }
  });

  return session ? toSnapshot(session) : null;
}

export function finalizeChatTurn(
  id: string,
  turnId: string,
  options: { text?: string; isError?: boolean } = {},
) {
  const session = mutateSession(id, (current) =>
    completeTurn(current, turnId, {
      text: options.text,
      isError: options.isError ?? false,
    }),
  );

  return session ? toSnapshot(session) : null;
}

export function markChatTurnError(id: string, turnId: string, error: string) {
  return finalizeChatTurn(id, turnId, {
    text: error,
    isError: true,
  });
}

export function setChatSandbox(id: string, sandboxId: string) {
  const session = mutateSession(id, (current) => ({
    ...current,
    sandboxId,
  }));

  return session ? toSnapshot(session) : null;
}

export function setClaudeSession(id: string, claudeSessionId: string) {
  const session = mutateSession(id, (current) => ({
    ...current,   
    claudeSessionId,
  }));

  return session ? toSnapshot(session) : null;
}

export function setChatPreview(id: string, updates: Partial<ChatPreview>) {
  const session = mutateSession(id, (current) => ({
    ...current,
    preview: {
      ...current.preview,
      ...updates,
      lastCheckedAt: now(),
    },
  }));

  return session ? toSnapshot(session) : null;
}
