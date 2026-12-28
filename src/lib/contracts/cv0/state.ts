/** CV0 — starea comună a suitei: baza de date, utilizatorul curent și tot ce a „plecat” spre exterior (simulat). */
import type { Cv0Db } from "./db";

export type AiMode = "sensible" | "literal" | "down" | "garbage";
const fresh = () => ({
  db: null as Cv0Db | null,
  /** Contextul pe care îl primește o funcție de server: clientul utilizatorului și identificatorul lui. */
  context: null as { supabase: unknown; userId: string } | null,
  /** Emailurile cu linkul de semnare (simulate). */
  signEmails: [] as { to: string; subject: string; text: string }[],
  /** Emailurile cu documentul final (simulate). */
  finalEmails: [] as { template: string; to: string; data: Record<string, unknown>; key: string | undefined }[],
  finalEmailAnswer: (() => ({ sent: true })) as (to: string) => { sent: boolean },
  ai: {
    mode: "sensible" as AiMode, calls: [] as { language: string; user: string; system: string }[],
    /** CR1: strică răspunsul traducătorului (paragraf → traducere); primește numărul cererii și instrucțiunea ei. */
    spoil: null as null | ((answer: Record<string, string>, call: number, system: string) => Record<string, string>),
  },
  usage: [] as Record<string, unknown>[],
  /** Răspunsul simulat al registrului ANAF, după CUI. */
  anaf: { calls: [] as number[], answer: ((_cui: number) => ({ found: [], notFound: [] })) as (cui: number) => unknown },
  /** Apelurile spre exterior refuzate de suită; trebuie să rămână goală. */
  blocked: [] as string[],
});
type Cv0State = ReturnType<typeof fresh>;
const scope = globalThis as unknown as { __cv0?: Cv0State };
/** O singură stare pe proces, citită și de simulările din `mocks.ts` (care nu pot importa module în mod asincron). */
export const cv0: Cv0State = (scope.__cv0 ??= fresh());
export const db = () => {
  if (!cv0.db) throw new Error("cv0: baza de date nu este deschisă");
  return cv0.db;
};
