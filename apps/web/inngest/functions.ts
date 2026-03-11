import { Sandbox } from "e2b";
import { inngest } from "./client";
import { updateRun } from "@/lib/run-store";

const DEFAULT_TEMPLATE = process.env.E2B_CLAUDE_TEMPLATE ?? "claude";
const APP_DIRECTORY = "/home/user/app";
const SANDBOX_TIMEOUT_MS = 20 * 60 * 1000;
const CLAUDE_TIMEOUT_MS = SANDBOX_TIMEOUT_MS;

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
      "Missing Claude credentials. Set ANTHROPIC_API_KEY or CLAUDE_CODE_BASE_URL + CLAUDE_CODE_AUTH_TOKEN."
    );
  }

  return envs;
}

function buildTaskPrompt(prompt: string) {
  return [
    `You are running inside an E2B sandbox.`,
    `Create a fresh web app inside ${APP_DIRECTORY}.`,
    `Use the simplest stack available in the environment.`,
    `The finished app must be accessible on port 3000.`,
    `Install dependencies, start the app, and leave the server running in the background before finishing.`,
    `Do not modify files outside ${APP_DIRECTORY}.`,
    `At the end, print a short summary of what you built and how to access it.`,
    ``,
    `User request:`,
    prompt,
  ].join("\n");
}

async function waitForPreview(sandbox: Sandbox) {
  try {
    await sandbox.commands.run(
      `bash -lc 'for i in $(seq 1 30); do (echo > /dev/tcp/127.0.0.1/3000) >/dev/null 2>&1 && exit 0; sleep 2; done; exit 1'`,
      {
        timeoutMs: 65_000,
      }
    );
  } catch {
    return false;
  }

  return true;
}

export const claudeRunRequested = inngest.createFunction(
  { id: "claude-run-requested" },
  { event: "claude/run.requested" },
  async ({ event, step }) => {
    const { prompt, runId } = event.data as {
      prompt: string;
      runId: string;
    };

    updateRun(runId, {
      status: "running",
    });

    let stdout = "";
    let stderr = "";

    try {
      const sandboxId = await step.run("create-sandbox", async () => {
        const sandbox = await Sandbox.create(DEFAULT_TEMPLATE, {
          envs: getClaudeEnv(),
          timeoutMs: SANDBOX_TIMEOUT_MS,
        });

        return sandbox.sandboxId;
      });

      updateRun(runId, {
        sandboxId,
      });

      const claudeResult = await step.run("run-claude", async () => {
        const sandbox = await Sandbox.connect(sandboxId);

        return sandbox.commands.run(
          `bash -lc 'mkdir -p "${APP_DIRECTORY}" && cd "${APP_DIRECTORY}" && claude --dangerously-skip-permissions -p "$TASK_PROMPT"'`,
          {
            envs: {
              ...getClaudeEnv(),
              TASK_PROMPT: buildTaskPrompt(prompt),
            },
            timeoutMs: CLAUDE_TIMEOUT_MS,
            onStdout: (chunk) => {
              stdout += chunk;
            },
            onStderr: (chunk) => {
              stderr += chunk;
            },
          }
        );
      });

      const previewReady = await step.run("wait-for-preview", async () => {
        const sandbox = await Sandbox.connect(sandboxId);
        return waitForPreview(sandbox);
      });

      const sandboxUrl = await step.run("get-sandbox-url", async () => {
        const sandbox = await Sandbox.connect(sandboxId);
        return `https://${sandbox.getHost(3000)}`;
      });

      updateRun(runId, {
        status: "completed",
        sandboxUrl,
        stdout: claudeResult.stdout || stdout,
        stderr: previewReady ? claudeResult.stderr || stderr : `${claudeResult.stderr || stderr}\nPreview did not confirm on port 3000, but the sandbox URL was still generated.`.trim(),
      });

      return {
        sandboxId,
        sandboxUrl,
        stdout: claudeResult.stdout,
        stderr: claudeResult.stderr,
      };
    } catch (error) {
      updateRun(runId, {
        status: "failed",
        stdout: stdout || undefined,
        stderr: stderr || undefined,
        error: error instanceof Error ? error.message : "Claude run failed.",
      });

      throw error;
    }
  },
);
