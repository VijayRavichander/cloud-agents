import { NextResponse } from "next/server";
import { Daytona } from "@daytonaio/sdk";

const daytona = new Daytona({ apiKey: process.env.DAYTONA_API_KEY });

function normalizePtyOutput(raw: string) {
  return raw
    .replace(/\r/g, "")
    .replace(/\x1B\][^\x07]*(?:\x07|\x1B\\)/g, "")
    .replace(/\x1B(?:[@-Z\\-_]|\[[0-?]*[ -/]*[@-~])/g, "")
    .replace(/[^\x09\x0A\x20-\x7E]/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export async function GET() {
  let sandbox;
  let ptyHandle;

  try {
    sandbox = await daytona.create();

    const output: string[] = [];
    ptyHandle = await sandbox.process.createPty({
      id: "codex-install",
      cwd: "/",
      envs: { TERM: "xterm-256color", LANG: "en_US.UTF-8" },
      cols: 120,
      rows: 30,
      onData: (data) => {
        const text = new TextDecoder().decode(data);
        output.push(text);
        process.stdout.write(text);
      },
    });

    await ptyHandle.waitForConnection();
    await ptyHandle.sendInput(
      [
        "set -e",
        "npm install -g @openai/codex@latest",
        "codex --version",
        "exit",
      ].join("\n") + "\n",
    );

    const result = await ptyHandle.wait();
    console.log(`PTY session completed with exit code: ${result.exitCode}`);

    return NextResponse.json({
      success: result.exitCode === 0,
      exitCode: result.exitCode,
      output: normalizePtyOutput(output.join("").slice(-8000)),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  } finally {
    if (ptyHandle) {
      await ptyHandle.disconnect().catch(() => undefined);
    }
    if (sandbox) {
      await sandbox.delete().catch(() => undefined);
    }
  }
}
