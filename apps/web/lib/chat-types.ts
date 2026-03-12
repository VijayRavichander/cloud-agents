export type ChatStatus = "idle" | "running" | "error";
export type ChatTurnStatus = "running" | "completed" | "awaiting_user" | "error";
export type ChatMessageRole = "user" | "assistant";
export type ChatPreviewStatus = "idle" | "checking" | "ready" | "unavailable";
export type ChatTurnActivityState = "running" | "success" | "error";
export type ChatQuestionStatus = "pending" | "answered";

export type ChatMessage = {
  id: string;
  role: ChatMessageRole;
  text: string;
  createdAt: string;
};

export type ChatAssistantMessage = {
  text: string;
  createdAt: string;
  updatedAt: string;
};

export type ChatTurnActivity = {
  id: string;
  toolUseId?: string;
  toolName: string;
  label: string;
  description?: string;
  command?: string;
  output?: string;
  state: ChatTurnActivityState;
  startedAt: string;
  completedAt?: string;
  backgroundTaskId?: string;
};

export type ChatQuestionOption = {
  label: string;
  description?: string;
};

export type ChatQuestionItem = {
  header?: string;
  question: string;
  multiSelect: boolean;
  options: ChatQuestionOption[];
};

export type ChatQuestion = {
  id: string;
  status: ChatQuestionStatus;
  questions: ChatQuestionItem[];
  createdAt: string;
  answeredAt?: string;
  answerText?: string;
};

export type ChatTurn = {
  id: string;
  userMessage: ChatMessage;
  assistantMessage?: ChatAssistantMessage;
  activities: ChatTurnActivity[];
  question?: ChatQuestion;
  status: ChatTurnStatus;
  createdAt: string;
  completedAt?: string;
};

export type ChatPreview = {
  status: ChatPreviewStatus;
  url?: string;
  error?: string;
  lastCheckedAt?: string;
};

export type ChatSnapshot = {
  id: string;
  status: ChatStatus;
  sandboxId?: string;
  claudeSessionId?: string;
  turns: ChatTurn[];
  preview: ChatPreview;
  error?: string;
};

export type ChatEvent = {
  type: "snapshot";
  snapshot: ChatSnapshot;
};

export type ChatEventEntry = {
  id: number;
  event: ChatEvent;
  createdAt: string;
};

export type ChatSession = ChatSnapshot & {
  events: ChatEventEntry[];
};
