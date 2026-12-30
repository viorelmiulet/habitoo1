// The signed-in account's Habi, kept on the phone so the chosen one is there at the first frame, and removed when the
// account leaves. The rules are in lib/habi-look.ts; the CRM remains the source (getMobileProfile, saveMobileHabiLook).
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useState, useSyncExternalStore } from "react";

import { habiAfterSave, type HabiSave, HABI_MOTION, keepServerHabi, type MyHabi, readHabi, type ServerHabi, writeHabi } from "./habi-look";

const KEY = "habitoo.habi";

type Saved = { ready: boolean; raw: string | null };
let saved: Saved = { ready: false, raw: null };
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

function set(raw: string | null): void {
  if (saved.ready && saved.raw === raw) return;
  saved = { ready: true, raw };
  notify();
}

function keep(raw: string | null): void {
  set(raw);
  (raw === null ? AsyncStorage.removeItem(KEY) : AsyncStorage.setItem(KEY, raw)).catch(() => undefined);
}

AsyncStorage.getItem(KEY)
  // A sign-out or a save that ran before storage answered wins.
  .then((raw) => (saved.ready ? undefined : set(raw)))
  .catch(() => (saved.ready ? undefined : set(null)));

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
const snapshot = () => saved;

/** True once storage has answered: the root layout holds its first frame until then, so the gold one never flashes first. */
export function useHabiReady(): boolean {
  return useSyncExternalStore(subscribe, snapshot, snapshot).ready;
}

/** The choice of this account as the phone knows it. */
export function useMyHabi(userId: string | null | undefined): MyHabi {
  return readHabi(useSyncExternalStore(subscribe, snapshot, snapshot).raw, userId);
}

export function myHabi(userId: string | null | undefined): MyHabi {
  return readHabi(saved.raw, userId);
}

/** After the CRM answered with the profile. */
export function rememberServerHabi(userId: string, server: ServerHabi): void {
  const next = keepServerHabi(saved.raw, userId, server);
  if (next !== saved.raw) keep(next);
}

/** Shown at once, before the CRM answers; `here` marks an answer that did not reach it. */
export function rememberHabiSave(userId: string, save: HabiSave, here = false): void {
  const next = habiAfterSave(save, readHabi(saved.raw, userId));
  keep(writeHabi(userId, next.look, next.asked, here, next.named ? next.name : undefined));
}

/** Puts back what was shown before a save that failed. */
export function restoreHabi(raw: string | null): void {
  keep(raw);
}

export function habiRaw(): string | null {
  return saved.raw;
}

/** On leaving the account: nothing of the choice stays on the phone. */
export function forgetHabi(): void {
  keep(null);
}

// ── How the app was opened ──────────────────────────────────────────────────────────────────────────────────────

let launch = { fromNotification: false, checked: false };
const launchSnapshot = () => launch;

/** A notification was tapped: „Alege-ți asistentul” waits for the next opening of the app. */
export function markOpenedFromNotification(): void {
  if (launch.fromNotification) return;
  launch = { ...launch, fromNotification: true };
  notify();
}

/** The notifications module has handed over any tap from before the app started. */
export function markLaunchChecked(): void {
  if (launch.checked) return;
  launch = { ...launch, checked: true };
  notify();
}

export function useLaunch(): { fromNotification: boolean; checked: boolean } {
  return useSyncExternalStore(subscribe, launchSnapshot, launchSnapshot);
}

// ── Glad for a moment ───────────────────────────────────────────────────────────────────────────────────────────

let joyUntil = 0;

/** After a save or a finished action: every Habi on screen is glad once. */
export function celebrateHabi(): void {
  joyUntil = Date.now() + HABI_MOTION.joyMs;
  notify();
}

export function useHabiJoy(): boolean {
  const [, tick] = useState(0);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const arm = () => {
      if (timer) clearTimeout(timer);
      const left = joyUntil - Date.now();
      tick((n) => n + 1);
      if (left > 0) timer = setTimeout(arm, left + 20);
    };
    listeners.add(arm);
    arm();
    return () => {
      listeners.delete(arm);
      if (timer) clearTimeout(timer);
    };
  }, []);
  return joyUntil > Date.now();
}
