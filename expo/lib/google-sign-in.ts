// Intrarea cu Google pe telefon: regulile, fără React Native, ca să ruleze sub `bun test`.
// Fereastra de autentificare o deschide `lovable.auth.signInWithOAuth("google")` (integrations/lovable, generat);
// aici stau comutatorul pentru iPhone, mesajele și ordinea pașilor.
import { problemKind, serverSentence } from "./problems";

/** Singurul comutator: pe iPhone butonul rămâne ascuns până există și intrarea cu Apple. */
export const GOOGLE_ON_IPHONE = false;

export function googleButtonShown(os: string, onIphone: boolean = GOOGLE_ON_IPHONE): boolean {
  return os !== "ios" || onIphone;
}

export const GOOGLE_LABEL = "Continuă cu Google";
export const GOOGLE_BUSY_LABEL = "Se deschide Google…";
export const GOOGLE_NO_AGENCY =
  "Acest cont Google nu are o agenție în Habitoo. Creează agenția pe www.habitoo.ro sau cere o invitație administratorului.";
export const GOOGLE_OTHER_ACCOUNT = "Poți alege alt cont Google apăsând din nou butonul.";
export const GOOGLE_CANCELLED = "Ai închis fereastra Google. Apasă din nou ca să continui.";
export const GOOGLE_OFFLINE = "Fără internet. Verifică conexiunea și încearcă din nou.";
export const GOOGLE_CODE_LABEL = "Cod de pe pagina Habitoo";
export const GOOGLE_CODE_HINT = "Aplicația nu s-a deschis singură? Scrie codul de 8 caractere arătat de pagină.";
export const GOOGLE_CODE_BUTTON = "Intră cu codul";
export const GOOGLE_CODE_BUSY = "Se verifică codul…";
export const GOOGLE_FAILED = "Autentificarea cu Google nu a reușit. Încearcă din nou.";

function errorName(error: unknown): string | null {
  const name = error && typeof error === "object" ? (error as { name?: unknown }).name : null;
  return typeof name === "string" ? name : null;
}

function isOffline(error: unknown): boolean {
  return problemKind(error) === "offline" || errorName(error) === "AuthRetryableFetchError";
}

/** Ce spune ecranul când fereastra Google s-a închis fără sesiune. Niciodată textul erorii. */
export function googleProblem(error: unknown): string {
  if (errorName(error) === "GoogleHandoffError") {
    const handoff = error as { code?: unknown; sentence?: unknown };
    if (handoff.code === "cancelled") return GOOGLE_CANCELLED;
    return typeof handoff.sentence === "string" && handoff.sentence ? handoff.sentence : GOOGLE_FAILED;
  }
  if (errorName(error) === "NativeSignInError" && (error as { code?: unknown }).code === "cancelled") return GOOGLE_CANCELLED;
  if (isOffline(error)) return GOOGLE_OFFLINE;
  return GOOGLE_FAILED;
}

export type GoogleDeps = {
  /** O cerere publică, fără date: arată dacă există internet înainte de a deschide fereastra. */
  reach(): Promise<unknown>;
  /** Deschide fereastra Google; la reușită sesiunea telefonului este deja pusă. */
  open(): Promise<{ error: unknown; redirected?: boolean }>;
  /** Întreabă CRM-ul dacă acest cont are o agenție activă. */
  check(): Promise<{ allowed: boolean; message: string | null }>;
  /** Închide numai sesiunea de pe acest telefon. */
  leave(): Promise<void>;
  /** Cât timp e `true`, aplicația rămâne pe ecranul de intrare chiar dacă există o sesiune. */
  hold(on: boolean): void;
  /** Ridică sesiunea cu un cod: cel din linkul „Înapoi în aplicație” sau cel scurt, scris de agent. */
  finish?(link: GoogleReturn): Promise<{ error: unknown }>;
  /** Dă linkul sosit ferestrei încă deschise a încercării în curs. */
  deliver?(link: GoogleReturn): void;
  /** Linkul dat ferestrei a rămas nefolosit (a sosit după ce fereastra s-a socotit închisă)? Îl ia înapoi. */
  reclaim?(link: GoogleReturn): boolean;
};

export type GoogleReturn = { code: string; ref: string | null };

/** `message` e `null` când agentul a intrat sau când pagina pleacă spre Google (numai în Quick view). */
export type GoogleOutcome = { entered: boolean; message: string | null; otherAccount?: boolean };

export type GoogleSignIn = {
  run(): Promise<GoogleOutcome>;
  /** Linkul „Înapoi în aplicație” a deschis aplicația. */
  arrive(link: GoogleReturn): Promise<GoogleOutcome>;
  /** Agentul a scris codul scurt arătat de pagină. */
  typed(code: string): Promise<GoogleOutcome>;
};

export function createGoogleSignIn(deps: GoogleDeps): GoogleSignIn {
  let flight: Promise<GoogleOutcome> | null = null;

  const attempt = async (step: () => Promise<{ error: unknown; redirected?: boolean }>, reachFirst: boolean): Promise<GoogleOutcome> => {
    if (reachFirst) {
      try {
        await deps.reach();
      } catch (error) {
        // Fără internet nu se deschide nicio fereastră. Orice alt răspuns înseamnă că rețeaua merge.
        if (isOffline(error)) return { entered: false, message: GOOGLE_OFFLINE };
      }
    }
    deps.hold(true);
    try {
      let result: { error: unknown; redirected?: boolean };
      try {
        result = await step();
      } catch (error) {
        result = { error };
      }
      if (result.redirected) return { entered: false, message: null };
      if (result.error) return { entered: false, message: googleProblem(result.error) };
      let verdict: { allowed: boolean; message: string | null };
      try {
        verdict = await deps.check();
      } catch (error) {
        // Fără răspunsul CRM-ului nu intră nimeni: sesiunea abia primită se închide.
        await deps.leave().catch(() => undefined);
        return { entered: false, message: serverSentence(error) ?? (isOffline(error) ? GOOGLE_OFFLINE : GOOGLE_FAILED) };
      }
      if (verdict.allowed) return { entered: true, message: null };
      await deps.leave().catch(() => undefined);
      return { entered: false, message: verdict.message ?? GOOGLE_NO_AGENCY, otherAccount: true };
    } finally {
      deps.hold(false);
    }
  };

  const fly = (step: () => Promise<{ error: unknown; redirected?: boolean }>, reachFirst: boolean) => {
    flight ??= attempt(step, reachFirst).finally(() => {
      flight = null;
    });
    return flight;
  };
  const finish = (link: GoogleReturn) => (deps.finish ? deps.finish(link) : Promise.resolve({ error: new Error("unavailable") }));

  return {
    // Două apăsări la rând primesc aceeași încercare: o singură fereastră.
    run() {
      return fly(() => deps.open(), true);
    },
    arrive(link) {
      if (flight) {
        // Fereastra acestei încercări termină ea cu linkul primit: codul se ridică o singură dată.
        deps.deliver?.(link);
        return flight.then((outcome) => (!outcome.entered && deps.reclaim?.(link) ? fly(() => finish(link), false) : outcome));
      }
      return fly(() => finish(link), false);
    },
    typed(code) {
      return fly(() => finish({ code, ref: null }), false);
    },
  };
}
