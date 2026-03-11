"use client";

import { Button } from "@/components/ui/button";
import { useTRPC } from "@/server/trpc/client";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ArrowUpRight, Globe2, LoaderCircle, Sparkles, TerminalSquare } from "lucide-react";
import { FormEvent, useState } from "react";
import { toast } from "sonner";

const Page = () => {
  const trpc = useTRPC();
  const [prompt, setPrompt] = useState("");
  const [runId, setRunId] = useState<string | null>(null);

  const createRun = useMutation(
    trpc.createRun.mutationOptions({
      onSuccess: (data) => {
        setRunId(data.runId);
        setPrompt("");
        toast("Claude is working in the sandbox");
      },
      onError: () => {
        toast("Failed to trigger Claude");
      },
    })
  );

  const run = useQuery({
    ...trpc.getRun.queryOptions(
      {
        runId: runId ?? "00000000-0000-0000-0000-000000000000",
      },
    ),
    enabled: Boolean(runId),
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      return status === "completed" || status === "failed" ? false : 2_000;
    },
  });

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const value = prompt.trim();
    if (!value) {
      toast("Enter a prompt first");
      return;
    }

    createRun.mutate({ prompt: value });
  };

  const status = run.data?.status ?? (runId ? "queued" : "idle");
  const statusClassName =
    status === "completed"
      ? "border-emerald-300/20 bg-emerald-300/10 text-emerald-100"
      : status === "failed"
        ? "border-rose-300/20 bg-rose-300/10 text-rose-100"
        : "border-white/10 bg-white/8 text-stone-100";

  return (
    <main className="relative min-h-screen overflow-hidden bg-[#0c0f0d] px-6 py-10 text-stone-50">
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute left-[8%] top-[10%] h-56 w-56 rounded-full bg-emerald-300/12 blur-3xl" />
        <div className="absolute bottom-[12%] right-[10%] h-72 w-72 rounded-full bg-amber-200/10 blur-3xl" />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top,rgba(255,255,255,0.08),transparent_35%),linear-gradient(180deg,rgba(255,255,255,0.03),transparent_30%)]" />
      </div>

      <section className="relative mx-auto grid w-full max-w-6xl gap-6 lg:grid-cols-[1.15fr_0.85fr]">
        <div className="rounded-[2rem] border border-white/10 bg-white/6 p-7 shadow-[0_30px_120px_rgba(0,0,0,0.45)] backdrop-blur-xl">
          <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/8 px-3 py-1 text-[11px] uppercase tracking-[0.28em] text-stone-300">
            <Sparkles className="size-3.5" />
            Claude Code in E2B
          </div>

          <div className="mt-8 max-w-3xl space-y-5">
            <h1 className="text-4xl leading-tight font-semibold tracking-[-0.04em] text-stone-50 sm:text-5xl">
              Launch polished app ideas into a real sandbox.
            </h1>
            <p className="max-w-2xl text-base leading-7 text-stone-300">
              Give Claude a task, let it build inside E2B, and open the generated app as soon
              as the preview is ready. This view keeps the flow minimal: prompt in, sandbox
              link out, with the raw run output alongside it.
            </p>
          </div>

          <div className="mt-8 flex flex-wrap gap-3 text-sm text-stone-200">
            <div className="rounded-2xl border border-white/10 bg-black/20 px-4 py-3">
              <div className="text-[11px] uppercase tracking-[0.22em] text-stone-500">Runtime</div>
              <div className="mt-1">Fresh Claude sandbox</div>
            </div>
            <div className="rounded-2xl border border-white/10 bg-black/20 px-4 py-3">
              <div className="text-[11px] uppercase tracking-[0.22em] text-stone-500">Preview</div>
              <div className="mt-1">Port 3000 link</div>
            </div>
            <div className="rounded-2xl border border-white/10 bg-black/20 px-4 py-3">
              <div className="text-[11px] uppercase tracking-[0.22em] text-stone-500">Provider</div>
              <div className="mt-1">Anthropic or gateway-backed MiniMax</div>
            </div>
          </div>

          <form
            className="mt-10 rounded-[1.75rem] border border-white/10 bg-[#111513]/90 p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]"
            onSubmit={handleSubmit}
          >
            <div className="flex items-center justify-between gap-3 px-2 pb-3">
              <div>
                <p className="text-sm font-medium text-stone-100">Describe the app you want Claude to build</p>
                <p className="text-sm text-stone-400">Keep it concrete. Claude will create a fresh web app in the sandbox.</p>
              </div>
              <div className="hidden rounded-full border border-white/10 bg-white/6 px-3 py-1 text-xs text-stone-300 sm:block">
                Single prompt run
              </div>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row">
              <input
                className="h-14 flex-1 rounded-2xl border border-white/10 bg-stone-950/80 px-5 text-sm text-white outline-none transition-colors placeholder:text-stone-500 focus:border-emerald-200/35"
                onChange={(event) => setPrompt(event.target.value)}
                placeholder="Build a quiet luxury interior design studio landing page with a contact form..."
                value={prompt}
              />
              <Button
                className="h-14 rounded-2xl border border-emerald-200/20 bg-stone-100 px-5 text-sm font-semibold text-stone-950 hover:bg-emerald-50"
                disabled={createRun.isPending}
                type="submit"
              >
                {createRun.isPending ? (
                  <>
                    <LoaderCircle className="size-4 animate-spin" />
                    Launching
                  </>
                ) : (
                  <>
                    Run Claude
                    <TerminalSquare className="size-4" />
                  </>
                )}
              </Button>
            </div>
          </form>
        </div>

        <aside className="rounded-[2rem] border border-white/10 bg-[#101311]/88 p-5 shadow-[0_24px_80px_rgba(0,0,0,0.35)] backdrop-blur-xl">
          <div className="flex items-start justify-between gap-4 border-b border-white/8 pb-4">
            <div>
              <p className="text-[11px] uppercase tracking-[0.28em] text-stone-500">Run State</p>
              <h2 className="mt-2 text-xl font-semibold text-stone-100">
                {runId ? `Run ${runId.slice(0, 8)}` : "No active run"}
              </h2>
            </div>
            <div className={`rounded-full border px-3 py-1 text-xs capitalize ${statusClassName}`}>
              {status}
            </div>
          </div>

          {!runId ? (
            <div className="mt-6 rounded-[1.5rem] border border-dashed border-white/10 bg-white/4 p-5 text-sm leading-7 text-stone-400">
              Submit a task to see the sandbox link, Claude output, and any logs from the run.
            </div>
          ) : (
            <div className="mt-5 space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-2xl border border-white/10 bg-black/20 p-4">
                  <div className="text-[11px] uppercase tracking-[0.22em] text-stone-500">Run Id</div>
                  <div className="mt-2 font-mono text-sm text-stone-200">{runId}</div>
                </div>
                <div className="rounded-2xl border border-white/10 bg-black/20 p-4">
                  <div className="text-[11px] uppercase tracking-[0.22em] text-stone-500">Sandbox</div>
                  <div className="mt-2 text-sm text-stone-200">
                    {run.data?.sandboxId ? run.data.sandboxId.slice(0, 18) : "Provisioning..."}
                  </div>
                </div>
              </div>

              {run.data?.sandboxUrl ? (
                <a
                  className="inline-flex h-11 items-center gap-2 rounded-2xl border border-white/10 bg-stone-100 px-4 text-sm font-medium text-stone-950 transition-colors hover:bg-white"
                  href={run.data.sandboxUrl}
                  rel="noreferrer"
                  target="_blank"
                >
                  <Globe2 className="size-4" />
                  Open sandbox app
                  <ArrowUpRight className="size-4" />
                </a>
              ) : null}

              {run.data?.error ? (
                <div className="rounded-2xl border border-rose-300/20 bg-rose-300/10 p-4 text-sm leading-6 text-rose-100">
                  {run.data.error}
                </div>
              ) : null}

              {run.data?.stdout ? (
                <div className="space-y-2">
                  <p className="text-[11px] uppercase tracking-[0.28em] text-stone-500">
                    Claude Output
                  </p>
                  <pre className="max-h-80 overflow-auto rounded-[1.5rem] border border-white/10 bg-black/35 p-4 text-xs leading-6 text-stone-200 whitespace-pre-wrap">
                    {run.data.stdout}
                  </pre>
                </div>
              ) : null}

              {run.data?.stderr ? (
                <div className="space-y-2">
                  <p className="text-[11px] uppercase tracking-[0.28em] text-stone-500">
                    Logs
                  </p>
                  <pre className="max-h-56 overflow-auto rounded-[1.5rem] border border-white/10 bg-black/35 p-4 text-xs leading-6 text-stone-300 whitespace-pre-wrap">
                    {run.data.stderr}
                  </pre>
                </div>
              ) : null}
            </div>
          )}
        </aside>
      </section>
    </main>
  );
};

export default Page;
