"use client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { ChatEvent, ChatQuestion, ChatSnapshot, ChatTurn, ChatTurnActivity } from "@/lib/chat-types";
import {
  ArrowUp,
  ArrowUpRight,
  CheckCircle2,
  CircleAlert,
  Globe2,
  LoaderCircle,
  Sparkles,
  TerminalSquare,
  Wrench,
} from "lucide-react";
import { FormEvent, KeyboardEvent, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

function formatTimestamp(timestamp: string) {
  return new Date(timestamp).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

async function callJsonApi<TResponse>(
  url: string,
  body: Record<string, string>,
): Promise<TResponse> {
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });

  const json = (await response.json().catch(() => null)) as
    | (TResponse & { error?: string })
    | { error?: string }
    | null;

  if (!response.ok) {
    throw new Error(json?.error || "Request failed.");
  }

  return json as TResponse;
}

async function fetchChatSnapshot(chatId: string) {
  const response = await fetch(`/api/chat/${chatId}`, {
    cache: "no-store",
  });

  if (response.status === 404) {
    return null;
  }

  if (!response.ok) {
    throw new Error("Failed to load chat.");
  }

  return (await response.json()) as ChatSnapshot;
}

function syncChatQuery(chatId: string | null) {
  const url = new URL(window.location.href);

  if (chatId) {
    url.searchParams.set("chat", chatId);
  } else {
    url.searchParams.delete("chat");
  }

  window.history.replaceState({}, "", url);
}

function getChatStatusLabel(status: ChatSnapshot["status"] | "idle") {
  if (status === "running") {
    return "Working";
  }

  if (status === "error") {
    return "Needs attention";
  }

  return "Ready";
}

function getChatStatusClassName(status: ChatSnapshot["status"] | "idle") {
  if (status === "running") {
    return "border-white/10 bg-white/[0.08] text-stone-100";
  }

  if (status === "error") {
    return "border-rose-400/20 bg-rose-400/10 text-rose-100";
  }

  return "border-emerald-300/20 bg-emerald-300/10 text-emerald-100";
}

function getActivityStateMeta(activity: ChatTurnActivity) {
  if (activity.state === "running") {
    return {
      icon: <LoaderCircle className="size-4 animate-spin text-stone-300" />,
      label: "Running",
      className: "border-white/10 bg-white/[0.05] text-stone-200",
    };
  }

  if (activity.state === "error") {
    return {
      icon: <CircleAlert className="size-4 text-rose-300" />,
      label: "Issue",
      className: "border-rose-400/20 bg-rose-400/10 text-rose-100",
    };
  }

  return {
    icon: <CheckCircle2 className="size-4 text-emerald-300" />,
    label: "Done",
    className: "border-emerald-300/20 bg-emerald-300/10 text-emerald-100",
  };
}

function UserMessageBubble({ turn }: { turn: ChatTurn }) {
  return (
    <div className="flex justify-end">
      <div className="w-full max-w-2xl">
        <div className="rounded-[26px] border border-emerald-300/20 bg-emerald-300/[0.11] px-5 py-4 text-emerald-50 shadow-[0_20px_40px_rgba(0,0,0,0.18)]">
          <div className="flex items-center justify-between gap-3">
            <span className="text-[11px] uppercase tracking-[0.26em] text-emerald-100/70">You</span>
            <span className="text-xs text-emerald-100/70">{formatTimestamp(turn.userMessage.createdAt)}</span>
          </div>
          <div className="mt-3 whitespace-pre-wrap text-[15px] leading-7">{turn.userMessage.text}</div>
        </div>
      </div>
    </div>
  );
}

function ToolActivityRow({ activity }: { activity: ChatTurnActivity }) {
  const meta = getActivityStateMeta(activity);
  const title = activity.description?.trim() || activity.label;
  const extraOutput =
    activity.backgroundTaskId && !activity.output?.includes(activity.backgroundTaskId)
      ? `Background task id: ${activity.backgroundTaskId}`
      : undefined;
  const output = [activity.output?.trim(), extraOutput].filter(Boolean).join("\n\n");
  const toolIcon =
    activity.toolName === "Bash" ? (
      <TerminalSquare className="size-4 text-stone-300" />
    ) : (
      <Wrench className="size-4 text-stone-300" />
    );

  return (
    <div className="rounded-[22px] border border-white/8 bg-white/[0.035] px-4 py-3">
      <div className="flex items-start gap-3">
        <div className="mt-0.5 flex size-8 items-center justify-center rounded-2xl border border-white/10 bg-black/25">
          {toolIcon}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] uppercase tracking-[0.22em] text-stone-500">
              {activity.toolName}
            </span>
            <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs ${meta.className}`}>
              {meta.icon}
              {meta.label}
            </span>
          </div>
          <p className="mt-2 text-sm leading-6 text-stone-200">{title}</p>
          {activity.command && activity.command !== title ? (
            <pre className="mt-2 overflow-x-auto rounded-2xl border border-white/8 bg-black/20 px-3 py-2 font-mono text-xs leading-5 whitespace-pre-wrap text-stone-400">
              {activity.command}
            </pre>
          ) : null}
          {output ? (
            <details className="mt-2 group">
              <summary className="cursor-pointer list-none text-xs text-stone-500 transition-colors group-open:text-stone-300">
                View output
              </summary>
              <pre className="mt-2 overflow-x-auto rounded-2xl border border-white/8 bg-black/30 px-3 py-3 font-mono text-xs leading-5 whitespace-pre-wrap text-stone-300">
                {output}
              </pre>
            </details>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function QuestionCard({
  question,
  interactive,
  disabled,
  onSelectChoice,
}: {
  question: ChatQuestion;
  interactive: boolean;
  disabled: boolean;
  onSelectChoice: (value: string) => void;
}) {
  return (
    <div className="rounded-[26px] border border-amber-300/20 bg-amber-200/[0.08] px-5 py-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[11px] uppercase tracking-[0.24em] text-amber-100/75">Question</span>
        <span className="rounded-full border border-amber-200/15 bg-black/10 px-2 py-0.5 text-xs text-amber-50/75">
          {question.status === "pending" ? "Waiting for you" : "Answered"}
        </span>
      </div>

      <div className="mt-3 space-y-4">
        {question.questions.map((item, index) => {
          const canClickChoices = interactive && !disabled && !item.multiSelect;

          return (
            <div
              className={index > 0 ? "border-t border-amber-100/10 pt-4" : undefined}
              key={`${question.id}-${item.question}-${index}`}
            >
              <div className="flex flex-wrap items-center gap-2">
                {item.header ? (
                  <span className="rounded-full border border-amber-100/10 bg-black/10 px-2 py-0.5 text-xs text-amber-50/75">
                    {item.header}
                  </span>
                ) : null}
                {item.multiSelect ? (
                  <span className="rounded-full border border-amber-100/10 bg-black/10 px-2 py-0.5 text-xs text-amber-50/75">
                    Multiple selection
                  </span>
                ) : null}
              </div>
              <p className="mt-3 text-sm leading-6 text-amber-50">{item.question}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {item.options.map((option) => (
                  <button
                    className={`rounded-2xl border px-3 py-2 text-left text-sm transition-colors ${
                      canClickChoices
                        ? "border-amber-100/15 bg-black/15 text-amber-50 hover:border-amber-100/30 hover:bg-black/25"
                        : "border-amber-100/10 bg-black/10 text-amber-50/75"
                    }`}
                    disabled={!canClickChoices}
                    key={option.label}
                    onClick={() => onSelectChoice(option.label)}
                    type="button"
                  >
                    <div>{option.label}</div>
                    {option.description ? (
                      <div className="mt-1 text-xs leading-5 text-amber-50/60">{option.description}</div>
                    ) : null}
                  </button>
                ))}
              </div>
              {item.multiSelect && question.status === "pending" ? (
                <p className="mt-3 text-xs leading-5 text-amber-50/60">
                  Use the composer below to answer multi-select questions.
                </p>
              ) : null}
            </div>
          );
        })}
      </div>

      {question.answerText ? (
        <div className="mt-4 rounded-2xl border border-amber-100/10 bg-black/10 px-3 py-3 text-sm text-amber-50/80">
          {question.answerText}
        </div>
      ) : null}
    </div>
  );
}

function AssistantTurnBlock({
  turn,
  isQuestionInteractive,
  isBusy,
  onSelectChoice,
}: {
  turn: ChatTurn;
  isQuestionInteractive: boolean;
  isBusy: boolean;
  onSelectChoice: (value: string) => void;
}) {
  const hasAssistantBody = Boolean(turn.assistantMessage?.text?.trim()) || turn.status === "running";

  return (
    <div className="flex justify-start">
      <div className="w-full max-w-3xl space-y-3">
        {turn.activities.map((activity) => (
          <ToolActivityRow activity={activity} key={activity.id} />
        ))}

        {hasAssistantBody ? (
          <div className="rounded-[28px] border border-white/10 bg-[#171a20] px-5 py-4 shadow-[0_24px_48px_rgba(0,0,0,0.24)]">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <div className="flex size-8 items-center justify-center rounded-2xl border border-white/10 bg-black/20">
                  <Sparkles className="size-4 text-stone-100" />
                </div>
                <span className="text-[11px] uppercase tracking-[0.26em] text-stone-500">Claude</span>
              </div>
              <div className="flex items-center gap-3">
                {turn.status === "running" ? (
                  <span className="inline-flex items-center gap-2 text-xs text-stone-400">
                    <LoaderCircle className="size-4 animate-spin" />
                    Working
                  </span>
                ) : null}
                <span className="text-xs text-stone-500">
                  {formatTimestamp(turn.assistantMessage?.updatedAt ?? turn.createdAt)}
                </span>
              </div>
            </div>

            <div className="mt-4 whitespace-pre-wrap text-[15px] leading-7 text-stone-100">
              {turn.assistantMessage?.text?.trim() || "Working on it..."}
            </div>
          </div>
        ) : null}

        {turn.question ? (
          <QuestionCard
            disabled={isBusy}
            interactive={isQuestionInteractive}
            onSelectChoice={onSelectChoice}
            question={turn.question}
          />
        ) : null}
      </div>
    </div>
  );
}

const Page = () => {
  const [prompt, setPrompt] = useState("");
  const [chatId, setChatId] = useState<string | null>(null);
  const [chat, setChat] = useState<ChatSnapshot | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const composerRef = useRef<HTMLTextAreaElement>(null);
  const feedEndRef = useRef<HTMLDivElement>(null);

  const status = chat?.status ?? (chatId ? "running" : "idle");
  const isRunning = status === "running";
  const canSubmit = Boolean(prompt.trim()) && !isSubmitting && !isRunning;

  const latestPendingQuestionTurnId =
    [...(chat?.turns ?? [])].reverse().find((turn) => turn.question?.status === "pending")?.id ?? null;

  useEffect(() => {
    const initialChatId = new URLSearchParams(window.location.search).get("chat");
    if (initialChatId) {
      setChatId(initialChatId);
    }
  }, []);

  useEffect(() => {
    if (!chatId) {
      setChat(null);
      return;
    }

    let cancelled = false;

    void (async () => {
      try {
        const snapshot = await fetchChatSnapshot(chatId);

        if (cancelled) {
          return;
        }

        if (!snapshot) {
          setChatId(null);
          setChat(null);
          setLoadError("Chat expired. Start a new one.");
          syncChatQuery(null);
          return;
        }

        setChat(snapshot);
        setLoadError(snapshot.error ?? null);
      } catch (error) {
        if (cancelled) {
          return;
        }

        setLoadError(error instanceof Error ? error.message : "Failed to load chat.");
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [chatId]);

  useEffect(() => {
    if (!chatId) {
      return;
    }

    const eventSource = new EventSource(`/api/chat/${chatId}/events`);

    eventSource.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data) as ChatEvent;
        if (data.type !== "snapshot") {
          return;
        }

        setChat(data.snapshot);
        setLoadError(data.snapshot.error ?? null);
      } catch {
        // Ignore malformed events and keep the existing connection alive.
      }
    };

    return () => {
      eventSource.close();
    };
  }, [chatId]);

  useEffect(() => {
    const element = composerRef.current;
    if (!element) {
      return;
    }

    element.style.height = "0px";
    element.style.height = `${Math.min(element.scrollHeight, 220)}px`;
  }, [prompt]);

  useEffect(() => {
    feedEndRef.current?.scrollIntoView({
      block: "end",
    });
  }, [chat]);

  const submitMessage = async (value: string) => {
    const trimmed = value.trim();
    if (!trimmed) {
      toast("Enter a message first");
      return;
    }

    setIsSubmitting(true);

    try {
      if (!chatId) {
        const data = await callJsonApi<{ chatId: string }>("/api/chat", { message: trimmed });
        syncChatQuery(data.chatId);
        setChatId(data.chatId);
      } else {
        await callJsonApi<{ chatId: string }>(`/api/chat/${chatId}/messages`, {
          message: trimmed,
        });
      }

      setLoadError(null);
      setPrompt("");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Request failed.";
      setLoadError(message);
      toast(message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    await submitMessage(prompt);
  };

  const handleComposerKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();

      if (canSubmit) {
        void submitMessage(prompt);
      }
    }
  };

  return (
    <main className="min-h-screen bg-[#090b10] text-stone-100">
      <div className="relative isolate overflow-hidden">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top,_rgba(96,165,250,0.14),_transparent_38%),radial-gradient(circle_at_bottom_right,_rgba(52,211,153,0.1),_transparent_28%)]" />

        <section className="mx-auto flex min-h-screen max-w-5xl flex-col px-4 py-6 sm:px-6">
          <div className="flex min-h-[calc(100vh-3rem)] flex-1 flex-col overflow-hidden rounded-[32px] border border-white/10 bg-[#0f1218]/95 shadow-[0_30px_120px_rgba(0,0,0,0.45)] backdrop-blur">
            <header className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 px-5 py-4">
              <div>
                <p className="text-[11px] uppercase tracking-[0.28em] text-stone-500">Claude Chat</p>
                <h1 className="mt-2 text-2xl font-semibold tracking-[-0.04em] text-stone-50">
                  Agent conversation
                </h1>
                <p className="mt-1 text-sm leading-6 text-stone-400">
                  Tool activity stays subtle. Claude&apos;s reply stays primary.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Badge className={getChatStatusClassName(status)} variant="outline">
                  {getChatStatusLabel(status)}
                </Badge>

                {chat?.preview.url ? (
                  <Button asChild className="rounded-2xl" size="sm" variant="outline">
                    <a href={chat.preview.url} rel="noreferrer" target="_blank">
                      <Globe2 className="size-4" />
                      Preview
                      <ArrowUpRight className="size-4" />
                    </a>
                  </Button>
                ) : chat?.preview.status === "checking" ? (
                  <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-xs text-stone-300">
                    <LoaderCircle className="size-3.5 animate-spin" />
                    Checking preview
                  </span>
                ) : null}
              </div>
            </header>

            {chat?.preview.error ? (
              <div className="border-b border-white/10 bg-white/[0.03] px-5 py-3 text-sm text-stone-300">
                {chat.preview.error}
              </div>
            ) : null}

            {loadError ? (
              <div className="border-b border-rose-400/15 bg-rose-400/10 px-5 py-3 text-sm text-rose-100">
                {loadError}
              </div>
            ) : null}

            <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-6">
              {chat?.turns.length ? (
                <div className="mx-auto flex max-w-3xl flex-col gap-6">
                  {chat.turns.map((turn) => (
                    <div className="space-y-3" key={turn.id}>
                      <UserMessageBubble turn={turn} />
                      <AssistantTurnBlock
                        isBusy={isSubmitting || isRunning}
                        isQuestionInteractive={turn.id === latestPendingQuestionTurnId && !isRunning}
                        onSelectChoice={(value) => {
                          void submitMessage(value);
                        }}
                        turn={turn}
                      />
                    </div>
                  ))}
                  <div ref={feedEndRef} />
                </div>
              ) : (
                <div className="mx-auto flex h-full max-w-2xl items-center">
                  <div className="rounded-[30px] border border-white/10 bg-white/[0.03] p-8 shadow-[0_24px_48px_rgba(0,0,0,0.22)]">
                    <p className="text-[11px] uppercase tracking-[0.26em] text-stone-500">Start here</p>
                    <h2 className="mt-3 text-3xl font-semibold tracking-[-0.05em] text-stone-50">
                      Build with Claude in one thread
                    </h2>
                    <p className="mt-3 text-sm leading-7 text-stone-400">
                      Ask Claude to build, debug, or refine code inside the sandbox. Tool calls,
                      results, and follow-up questions will appear inline as the run unfolds.
                    </p>
                  </div>
                </div>
              )}
            </div>

            <div className="border-t border-white/10 bg-[#0d1015]/90 px-4 py-4 sm:px-6">
              <form className="mx-auto max-w-3xl" onSubmit={handleSubmit}>
                <div className="rounded-[28px] border border-white/10 bg-black/20 p-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.02)]">
                  <textarea
                    className="min-h-[52px] max-h-[220px] w-full resize-none bg-transparent px-1 py-2 text-[15px] leading-7 text-stone-100 outline-none placeholder:text-stone-500 disabled:cursor-not-allowed disabled:text-stone-500"
                    disabled={isRunning}
                    onChange={(event) => setPrompt(event.target.value)}
                    onKeyDown={handleComposerKeyDown}
                    placeholder={
                      isRunning
                        ? "Claude is wrapping up the current turn."
                        : "Ask Claude to build, debug, or refine something in the sandbox."
                    }
                    ref={composerRef}
                    rows={1}
                    value={prompt}
                  />

                  <div className="mt-3 flex items-center justify-between gap-3">
                    <p className="text-xs leading-5 text-stone-500">
                      {latestPendingQuestionTurnId && !isRunning
                        ? "You can answer the inline question or type your own response."
                        : "Press Enter to send. Use Shift+Enter for a new line."}
                    </p>

                    <Button
                      className="rounded-2xl"
                      disabled={!canSubmit}
                      size="lg"
                      type="submit"
                      variant="secondary"
                    >
                      {isSubmitting ? (
                        <>
                          <LoaderCircle className="size-4 animate-spin" />
                          Sending
                        </>
                      ) : (
                        <>
                          Send
                          <ArrowUp className="size-4" />
                        </>
                      )}
                    </Button>
                  </div>
                </div>
              </form>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
};

export default Page;
