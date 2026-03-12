import { Sandbox } from "e2b";
import {
  applyClaudeTurnEvent,
  finalizeChatTurn,
  getChatSession,
  markChatTurnError,
  setChatPreview,
  setChatSandbox,
  setClaudeSession,
} from "./chat-store";
import {
  getClaudeSessionId,
  parseClaudeStreamChunk,
  parseClaudeStreamLine,
  parseRemainingClaudeStream,
} from "./claude-stream";

const DEFAULT_TEMPLATE = process.env.E2B_CLAUDE_TEMPLATE ?? "claude";
const APP_DIRECTORY = "/home/user/app";
const SANDBOX_TIMEOUT_MS = 20 * 60 * 1000;
const CLAUDE_TIMEOUT_MS = SANDBOX_TIMEOUT_MS;

const chatQueues = new Map<string, Promise<void>>();

type CommandExitResult = {
  stdout?: string;
  stderr?: string;
};

function getClaudeEnv() {
  const envs: Record<string, string> = {};

  if (process.env.ANTHROPIC_API_KEY) {
    envs.ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY;
  }

  if (process.env.CLAUDE_CODE_BASE_URL) {
    envs.ANTHROPIC_BASE_URL = process.env.CLAUDE_CODE_BASE_URL;
  }

  if (process.env.CLAUDE_CODE_AUTH_TOKEN) {
    envs.ANTHROPIC_AUTH_TOKEN = process.env.CLAUDE_CODE_AUTH_TOKEN;
  }

  if (process.env.CLAUDE_CODE_MODEL) {
    envs.ANTHROPIC_MODEL = process.env.CLAUDE_CODE_MODEL;
  }

  if (process.env.CLAUDE_CODE_DEFAULT_SONNET_MODEL) {
    envs.ANTHROPIC_DEFAULT_SONNET_MODEL = process.env.CLAUDE_CODE_DEFAULT_SONNET_MODEL;
  }

  if (process.env.CLAUDE_CODE_DEFAULT_OPUS_MODEL) {
    envs.ANTHROPIC_DEFAULT_OPUS_MODEL = process.env.CLAUDE_CODE_DEFAULT_OPUS_MODEL;
  }

  if (!envs.ANTHROPIC_API_KEY && !(envs.ANTHROPIC_BASE_URL && envs.ANTHROPIC_AUTH_TOKEN)) {
    throw new Error(
      "Missing Claude credentials. Set ANTHROPIC_API_KEY or CLAUDE_CODE_BASE_URL + CLAUDE_CODE_AUTH_TOKEN.",
    );
  }

  return envs;
}

function buildTaskPrompt(prompt: string) {
  return [
    "E2B sandbox constraints:",
    `- Working directory: ${APP_DIRECTORY} (only edit files here)`,
    "- Use port 3000 for any servers",
    "",
    prompt,
  ].join("\n");
}

function buildClaudeCommand() {
  return `bash -lc 'mkdir -p "${APP_DIRECTORY}" && cd "${APP_DIRECTORY}" && claude --dangerously-skip-permissions --verbose --output-format stream-json ${'${CLAUDE_SESSION_ID:+--resume "$CLAUDE_SESSION_ID"}'} -p "$TASK_PROMPT"'`;
}

async function waitForPreview(sandbox: Sandbox) {
  try {
    await sandbox.commands.run(
      `bash -lc 'for i in $(seq 1 30); do (echo > /dev/tcp/127.0.0.1/3000) >/dev/null 2>&1 && exit 0; sleep 2; done; exit 1'`,
      {
        timeoutMs: 65_000,
      },
    );
  } catch {
    return false;
  }

  return true;
}

function getCommandExitResult(error: unknown): CommandExitResult | null {
  if (!error || typeof error !== "object" || !("result" in error)) {
    return null;
  }

  const result = (error as { result?: unknown }).result;
  if (!result || typeof result !== "object") {
    return null;
  }

  return result as CommandExitResult;
}

async function ensureSandbox(chatId: string, sandboxId: string | undefined) {
  if (sandboxId) {
    return sandboxId;
  }

  const sandbox = await Sandbox.create(DEFAULT_TEMPLATE, {
    envs: getClaudeEnv(),
    timeoutMs: SANDBOX_TIMEOUT_MS,
  });

  setChatSandbox(chatId, sandbox.sandboxId);

  return sandbox.sandboxId;
}

async function refreshPreview(chatId: string, sandboxId: string) {
  setChatPreview(chatId, {
    status: "checking",
    error: undefined,
  });

  try {
    const sandbox = await Sandbox.connect(sandboxId);
    const previewReady = await waitForPreview(sandbox);

    if (!previewReady) {
      setChatPreview(chatId, {
        status: "unavailable",
        error: "Preview did not confirm on port 3000.",
      });
      return;
    }

    setChatPreview(chatId, {
      status: "ready",
      url: `https://${sandbox.getHost(3000)}`,
      error: undefined,
    });
  } catch (error) {
    setChatPreview(chatId, {
      status: "unavailable",
      error: error instanceof Error ? error.message : "Preview check failed.",
    });
  }
}

function applyClaudeLine(
  chatId: string,
  turnId: string,
  line: string,
  streamState: { sessionId?: string; assistantText?: string; sawTerminalResult: boolean },
) {
  const sessionId = getClaudeSessionId(line);
  if (sessionId && sessionId !== streamState.sessionId) {
    streamState.sessionId = sessionId;
    setClaudeSession(chatId, sessionId);
  }

  for (const event of parseClaudeStreamLine(line)) {
    if (event.type === "assistant-text" && event.text.trim()) {
      streamState.assistantText = event.text.trim();
    }

    if (event.type === "result") {
      streamState.sawTerminalResult = true;
      if (event.text?.trim()) {
        streamState.assistantText = event.text.trim();
      }
    }

    applyClaudeTurnEvent(chatId, turnId, event);
  }
}

async function runChatTurn(chatId: string, turnId: string, prompt: string) {
  let stdout = "";
  let stderr = "";
  let stdoutBuffer = "";
  let sandboxId: string | undefined;

  const streamState: {
    sessionId?: string;
    assistantText?: string;
    sawTerminalResult: boolean;
  } = {
    sawTerminalResult: false,
  };

  try {
    const currentChat = getChatSession(chatId);
    if (!currentChat) {
      throw new Error(`Chat ${chatId} was not found.`);
    }

    streamState.sessionId = currentChat.claudeSessionId;

    sandboxId = await ensureSandbox(chatId, currentChat.sandboxId);
    const sandbox = await Sandbox.connect(sandboxId);

    await sandbox.commands.run(buildClaudeCommand(), {
      envs: {
        ...getClaudeEnv(),
        TASK_PROMPT: buildTaskPrompt(prompt),
        CLAUDE_SESSION_ID: streamState.sessionId ?? "",
      },
      timeoutMs: CLAUDE_TIMEOUT_MS,
      onStdout: (chunk) => {
        stdout += chunk;
        const parsed = parseClaudeStreamChunk(stdoutBuffer, chunk);
        stdoutBuffer = parsed.buffer;

        for (const line of parsed.lines) {
          applyClaudeLine(chatId, turnId, line, streamState);
        }
      },
      onStderr: (chunk) => {
        stderr += chunk;
      },
    });

    for (const line of parseRemainingClaudeStream(stdoutBuffer)) {
      applyClaudeLine(chatId, turnId, line, streamState);
    }

    if (!streamState.sawTerminalResult) {
      finalizeChatTurn(chatId, turnId, {
        text: streamState.assistantText,
      });
    }

    if (sandboxId) {
      void refreshPreview(chatId, sandboxId);
    }
  } catch (error) {
    if (streamState.sawTerminalResult) {
      if (sandboxId) {
        void refreshPreview(chatId, sandboxId);
      }
      return;
    }

    const commandResult = getCommandExitResult(error);
    const message =
      error instanceof Error
        ? error.message
        : stderr || commandResult?.stderr || stdout || commandResult?.stdout || "Claude run failed.";

    markChatTurnError(chatId, turnId, message);
  }
}

export function enqueueChatExecution(chatId: string, task: () => Promise<void>) {
  const previous = chatQueues.get(chatId) ?? Promise.resolve();
  const run = previous.catch(() => undefined).then(task);

  const tracked = run.finally(() => {
    if (chatQueues.get(chatId) === tracked) {
      chatQueues.delete(chatId);
    }
  });

  chatQueues.set(chatId, tracked);
  return tracked;
}

export async function executeChatTurn(chatId: string, turnId: string, prompt: string) {
  return enqueueChatExecution(chatId, () => runChatTurn(chatId, turnId, prompt));
}
