import "server-only";

export type RunStatus = "queued" | "running" | "completed" | "failed";

export type RunState = {
  id: string;
  prompt: string;
  status: RunStatus;
  sandboxId?: string;
  sandboxUrl?: string;
  stdout?: string;
  stderr?: string;
  error?: string;
  createdAt: string;
  updatedAt: string;
};

declare global {
  var __codegenRuns: Map<string, RunState> | undefined;
}

function getRunStore() {
  if (!globalThis.__codegenRuns) {
    globalThis.__codegenRuns = new Map<string, RunState>();
  }

  return globalThis.__codegenRuns;
}

export function createRun(prompt: string) {
  const id = crypto.randomUUID();
  const timestamp = new Date().toISOString();

  const run: RunState = {
    id,
    prompt,
    status: "queued",
    createdAt: timestamp,
    updatedAt: timestamp,
  };

  getRunStore().set(id, run);

  return run;
}

export function getRun(id: string) {
  return getRunStore().get(id) ?? null;
}

export function updateRun(id: string, updates: Partial<Omit<RunState, "id" | "prompt" | "createdAt">>) {
  const current = getRun(id);
  if (!current) {
    return null;
  }

  const next: RunState = {
    ...current,
    ...updates,
    updatedAt: new Date().toISOString(),
  };

  getRunStore().set(id, next);

  return next;
}
