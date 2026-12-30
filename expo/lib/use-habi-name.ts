// The one place a screen gets the assistant's name from: the signed-in account's choice as the phone knows it
// (lib/habi-look-store.ts), „Habi” when none. It changes on every screen the moment a new name is saved, and without
// internet it is the last one the phone heard of, read by the session's account while the CRM does not answer.
import { useCallback } from "react";

import { useMyHabi } from "./habi-look-store";
import { habiNamed } from "./habi-texts";
import { useAccountId } from "./store";

export function useHabiName(): string {
  return useMyHabi(useAccountId()).name;
}

/** Puts the chosen name in one of the app's own texts (lib/habi-texts.ts). */
export function useHabiNamed(): (text: string) => string {
  const name = useHabiName();
  return useCallback((text: string) => habiNamed(text, name), [name]);
}
