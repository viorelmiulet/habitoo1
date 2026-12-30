// Habi – asistentul AI as a conversation: what the thread shows and which proposal waits for the agent.
import type { DecideMobileHabiActionOutput, GetMobileHabiHistoryOutput, GetMobileHabiOutput, SendMobileHabiMessageOutput } from "./api.gen";

export type HabiStart = GetMobileHabiOutput;
export type HabiTurn = SendMobileHabiMessageOutput;
export type HabiDecision = DecideMobileHabiActionOutput;
export type HabiHistory = GetMobileHabiHistoryOutput;
export type HabiApproval = NonNullable<HabiTurn["approval"]>;
export type HabiContext = { propertyId?: string; leadId?: string; contactId?: string; home?: boolean };

export type HabiMessage = { id: string; mine: boolean; content: string; warnings: string[]; note: string | null; copyable: boolean; failed: boolean };

export const HABI_MAX_TEXT = 4000;

const line = (id: string, content: string, extra: Partial<HabiMessage> = {}): HabiMessage => ({ id, mine: false, content, warnings: [], note: null, copyable: false, failed: false, ...extra });

/** The agent's own message, shown at once while Habi works. */
export function asked(messages: readonly HabiMessage[], text: string): HabiMessage[] {
  return [...messages, line(`m${messages.length}`, text, { mine: true })];
}

/** Habi's answers after a step, then what went wrong, in the order they happened. */
export function answered(messages: readonly HabiMessage[], step: Pick<HabiTurn, "entries" | "error">): HabiMessage[] {
  const next = [...messages];
  for (const entry of step.entries) next.push(line(`m${next.length}`, entry.content, { warnings: entry.warnings, note: entry.note, copyable: entry.copyable }));
  if (step.error) next.push(line(`m${next.length}`, step.error, { failed: true }));
  return next;
}

/** A step that did not touch proposals leaves the waiting one where it is. */
export function approvalAfter(current: HabiApproval | null, turn: Pick<HabiTurn, "approval" | "approvalTouched">): HabiApproval | null {
  return turn.approvalTouched ? turn.approval : current;
}

/** "Etapă: Nou → Contactat", or just the new value when there was none before. */
export function changeLine(change: HabiApproval["changes"][number]): string {
  return `${change.label}: ${change.from ? `${change.from} → ` : ""}${change.to}`;
}

/** What the screen was opened from, as the request sends it. */
export function habiContext(params: { propertyId?: string; leadId?: string; contactId?: string; home?: string }): HabiContext {
  return {
    ...(params.propertyId ? { propertyId: params.propertyId } : {}),
    ...(params.leadId ? { leadId: params.leadId } : {}),
    ...(params.contactId ? { contactId: params.contactId } : {}),
    ...(params.home === "1" ? { home: true } : {}),
  };
}

/**
 * Whether Habi's header stands restrained, so the conversation has room: while the keyboard is up. Quick view has no
 * keyboard, so there it follows the message field.
 */
export function habiHeaderCompact({ platform, keyboard, focused }: { platform: string; keyboard: boolean; focused: boolean }): boolean {
  return platform === "web" ? focused : keyboard;
}
