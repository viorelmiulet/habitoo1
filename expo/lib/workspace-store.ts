// The administrator's saved choice between the platform and their own agency: kept on the phone, per account.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useSyncExternalStore } from "react";

import { readChoice, type Workspace, writeChoice } from "./workspace";

const KEY = "habitoo.workspace";

type Saved = { ready: boolean; raw: string | null };
let saved: Saved = { ready: false, raw: null };
const listeners = new Set<() => void>();
const waiting: (() => void)[] = [];

function set(next: Saved): void {
  saved = next;
  listeners.forEach((listener) => listener());
  if (next.ready) waiting.splice(0).forEach((done) => done());
}

AsyncStorage.getItem(KEY)
  .then((raw) => set({ ready: true, raw }))
  .catch(() => set({ ready: true, raw: null }));

/** Resolves once storage has answered, so the first load knows the choice. */
export function workspaceChoiceReady(): Promise<void> {
  return saved.ready ? Promise.resolve() : new Promise((done) => waiting.push(done));
}

export function workspaceChoice(userId: string | null | undefined): Workspace | null {
  return readChoice(saved.raw, userId);
}

export function setWorkspaceChoice(userId: string, workspace: Workspace): void {
  const raw = writeChoice(userId, workspace);
  set({ ready: true, raw });
  AsyncStorage.setItem(KEY, raw).catch(() => undefined);
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
const snapshot = () => saved;

export function useWorkspaceChoice(userId: string | null | undefined): { ready: boolean; choice: Workspace | null } {
  const now = useSyncExternalStore(subscribe, snapshot, snapshot);
  return { ready: now.ready, choice: readChoice(now.raw, userId) };
}
