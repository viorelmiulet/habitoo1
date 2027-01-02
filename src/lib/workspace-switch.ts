/**
 * DU1 — comutarea între „Agenția mea” și „Administrare platformă”, pe web. Baza de date ține spațiul pe sesiune;
 * aici se cere schimbarea, se golesc datele ținute în memorie și se deschide pagina de start a spațiului.
 */
import type { QueryClient } from "@tanstack/react-query";

import { readWorkspaceState, SWITCH_FAILED, WORKSPACE_HOME, type Workspace } from "@/lib/workspace";

/** Cheia sub care stă contul conectat (`currentUserQueryKey`): singura citire care se reface, nu se aruncă. */
const CURRENT_USER = "current-user";

export type SwitchDeps = {
  queryClient: Pick<QueryClient, "cancelQueries" | "removeQueries" | "resetQueries">;
  /** Cere bazei de date spațiul; răspunsul ei spune unde a ajuns sesiunea. */
  setSpace: (target: Workspace) => PromiseLike<{ data: unknown; error: unknown }>;
  /** Curăță ce ține de un singur spațiu în afara memoriei de date (vederea „Lead-urile agenției”). */
  forget: () => void;
  /** Deschide pagina de start a spațiului; lipsește când comutarea se face de pe o pagină care trebuie doar reafișată. */
  open?: (to: (typeof WORKSPACE_HOME)[Workspace]) => unknown;
};

/**
 * Trece sesiunea în alt spațiu. Datele vechi dispar numai după ce baza de date a confirmat schimbarea; dacă ea nu a
 * făcut-o (eroare sau cont fără drept), nimic nu se golește și utilizatorul află.
 */
export async function switchWorkspace(target: Workspace, deps: SwitchDeps): Promise<void> {
  const { data, error } = await deps.setSpace(target);
  const state = readWorkspaceState(data);
  if (error || !state.dual || state.workspace !== target) throw new Error(SWITCH_FAILED);
  await deps.queryClient.cancelQueries();
  // Nimic citit într-un spațiu nu rămâne în memorie pentru celălalt.
  deps.queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== CURRENT_USER });
  deps.forget();
  // Contul se citește din nou, cu rolurile spațiului nou, înainte să se deschidă ceva.
  await deps.queryClient.resetQueries({ queryKey: [CURRENT_USER] });
  if (deps.open) await deps.open(WORKSPACE_HOME[target]);
  // Comutare pe loc: ce a rămas afișat se citește din nou, în spațiul nou.
  else await deps.queryClient.resetQueries();
}
