// IP2 — the one gate in front of the app's functions with AI. `requireAiConsent()` is awaited by the store before
// each of them; it opens the „Acord pentru AI” screen when the account has not agreed and waits for the answer.
import { router } from "expo-router";
import { useSyncExternalStore } from "react";

import { type AiConsentState, passAiConsent } from "./ai-consent";
import { isSampleData } from "./sample-data";

let known: AiConsentState | null = null;
let reader: (() => Promise<AiConsentState>) | null = null;
let waiting: ((agreed: boolean) => void)[] = [];
const listeners = new Set<() => void>();

function tell() {
  for (const listener of listeners) listener();
}

/** The store registers how the agreement is read; nothing else calls the CRM for it. */
export function setAiConsentReader(read: (() => Promise<AiConsentState>) | null): void {
  reader = read;
}

/** What the CRM last said, kept while the app is open. */
export function rememberAiConsent(state: AiConsentState | null): void {
  known = state ? { required: state.required, accepted: state.accepted, version: state.version } : null;
  tell();
}

/** Another account, or none: nothing of the previous one stays, and nobody keeps waiting. */
export function forgetAiConsent(): void {
  known = null;
  settleAiConsent(false);
  tell();
}

/** The screen answers: „Accept” passes every waiting function, anything else stops them. */
export function settleAiConsent(agreed: boolean): void {
  const asked = waiting;
  waiting = [];
  for (const resolve of asked) resolve(agreed);
}

export function useAiConsentKnown(): AiConsentState | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => known,
    () => known,
  );
}

function ask(): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    const first = waiting.length === 0;
    waiting.push(resolve);
    // One screen for every function that waits.
    if (first) router.push({ pathname: "/ai-consent", params: { ask: "1" } });
  });
}

/** Awaited before a function with AI starts. The made-up records of the store screenshots send nothing anyway. */
export async function requireAiConsent(): Promise<void> {
  if (isSampleData()) return;
  await passAiConsent({
    known: () => known,
    read: async () => {
      if (!reader) throw new Error("AI consent reader missing");
      const state = await reader();
      rememberAiConsent(state);
      return state;
    },
    ask,
  });
}
