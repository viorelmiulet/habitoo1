/**
 * Punctul de intrare al interfeței în AI Gateway.
 * Reexportă doar server functions, ca UI-ul să nu importe niciodată module
 * de server (provider, chei, gateway).
 */
export {
  getAiStatus,
  sendAiMessage,
  listAiConversations,
  getAiConversation,
  deleteAiConversation,
  startAiWorkflow,
  resumeAiWorkflow,
  listAiWorkflows,
  type AiStatus,
  type AiConversationSummary,
  type AiConversationMessage,
  type AiWorkflowRun,
  type AiWorkflowResult,
} from "./ai.functions";

export type AIResponseLike = {
  status: "ok" | "not_configured" | "rate_limited" | "failed";
  answer: string;
  warnings: string[];
  conversationId: string | null;
  /** Ce a folosit Habi pentru răspuns; ghidurile de aici primesc butonul „Arată-mi”. */
  sources?: { type: string; id: string; label: string }[];
  message?: string;
  /** Acțiunea propusă în acest răspuns, care așteaptă aprobarea. */
  run?: import("./agents/crm/runtime.server").CrmRunView;
  /** Răspuns oprit de utilizator: `answer` este ce s-a scris până atunci. */
  stopped?: boolean;
};
