/**
 * Scrieri a căror eroare nu poate opri răspunsul către utilizator, dar nici nu are voie să dispară:
 * rezultatul este verificat, eroarea ajunge în jurnalul serverului și, când se știe agenția, în jurnalul de audit.
 * Actualizările (care pot fi repetate fără efect dublu) se reîncearcă o dată.
 */
import { AI_AUDIT_ACTIONS, logAiAudit } from "../security/audit";

export type AiWriteScope = {
  organizationId?: string | null | undefined;
  userId?: string | null | undefined;
  conversationId?: string | null | undefined;
  /** Numai pentru scrieri repetabile (update, upsert), niciodată pentru inserări. */
  retry?: boolean;
};

type WriteResult = { error?: { message?: string } | null } | null | undefined;

function failureOf(result: unknown): string | null {
  if (!result || typeof result !== "object") return null;
  const error = (result as NonNullable<WriteResult>).error;
  if (!error) return null;
  return typeof error.message === "string" && error.message !== "" ? error.message : "eroare necunoscută";
}

async function attempt(run: () => PromiseLike<unknown>): Promise<string | null> {
  try {
    return failureOf(await run());
  } catch (error) {
    return error instanceof Error ? error.message : "eroare necunoscută";
  }
}

/** Înregistrează o scriere eșuată. Nu aruncă niciodată. */
export async function reportAiWriteFailure(what: string, message: string, scope: AiWriteScope = {}): Promise<void> {
  console.error(`[ai] save failed: ${what}`, message);
  try {
    await logAiAudit({
      organizationId: scope.organizationId,
      actorId: scope.userId,
      action: AI_AUDIT_ACTIONS.storageFailed,
      conversationId: scope.conversationId ?? null,
      details: { what, error: message },
    });
  } catch (error) {
    console.error("[ai] save failure could not be recorded", error);
  }
}

/** Rulează o scriere și spune dacă a reușit; eșecul este înregistrat, nu ignorat. */
export async function savedOrReported(what: string, run: () => PromiseLike<unknown>, scope: AiWriteScope = {}): Promise<boolean> {
  let failure = await attempt(run);
  if (failure !== null && scope.retry) failure = await attempt(run);
  if (failure === null) return true;
  await reportAiWriteFailure(what, failure, scope);
  return false;
}
