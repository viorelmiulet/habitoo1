/**
 * RZ2A: partea de server a contractului de rezervare — cursul BNR, contul bancar al agenției contractului,
 * crearea, reîmprospătarea ciornei la deschidere și la PDF și ultima recalculare de la „Trimite la semnat”.
 * IBAN-ul se citește numai aici, pentru agenția contractului, și nu se scrie în jurnal.
 */
import { contractAdmin, contractOrgContext, type ContractCtx } from "@/lib/contracts/access";
import type { ContractWriteDeps } from "@/lib/contracts/create.server";
import {
  BNR_RATE_UNAVAILABLE, RESERVATION_KIND, RESERVATION_KIND_LABEL, RESERVATION_SIGNATURE_TITLES, expandReservationTemplate, pickBnrRate, readReservation,
  refreshReservation, reservationDateRefusal, reservationSendRefusal, reservationVars, roIsoDay, ronFor,
  type BnrRate, type CreateReservationInput, type ReservationBank, type ReservationPrinted, type ReservationSnapshot,
} from "@/lib/contracts/reservation";

export type ReservationDeps = {
  /** Ziua de azi pe ora României, „2027-01-16”. */
  today: () => string;
  /** Ultimul curs BNR cel mult din ziua dată, împrospătat din BNR dacă stocul este mai vechi; `null` = nu există. */
  rate: (today: string) => Promise<BnrRate | null>;
  /** Contul bancar al agenției date; `null` = nesetat. */
  bank: (orgId: string) => Promise<ReservationBank | null>;
};

const realDeps: ReservationDeps = {
  today: () => roIsoDay(),
  rate: async (today) => {
    const db = await contractAdmin();
    const read = async () => {
      const { data } = await db.from("exchange_rates").select("day,eur_ron,source").eq("source", "BNR").lte("day", today).order("day", { ascending: false }).limit(5);
      return pickBnrRate((data ?? []) as { day: string; eur_ron: number; source: string }[], today);
    };
    let found = await read();
    // Ca pe Acasă: dacă nu avem cursul de azi, întrebăm BNR (publică în zilele lucrătoare).
    if (!found || found.day < today) {
      try {
        const { fetchRatesIntoCache } = await import("@/lib/commissions-rates.server");
        await fetchRatesIntoCache(db.from("exchange_rates") as never, today);
        found = await read();
      } catch (error) { console.warn("[reservation rate]", error instanceof Error ? error.message : "failed"); }
    }
    return found;
  },
  bank: async (orgId) => {
    const db = await contractAdmin();
    const { data, error } = await db.from("organization_bank_accounts").select("iban,bank_name").eq("organization_id", orgId).maybeSingle();
    if (error) throw new Error("Contul bancar al agenției nu a putut fi citit.");
    return data ? { iban: data.iban, bankName: data.bank_name } : null;
  },
};
const runtime = { deps: realDeps };
/** Testele înlocuiesc cursul și contul bancar; întoarce funcția care pune la loc valorile reale. */
export function useReservationDeps(deps: Partial<ReservationDeps>) {
  runtime.deps = { ...realDeps, ...deps };
  return () => { runtime.deps = realDeps; };
}

export async function createReservationCore(ctx: ContractCtx, input: CreateReservationInput, deps?: ContractWriteDeps) {
  const { orgId } = await contractOrgContext(ctx);
  const today = runtime.deps.today();
  const choices = input.reservation;
  const dateRefusal = reservationDateRefusal({ deedDate: choices.deedDate, contractDay: today, today });
  if (dateRefusal) throw new Error(dateRefusal);
  const rate = await runtime.deps.rate(today);
  if (!rate) throw new Error(BNR_RATE_UNAVAILABLE);
  const bank = choices.reservationMethod === "transfer" ? await runtime.deps.bank(orgId) : null;
  const printed: ReservationPrinted = {
    ron: ronFor(choices.reservationEur, rate.rate), rate: rate.rate, rateDay: rate.day,
    iban: bank?.iban?.trim() || null, bankName: bank?.bankName?.trim() || null,
  };
  const { createContractCore, realContractWriteDeps } = await import("@/lib/contracts/create.server");
  const write = deps ?? realContractWriteDeps;
  // Titlurile din blocul de semnături se traduc o dată, la creare; fără a doua limbă nu se cere nimic.
  let signatureTitles: ReservationSnapshot["signatureTitles"] = null;
  if (input.secondLanguage) {
    const { translated } = await import("@/lib/contracts/translation-lazy");
    const { translateLines } = await import("@/lib/contracts/translation");
    const [agent = "", client = ""] = await translated(() => translateLines(
      [RESERVATION_SIGNATURE_TITLES.agent, RESERVATION_SIGNATURE_TITLES.client], input.secondLanguage!, write.translation(ctx.userId)));
    signatureTitles = { agent, client };
  }
  const has = (value: string | null | undefined) => typeof value === "string" && value.trim() !== "";
  return createContractCore(ctx, {
    templateId: input.templateId, kind: RESERVATION_KIND, parties: input.parties, price: choices.priceEur, currency: "EUR",
    title: `${RESERVATION_KIND_LABEL} — ${choices.address}, ap. ${choices.apartment}`.slice(0, 200),
    ...(input.propertyId ? { propertyId: input.propertyId } : {}), ...(input.contactId ? { contactId: input.contactId } : {}),
    ...(input.leadId ? { leadId: input.leadId } : {}), ...(input.secondLanguage ? { secondLanguage: input.secondLanguage } : {}),
    ...(input.requestId ? { requestId: input.requestId } : {}),
  }, write, ({ org, parties }) => {
    const buyers = parties.filter((party) => party.role === "client");
    const people = {
      agencyEmail: has(org?.email), agencyPhone: has(org?.phone), buyerEmail: has(buyers[0]?.email), buyerPhone: has(buyers[0]?.phone),
      buyer2: buyers[1] ? { email: has(buyers[1].email), phone: has(buyers[1].phone) } : null,
    };
    const snapshot: ReservationSnapshot = { input: choices, printed, contractDay: today, ...(signatureTitles ? { signatureTitles } : {}) };
    return {
      body: (template) => expandReservationTemplate(template, choices, people, has(printed.bankName)),
      vars: reservationVars(choices, printed, { representativeTitle: org?.legal_representative_title }),
      data: { reservation: snapshot },
    };
  });
}

type DraftRow = { id: string; organization_id: string; kind: string; status: string; body: string; data: unknown };
type AdminDb = Awaited<ReturnType<typeof contractAdmin>>;

async function save(db: AdminDb, contract: DraftRow, next: { body: string; data: Record<string, unknown> }) {
  // Numai cât este încă ciornă: după trimitere nu se mai schimbă nimic.
  const { data: moved, error } = await db.from("contracts").update({ body: next.body, data: next.data as never })
    .eq("id", contract.id).eq("status", "draft").select("id");
  if (error) throw new Error(error.message);
  return (moved ?? []).length > 0;
}

/**
 * La deschidere și la PDF: leii, cursul, data lui și contul bancar din ciornă se aduc la zi. O citire nereușită
 * lasă textul cum este. Întoarce textul și datele de după, plus avertismentele pentru fragmentele schimbate de mână.
 */
export async function refreshReservationDraft<T extends DraftRow>(db: AdminDb, contract: T): Promise<{ contract: T; warnings: string[] }> {
  if (contract.kind !== RESERVATION_KIND || contract.status !== "draft" || !readReservation(contract.data)) return { contract, warnings: [] };
  const today = runtime.deps.today();
  const [rate, bank] = await Promise.all([
    runtime.deps.rate(today).catch(() => undefined),
    runtime.deps.bank(contract.organization_id).catch(() => undefined),
  ]);
  const result = refreshReservation(contract, { rate: rate ?? undefined, bank });
  if (!result.changed) return { contract, warnings: result.warnings };
  const saved = await save(db, contract, result);
  return { contract: saved ? { ...contract, body: result.body, data: result.data } : contract, warnings: result.warnings };
}

/**
 * „Trimite la semnat”: data actului, cursul și IBAN-ul se verifică pe server, apoi valorile se recalculează o
 * ultimă dată. După schimbarea stării, nimic nu le mai atinge.
 */
export async function prepareReservationForSending(db: AdminDb, contract: DraftRow): Promise<void> {
  if (contract.kind !== RESERVATION_KIND || contract.status !== "draft") return;
  const snapshot = readReservation(contract.data);
  if (!snapshot) return;
  const today = runtime.deps.today();
  const [rate, bank] = await Promise.all([runtime.deps.rate(today), runtime.deps.bank(contract.organization_id)]);
  const refusal = reservationSendRefusal({ snapshot, today, rate, bank });
  if (refusal) throw new Error(refusal);
  const result = refreshReservation(contract, { rate, bank });
  const data = { ...result.data, reservation: { ...(result.data["reservation"] as Record<string, unknown>), lockedAt: new Date().toISOString() } };
  await save(db, contract, { body: result.body, data });
}
