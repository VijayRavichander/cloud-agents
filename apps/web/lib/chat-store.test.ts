import assert from "node:assert/strict";
import { test } from "bun:test";
import {
  appendUserMessage,
  applyClaudeTurnEvent,
  createChat,
  getChatSnapshot,
} from "./chat-store";

test("groups tool activity and the final reply into the same assistant turn", () => {
  const chat = createChat("Build me a Next.js app");
  const chatId = chat.snapshot.id;

  applyClaudeTurnEvent(chatId, chat.turnId, {
    type: "tool-use",
    toolUseId: "tool-1",
    toolName: "Bash",
    label: "List files in current directory",
    description: "List files in current directory",
    command: "ls -la /home/user/app",
  });

  applyClaudeTurnEvent(chatId, chat.turnId, {
    type: "tool-result",
    toolUseId: "tool-1",
    output: "total 8",
    isError: false,
  });

  applyClaudeTurnEvent(chatId, chat.turnId, {
    type: "assistant-text",
    text: "Sure! Let me first check what's in the current directory.",
  });

  applyClaudeTurnEvent(chatId, chat.turnId, {
    type: "result",
    text: "The directory is empty. I can create a new Next.js app for you.",
    isError: false,
  });

  const snapshot = getChatSnapshot(chatId);
  assert.ok(snapshot);
  assert.equal(snapshot.status, "idle");
  assert.equal(snapshot.turns.length, 1);
  assert.equal(snapshot.turns[0]?.activities.length, 1);
  assert.equal(snapshot.turns[0]?.activities[0]?.state, "success");
  assert.equal(
    snapshot.turns[0]?.assistantMessage?.text,
    "The directory is empty. I can create a new Next.js app for you.",
  );
  assert.equal(snapshot.turns[0]?.status, "completed");
});

test("question turns unlock the chat and are marked answered by the next user message", () => {
  const chat = createChat("Create a new Next.js app");
  const chatId = chat.snapshot.id;

  applyClaudeTurnEvent(chatId, chat.turnId, {
    type: "question",
    toolUseId: "question-1",
    questions: [
      {
        header: "App type",
        question: "What kind of Next.js app would you like to build?",
        multiSelect: false,
        options: [
          {
            label: "Fresh project (Recommended)",
            description: "Create a new empty Next.js app with the latest version",
          },
          {
            label: "With TypeScript & Tailwind",
            description: "Use create-next-app with TypeScript, Tailwind, and App Router",
          },
        ],
      },
    ],
  });

  applyClaudeTurnEvent(chatId, chat.turnId, {
    type: "result",
    text: "I've asked you a question - please select one of the options above.",
    isError: false,
  });

  const unlockedSnapshot = getChatSnapshot(chatId);
  assert.ok(unlockedSnapshot);
  assert.equal(unlockedSnapshot.status, "idle");
  assert.equal(unlockedSnapshot.turns[0]?.status, "awaiting_user");
  assert.equal(unlockedSnapshot.turns[0]?.question?.status, "pending");

  const followUp = appendUserMessage(chatId, "Fresh project (Recommended)");
  assert.ok(followUp);

  const nextSnapshot = getChatSnapshot(chatId);
  assert.ok(nextSnapshot);
  assert.equal(nextSnapshot.status, "running");
  assert.equal(nextSnapshot.turns.length, 2);
  assert.equal(nextSnapshot.turns[0]?.question?.status, "answered");
  assert.equal(nextSnapshot.turns[0]?.question?.answerText, "Fresh project (Recommended)");
  assert.equal(nextSnapshot.turns[1]?.userMessage.text, "Fresh project (Recommended)");
});
