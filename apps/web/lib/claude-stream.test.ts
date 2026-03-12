import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "bun:test";
import { getClaudeSessionId, parseClaudeStreamLine } from "./claude-stream";

const sampleLines = readFileSync(
  new URL("../docs/claude-outputs/output1.jsonl", import.meta.url),
  "utf8",
)
  .trim()
  .split(/\n+/);

test("parses representative Claude stream-json lines", () => {
  assert.equal(
    getClaudeSessionId(sampleLines[0]!),
    "010f3366-9ae7-49ea-8caa-e061ab366cf8",
  );

  const greetingEvents = parseClaudeStreamLine(sampleLines[2]!);
  assert.deepEqual(greetingEvents, [
    {
      type: "assistant-text",
      text: "Hey! How can I help you today?",
    },
  ]);

  const toolUseEvent = parseClaudeStreamLine(sampleLines[7]!)[0];
  assert.ok(toolUseEvent);
  assert.equal(toolUseEvent.type, "tool-use");
  assert.equal(toolUseEvent.toolName, "Bash");
  assert.equal(toolUseEvent.label, "List files in current directory");
  assert.match(toolUseEvent.command ?? "", /ls -la \/home\/user\/app/);

  const questionEvent = parseClaudeStreamLine(sampleLines[11]!)[0];
  assert.ok(questionEvent);
  assert.equal(questionEvent.type, "question");
  assert.equal(questionEvent.questions[0]?.header, "App type");
  assert.equal(questionEvent.questions[0]?.question, "What kind of Next.js app would you like to build?");
  assert.equal(questionEvent.questions[0]?.options.length, 3);

  const toolResultEvent = parseClaudeStreamLine(sampleLines[23]!)[0];
  assert.ok(toolResultEvent);
  assert.equal(toolResultEvent.type, "tool-result");
  assert.equal(toolResultEvent.isError, false);
  assert.ok(!toolResultEvent.output?.includes("\u001b"));
  assert.match(toolResultEvent.output ?? "", /Success! Created app at \/home\/user\/app/);

  const resultEvent = parseClaudeStreamLine(sampleLines[33]!)[0];
  assert.ok(resultEvent);
  assert.equal(resultEvent.type, "result");
  assert.equal(resultEvent.isError, false);
  assert.match(resultEvent.text ?? "", /Your Next\.js app is ready and running/);
});
