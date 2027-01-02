// DA6 — confirmarea identității cu Google, pentru „Șterge contul” la un cont fără parolă Habitoo. Fără React Native,
// ca să ruleze sub `bun test`. Folosește aceeași cale ca intrarea cu Google (pagina Habitoo, secretul telefonului,
// codul din link sau cel scurt), dar sesiunea ridicată NU este pusă pe telefon: tokenul ei de acces este dovada
// trimisă CRM-ului odată cu cererea de ștergere. Serverul hotărăște dacă dovada este bună; nimic nu se păstrează pe telefon.
import { createGoogleHandoff, type HandoffDeps, type ReturnLink } from "./google-handoff";
import { googleProblem } from "./google-sign-in";

export type ReauthOutcome = { token: string | null; message: string | null };
export type ReauthDeps = Omit<HandoffDeps, "load" | "save" | "clear" | "enter">;

export function createGoogleReauth(deps: ReauthDeps) {
  let token: string | null = null;
  let running = false;
  const handoff = createGoogleHandoff({
    ...deps,
    // Cererea trăiește numai cât ecranul: dacă aplicația este închisă, confirmarea se ia de la capăt.
    load: async () => null,
    save: async () => undefined,
    clear: async () => undefined,
    enter: async (session) => {
      token = session.accessToken;
    },
  });

  async function settle(step: () => Promise<{ error: unknown }>): Promise<ReauthOutcome> {
    if (running) return { token: null, message: null };
    running = true;
    token = null;
    try {
      const { error } = await step();
      const proof = token;
      token = null;
      if (error || !proof) return { token: null, message: googleProblem(error ?? new Error("no session")) };
      return { token: proof, message: null };
    } finally {
      running = false;
    }
  }

  return {
    /** Deschide pagina Habitoo și așteaptă întoarcerea de la Google. */
    confirm: () => settle(() => handoff.open()),
    /** Codul scurt arătat de pagină, scris de om când aplicația nu s-a deschis singură. */
    typed: (code: string) => settle(() => handoff.finish({ code, ref: null })),
    /** Linkul „Înapoi în aplicație” sosit cât fereastra confirmării era deschisă. `false` = nu era al ei. */
    arrive(link: ReturnLink): boolean {
      if (!running) return false;
      handoff.deliver(link);
      return true;
    },
    hasPending: handoff.hasPending,
    subscribe: handoff.subscribe,
  };
}
