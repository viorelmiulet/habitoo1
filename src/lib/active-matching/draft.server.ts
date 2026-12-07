/** Ciorna mesajului către client: AI (model rapid, 1 credit) sau șablon simplu ne-AI. */
import type { AIProvider } from "@/lib/ai/providers/types";
import { validatedLeadDraft, type DraftProperty } from "@/lib/ai/lead-assist/schema";
import { formatClientPrice, formatClientSurface, propertyName } from "@/lib/property-naming";
import { templateMatchMessage } from "./plan";

export type DraftDeps = {
  provider: Pick<AIProvider, "generate"> | null;
  isFeatureEnabled: (org: string) => Promise<boolean>;
  creditsBlocked: (org: string) => Promise<string | null>;
  withCredits: <T>(actor: { organizationId: string; userId: string }, run: () => Promise<T>, isSuccess: (r: T) => boolean) => Promise<T>;
};
export type DraftContext = { organizationId: string; userId: string; clientFirstName: string | null; property: DraftProperty; link: string | null };
export type DraftResult = { text: string; isAi: boolean; notice: string | null };

export const MATCH_DRAFT_SYSTEM = `Scrii, în română, mesajul unei agenții imobiliare către un client pentru care a apărut o ofertă potrivită cu ce caută. Răspunde doar cu textul mesajului.
Reguli:
- Foarte scurt: 1–3 fraze legate între ele, ca scrise de un om, fără enumerări de câmpuri și fără emoji. Vorbește agenția, la plural („avem”, „vă putem ajuta”, „vă stăm la dispoziție”). Fără semnătură, fără nume de agent și fără numele vreunei platforme.
- Începe cu „Bună ziua,” urmat de prenumele din "client", dacă există.
- Dacă "link_public" este true, scrie marcajul {LINK} exact o dată, imediat după ce menționezi oferta. Nu scrie niciun URL; linkul real este pus de cod. Dacă este false, nu folosi marcajul, numește oferta ca în "denumire" și nu promite poze sau detalii online.
- Numește proprietatea ca în "denumire". Nu scrie niciodată „o cameră”, „1 cameră” sau „1 camere”. Prețul și suprafața se scriu exact ca în date.
- Folosește doar faptele primite. Nu inventa cifre, adrese, străzi, date, ore sau disponibilitate.
- Încheie cu o întrebare.
Exemple de ton (orientative): „Bună ziua, Ana, avem o ofertă care se potrivește cu ce căutați: {LINK}. Vă interesează să o vedeți?”; „Bună ziua, a apărut o ofertă care credem că vi se potrivește: {LINK}. Doriți mai multe detalii sau să stabilim o vizionare?”`;

export function buildMatchDraftRequest(ctx: DraftContext) {
  const p = ctx.property;
  const surface = p.usable_surface ?? p.surface;
  const facts = {
    client: ctx.clientFirstName, denumire: propertyName(p, "definite"), link_public: Boolean(ctx.link), titlu: p.title,
    tranzactie: p.transaction_kind === "rent" ? "închiriere" : "vânzare",
    pret: p.price !== null ? formatClientPrice(p.price, p.currency) : null,
    camere: p.rooms !== null && p.rooms >= 2 && p.property_type !== "land" ? p.rooms : null,
    suprafata: typeof surface === "number" ? formatClientSurface(surface) : null,
    etaj: p.floor, zona: p.district ?? null, oras: p.city, balcon: p.balcony, descriere: p.description?.slice(0, 800) ?? null,
  };
  return { system: MATCH_DRAFT_SYSTEM, messages: [{ role: "user" as const, content: JSON.stringify(facts) }], tools: [], maxOutputTokens: 600 };
}

export async function buildAlertDraft(deps: DraftDeps, ctx: DraftContext): Promise<DraftResult> {
  const template = templateMatchMessage({ clientFirstName: ctx.clientFirstName, property: ctx.property, link: ctx.link });
  const fallback = (notice: string | null): DraftResult => ({ text: template, isAi: false, notice });
  if (!deps.provider || !(await deps.isFeatureEnabled(ctx.organizationId))) return fallback(null);
  const blocked = await deps.creditsBlocked(ctx.organizationId);
  if (blocked) return fallback(blocked);
  try {
    const text = await deps.withCredits(
      { organizationId: ctx.organizationId, userId: ctx.userId },
      async () => {
        const r = await deps.provider!.generate(buildMatchDraftRequest(ctx));
        // Aceleași verificări ca la răspunsul pentru lead-uri: linkul vine din cod, restul din fapte.
        return validatedLeadDraft(r.text, { ...ctx.property, public_link: ctx.link }, ctx.clientFirstName ?? "");
      },
      (t) => !!t,
    );
    return text ? { text, isAi: true, notice: null } : fallback("Ciorna AI nu a putut fi verificată; am pus un mesaj simplu.");
  } catch (e) {
    const { AiCreditsExhaustedError } = await import("@/lib/ai/credits/credits");
    return fallback(e instanceof AiCreditsExhaustedError ? e.message : "Ciorna AI nu a putut fi generată; am pus un mesaj simplu.");
  }
}
