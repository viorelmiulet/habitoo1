/**
 * RZ2A: partea de server a contractului de rezervare — cursul BNR, contul bancar al agenției contractului,
 * crearea, reîmprospătarea ciornei la deschidere și la PDF și ultima recalculare de la „Trimite la semnat”.
 * IBAN-ul se citește numai aici, pentru agenția contractului, și nu se scrie în jurnal.
 */
import { contractAdmin, contractOrgContext, type ContractCtx } from "@/lib/contracts/access";
import type { ContractWriteDeps } from "@/lib/contracts/create.server";
import { RESERVATION_ACCESS_DENIED, RESERVATION_ACCESS_UNKNOWN } from "@/lib/contracts/reservation-access";
import {
  BNR_RATE_UNAVAILABLE, RESERVATION_KIND, RESERVATION_KIND_LABEL, RESERVATION_SIGNATURE_TITLES, expandReservationTemplate, pickBnrRate, readReservation,
  accountOf, omitsBankAccount, refreshReservation, reservationDateRefusal, reservationPaymentAltLine, reservationPeople, reservationPrintedBank, reservationSendRefusal,
  reservationVars, roIsoDay, ronFor,
  type BnrRate, type CreateReservationInput, type ReservationBank, type ReservationPaymentAlt, type ReservationPrinted, type ReservationSnapshot,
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

/**
 * RZ5: singurul loc în care serverul întreabă dacă cel care cere poate CREA contractul de rezervare. Răspunsul
 * vine din `reservation_can_create`, cu drepturile lui: administratorii mereu, agentul după alegerea agenției.
 */
export async function reservationCanCreate(ctx: ContractCtx): Promise<boolean> {
  const { data, error } = await ctx.supabase.rpc("reservation_can_create");
  if (error) throw new Error(RESERVATION_ACCESS_UNKNOWN);
  return data === true;
}
/** Formularul, previzualizarea și crearea, pe site și pe telefon: fără acces, nimic nu se citește și nu se scrie. */
export async function assertReservationAccess(ctx: ContractCtx): Promise<void> {
  if (!(await reservationCanCreate(ctx))) throw new Error(RESERVATION_ACCESS_DENIED);
}
/** Testele înlocuiesc cursul și contul bancar; întoarce funcția care pune la loc valorile reale. */
export function useReservationDeps(deps: Partial<ReservationDeps>) {
  runtime.deps = { ...realDeps, ...deps };
  return () => { runtime.deps = realDeps; };
}

export async function createReservationCore(ctx: ContractCtx, input: CreateReservationInput, deps?: ContractWriteDeps) {
  const { orgId } = await contractOrgContext(ctx);
  await assertReservationAccess(ctx);
  const today = runtime.deps.today();
  const choices = input.reservation;
  const dateRefusal = reservationDateRefusal({ deedDate: choices.deedDate, contractDay: today, today });
  if (dateRefusal) throw new Error(dateRefusal);
  const rate = await runtime.deps.rate(today);
  if (!rate) throw new Error(BNR_RATE_UNAVAILABLE);
  // RZ7: contul este opțional. Cu bifa „Nu trece contul bancar în contract” nici nu se citește.
  const bank = choices.reservationMethod === "transfer" && !omitsBankAccount(choices) ? await runtime.deps.bank(orgId) : null;
  const printed: ReservationPrinted = {
    ron: ronFor(choices.reservationEur, rate.rate), rate: rate.rate, rateDay: rate.day, ...reservationPrintedBank(choices, bank),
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
  return createContractCore(ctx, {
    templateId: input.templateId, kind: RESERVATION_KIND, parties: input.parties, price: choices.priceEur, currency: "EUR",
    title: `${RESERVATION_KIND_LABEL} — ${choices.address}, ap. ${choices.apartment}`.slice(0, 200),
    ...(input.propertyId ? { propertyId: input.propertyId } : {}), ...(input.contactId ? { contactId: input.contactId } : {}),
    ...(input.leadId ? { leadId: input.leadId } : {}), ...(input.secondLanguage ? { secondLanguage: input.secondLanguage } : {}),
    ...(input.requestId ? { requestId: input.requestId } : {}),
  }, write, ({ org, parties }) => {
    const people = reservationPeople(org, parties);
    const snapshot: ReservationSnapshot = { input: choices, printed, contractDay: today, ...(signatureTitles ? { signatureTitles } : {}) };
    return {
      body: (template) => expandReservationTemplate(template, choices, people, accountOf(printed)),
      vars: reservationVars(choices, printed, { representativeTitle: org?.legal_representative_title }),
      data: { reservation: snapshot },
      // RZ7: la un contract bilingv, rândul cu plata se traduce și în cealaltă variantă (cu cont / fără cont), ca IBAN-ul
      // completat sau șters mai târziu să schimbe ambele coloane fără traducere nouă. Nereușita nu oprește crearea.
      translatedData: async ({ template, rows, render, translateLine }) => {
        const line = reservationPaymentAltLine(template, choices, people, printed);
        if (!line) return {};
        try {
          const base = rows.find((row) => row.ro === render(line.main))?.translated;
          if (base === undefined) return {};
          const alt = await translateLine(line.alt);
          const paymentAlt: ReservationPaymentAlt = { ro: alt.ro, translated: alt.translated, ...(alt.values ? { values: alt.values } : {}), base, printed: line.printed };
          return { reservation: { ...snapshot, paymentAlt } };
        } catch (error) {
          console.warn("[reservation payment alt]", error instanceof Error ? error.name : "failed");
          return {};
        }
      },
    };
  });
}

/** Coloanele agenției din care se tipăresc variabilele `{{agentie.*}}`; nimic altceva nu ajunge în formular. */
const FORM_ORG_COLUMNS = "name,legal_name,cui,trade_registry_number,material_address,registered_address,registered_seat,city,county,phone,email,legal_representative,legal_representative_title,company_vat_payer";

/**
 * RZ2B: ce îi trebuie formularului din „Document nou” ca să arate suma în lei și previzualizarea cu aceleași valori
 * ca serverul: ziua de azi, cursul BNR, contul bancar al agenției celui care cere și datele ei tipărite. `bankRead`
 * `false` = contul nu a putut fi citit acum (nu „lipsește”).
 */
export async function reservationFormContext(ctx: ContractCtx) {
  const { orgId, isAdmin } = await contractOrgContext(ctx);
  await assertReservationAccess(ctx);
  const db = await contractAdmin();
  const today = runtime.deps.today();
  const [rate, bank, { data: org }, { data: profile }] = await Promise.all([
    runtime.deps.rate(today).catch(() => null),
    runtime.deps.bank(orgId).then((found) => ({ read: true as const, found })).catch(() => ({ read: false as const, found: null })),
    db.from("organizations").select(FORM_ORG_COLUMNS).eq("id", orgId).maybeSingle(),
    db.from("profiles").select("full_name,phone,email").eq("id", ctx.userId).maybeSingle(),
  ]);
  return {
    today, rate, isAdmin, bankRead: bank.read,
    bank: bank.found ? { iban: bank.found.iban?.trim() || null, bankName: bank.found.bankName?.trim() || null } : null,
    org: (org ?? null) as Record<string, string | boolean | null> | null,
    profile: (profile ?? null) as { full_name: string | null; phone: string | null; email: string | null } | null,
  };
}
export type ReservationFormContext = Awaited<ReturnType<typeof reservationFormContext>>;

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
 * „Trimite la semnat”: data actului și cursul se verifică pe server, apoi valorile (și contul bancar, dacă există
 * și nu este lăsat deoparte) se recalculează o ultimă dată. După schimbarea stării, nimic nu le mai atinge.
 * RZ7: lipsa IBAN-ului nu oprește trimiterea.
 */
export async function prepareReservationForSending(db: AdminDb, contract: DraftRow): Promise<void> {
  if (contract.kind !== RESERVATION_KIND || contract.status !== "draft") return;
  const snapshot = readReservation(contract.data);
  if (!snapshot) return;
  const today = runtime.deps.today();
  // Contul se citește numai dacă poate intra în text: la transfer, fără bifa „Nu trece contul bancar în contract”.
  const needsBank = snapshot.input.reservationMethod === "transfer" && !omitsBankAccount(snapshot.input);
  const [rate, bank] = await Promise.all([runtime.deps.rate(today), needsBank ? runtime.deps.bank(contract.organization_id) : undefined]);
  const refusal = reservationSendRefusal({ snapshot, today, rate });
  if (refusal) throw new Error(refusal);
  const result = refreshReservation(contract, { rate, bank });
  const data = { ...result.data, reservation: { ...(result.data["reservation"] as Record<string, unknown>), lockedAt: new Date().toISOString() } };
  await save(db, contract, { body: result.body, data });
}
