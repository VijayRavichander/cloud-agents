import type { ChatQuestionItem } from "./chat-types";

const ANSI_PATTERN = new RegExp(
  String.raw`\u001B(?:[@-Z\\-_]|\[[0-?]*[ -/]*[@-~])`,
  "g",
);

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }

  return value as Record<string, unknown>;
}

function getString(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function getBoolean(value: unknown) {
  return typeof value === "boolean" ? value : Boolean(value);
}

function stripAnsi(value: string) {
  return value.replace(ANSI_PATTERN, "");
}

function cleanText(value: string) {
  return stripAnsi(value).trim();
}

function valueToText(value: unknown) {
  if (typeof value === "string") {
    return cleanText(value);
  }

  if (value == null) {
    return undefined;
  }

  try {
    return cleanText(JSON.stringify(value, null, 2));
  } catch {
    return undefined;
  }
}

function getContentBlocks(message: Record<string, unknown> | null) {
  return Array.isArray(message?.content)
    ? message.content
        .map((value) => asRecord(value))
        .filter((value): value is Record<string, unknown> => Boolean(value))
    : [];
}

function compactInlineText(value: string) {
  return cleanText(value).replace(/\s+/g, " ");
}

function getToolLabel(toolName: string, input: Record<string, unknown>) {
  const description = getString(input.description);
  if (description) {
    return compactInlineText(description);
  }

  const command = getString(input.command);
  if (command) {
    return compactInlineText(command);
  }

  return toolName;
}

function uniqueText(parts: Array<string | undefined>) {
  const next: string[] = [];

  for (const part of parts) {
    const value = part?.trim();
    if (!value || next.includes(value)) {
      continue;
    }

    next.push(value);
  }

  return next;
}

function getToolResultOutput(
  blockContent: string | undefined,
  toolUseResult: unknown,
) {
  const resultRecord = asRecord(toolUseResult);
  const parts = uniqueText([
    blockContent,
    valueToText(resultRecord?.stdout),
    valueToText(resultRecord?.stderr),
    typeof toolUseResult === "string" ? valueToText(toolUseResult) : undefined,
  ]);

  return parts.length > 0 ? parts.join("\n\n") : undefined;
}

function parseQuestionItems(input: Record<string, unknown>) {
  if (!Array.isArray(input.questions)) {
    return [];
  }

  const questions: ChatQuestionItem[] = [];

  for (const item of input.questions) {
    const question = asRecord(item);
    if (!question) {
      continue;
    }

    const prompt = getString(question.question);
    if (!prompt) {
      continue;
    }

    const options = Array.isArray(question.options)
      ? question.options
          .map((option) => asRecord(option))
          .filter((option): option is Record<string, unknown> => Boolean(option))
          .map((option) => ({
            label: getString(option.label) ?? "Option",
            description: getString(option.description),
          }))
      : [];

    questions.push({
      header: getString(question.header),
      question: prompt,
      multiSelect: getBoolean(question.multiSelect),
      options,
    });
  }

  return questions;
}

export type ClaudeStreamEvent =
  | {
      type: "assistant-text";
      text: string;
    }
  | {
      type: "tool-use";
      toolUseId?: string;
      toolName: string;
      label: string;
      description?: string;
      command?: string;
    }
  | {
      type: "tool-result";
      toolUseId?: string;
      output?: string;
      isError: boolean;
      backgroundTaskId?: string;
    }
  | {
      type: "question";
      toolUseId?: string;
      questions: ChatQuestionItem[];
    }
  | {
      type: "result";
      text?: string;
      isError: boolean;
    };

export function parseClaudeStreamChunk(buffer: string, chunk: string) {
  const combined = `${buffer}${chunk}`;
  const lines = combined.split("\n");
  const nextBuffer = lines.pop() ?? "";

  return {
    buffer: nextBuffer,
    lines: lines.map((line) => line.trim()).filter(Boolean),
  };
}

export function parseRemainingClaudeStream(buffer: string) {
  const trimmed = buffer.trim();
  return trimmed ? [trimmed] : [];
}

export function getClaudeSessionId(line: string) {
  try {
    const parsed = JSON.parse(line) as Record<string, unknown>;
    return getString(parsed.session_id);
  } catch {
    return undefined;
  }
}

export function parseClaudeStreamLine(line: string): ClaudeStreamEvent[] {
  try {
    const parsed = JSON.parse(line) as Record<string, unknown>;
    const type = getString(parsed.type);

    if (type === "assistant") {
      const message = asRecord(parsed.message);
      const events: ClaudeStreamEvent[] = [];

      for (const block of getContentBlocks(message)) {
        const blockType = getString(block.type);

        if (blockType === "text") {
          const text = getString(block.text);
          if (text) {
            events.push({
              type: "assistant-text",
              text,
            });
          }
          continue;
        }

        if (blockType !== "tool_use") {
          continue;
        }

        const toolName = getString(block.name) ?? "Tool";
        const input = asRecord(block.input) ?? {};
        const toolUseId = getString(block.id);

        if (toolName === "AskUserQuestion") {
          const questions = parseQuestionItems(input);
          if (questions.length > 0) {
            events.push({
              type: "question",
              toolUseId,
              questions,
            });
          }
          continue;
        }

        events.push({
          type: "tool-use",
          toolUseId,
          toolName,
          label: getToolLabel(toolName, input),
          description: getString(input.description),
          command: getString(input.command),
        });
      }

      return events;
    }

    if (type === "user") {
      const message = asRecord(parsed.message);
      const toolUseResult = asRecord(parsed.tool_use_result) ?? parsed.tool_use_result;
      const events: ClaudeStreamEvent[] = [];

      for (const block of getContentBlocks(message)) {
        if (getString(block.type) !== "tool_result") {
          continue;
        }

        events.push({
          type: "tool-result",
          toolUseId: getString(block.tool_use_id),
          output: getToolResultOutput(valueToText(block.content), toolUseResult),
          isError: getBoolean(block.is_error),
          backgroundTaskId: getString(asRecord(toolUseResult)?.backgroundTaskId),
        });
      }

      return events;
    }

    if (type === "result") {
      return [
        {
          type: "result",
          text: valueToText(parsed.result),
          isError: getBoolean(parsed.is_error),
        },
      ];
    }

    return [];
  } catch {
    return [];
  }
}
