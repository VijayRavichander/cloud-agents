import assert from "node:assert/strict";
import { test } from "bun:test";
import { enqueueChatExecution } from "./claude-chat";

test("serializes queued executions for the same chat", async () => {
  const order: string[] = [];
  const chatId = crypto.randomUUID();

  let releaseFirstTurn = () => {};
  const firstTurnGate = new Promise<void>((resolve) => {
    releaseFirstTurn = resolve;
  });

  const first = enqueueChatExecution(chatId, async () => {
    order.push("first:start");
    await firstTurnGate;
    order.push("first:end");
  });

  const second = enqueueChatExecution(chatId, async () => {
    order.push("second:start");
    order.push("second:end");
  });

  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(order[0], "first:start");
  assert.ok(!order.includes("second:start"));

  releaseFirstTurn();
  await Promise.all([first, second]);

  assert.deepEqual(order, ["first:start", "first:end", "second:start", "second:end"]);
});
