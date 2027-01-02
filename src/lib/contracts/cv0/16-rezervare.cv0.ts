// CV0 · 16 — RZ2A, contractul de rezervare, prin funcțiile reale de server pe baza de test: creare, numerotare și
// serie, curs BNR, IBAN, ciornă reîmprospătată, contract trimis blocat, semnături în PDF, bilingv fără AI la
// schimbarea cursului, izolare între agenții. Cursul și contul bancar sunt simulate; nimic nu pleacă în afară.
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, expect } from "vitest";
import {
  BNR_RATE_UNAVAILABLE, IBAN_BLANK, RESERVATION_IBAN_NOTICE, RESERVATION_PARTIES_MISSING, RESERVATION_TOO_LONG, readReservation,
} from "../reservation";
import { useReservationDeps, type ReservationFormContext } from "../reservation.server";
import { checkReservationForm, emptyReservationForm, reservationPreviewText, type ReservationForm } from "../reservation-form";
import { RESERVATION_TEMPLATE_BODY } from "../reservation-template";
import { roDate } from "../printed";
import { encryptPii } from "../crypto.server";
import { openLink, refusal, reviewTranslation, send, sign } from "./life";
import { simulatedTranslator } from "./translator";
import { cv0, db } from "./state";
import { ADMIN_A, ADMIN_B, AGENT_A, AGENT_PARTY, ANA, C_ANA, COLLEAGUE_A, ION, ORG_A, ORG_B, actAs, contract, flat, keepPdf, partiesOf, pdfOf, seed, useWorld, works } from "./world";

useWorld("16-rezervare");
const AREA = "16 Rezervare";
const IBAN_A = "RO49AAAA1B31007593840000";
const state = { today: "2027-01-04", rate: { day: "2027-01-04", rate: 5.3494 } as { day: string; rate: number } | null, banks: new Map<string, { iban: string | null; bankName: string | null }>(), bankAsked: [] as string[] };
let restore = () => {};

beforeAll(async () => {
  // Migrarea reală a tipului, peste baza suitei (celelalte fișiere ale suitei rămân pe lista lor de migrări).
  const apply = (file: string) => db().pg.exec(readFileSync(`drizzle/migrations/${file}`, "utf8").replaceAll("--> statement-breakpoint", ""));
  for (const file of ["0495_rz2a_reservation_contract.sql", "0496_rz2a_final_art9.sql", "0499_rz2b_reservation_template_active.sql", "0501_rz5_reservation_access.sql"]) await apply(file);
  // RZ6: în baza reală, tabelele noi primesc din oficiu toate drepturile pentru `anon` și `authenticated`; le dăm aici la fel, ca migrarea să aibă ce restrânge.
  await db().pg.exec("grant all on public.reservation_access_settings, public.reservation_access_agents to anon, authenticated");
  await apply("0506_rz6_reservation_access_grants.sql");
  restore = useReservationDeps({
    today: () => state.today, rate: async () => state.rate,
    bank: async (orgId) => { state.bankAsked.push(orgId); return state.banks.get(orgId) ?? null; },
  });
});
afterAll(() => restore());
beforeEach(async () => {
  await seed();
  state.today = "2027-01-04"; state.rate = { day: "2027-01-04", rate: 5.3494 }; state.banks.clear(); state.bankAsked.length = 0;
  // RZ5: scenariile de dinainte descriu agenți care pot crea; regula implicită („Doar administratorii”) are scenariile ei, mai jos.
  await access(ADMIN_A, "all");
});
/** Alegerea administratorului, prin aceeași operație pe care o cheamă cardul din Setări. */
async function access(adminId: string, mode: string, agents?: string[]) {
  const { supabase } = actAs(adminId);
  const { data, error } = await (supabase as unknown as { rpc: (name: string, args: unknown) => Promise<{ data: unknown; error: { message: string } | null }> })
    .rpc("reservation_access_set", { _mode: mode, ...(agents ? { _agents: agents } : {}) });
  if (error) throw new Error(error.message);
  return data as { mode: string; agents: { id: string; name: string; selected: boolean }[] };
}
const noAccess = () => db().pg.exec("delete from public.reservation_access_agents; delete from public.reservation_access_settings;");

const templateId = async () => (await db().sql<{ id: string }>("select id from contract_templates where organization_id is null and kind = 'reservation'"))[0]!.id;
const CHOICES = {
  stage: "finished", address: "Str. Nicăieri nr. 11, Orașul Test", apartment: "12", floor: "3", rooms: "2", landShare: "later", roadShare: "later",
  priceEur: 100000, vat: "included", payment: "own", reservationEur: 1500, reservationMethod: "cash", deedDate: "2027-02-10", locality: "București",
};
const buyer = (person: typeof ANA) => ({ role: "client", ...person });
async function request(extra: Record<string, unknown> = {}, more: Record<string, unknown> = {}) {
  return { templateId: await templateId(), parties: [AGENT_PARTY, buyer(ANA)], reservation: { ...CHOICES, ...extra }, ...more };
}
async function create(userId: string, input: unknown): Promise<string> {
  actAs(userId);
  const { createReservationContract } = await import("@/lib/contracts.functions");
  return (await (createReservationContract as unknown as (input: { data: unknown }) => Promise<{ id: string }>)({ data: input })).id;
}
async function open(contractId: string, userId = AGENT_A) {
  actAs(userId);
  const { getContract } = await import("@/lib/contracts.functions");
  return (getContract as unknown as (input: { data: unknown }) => Promise<{ contract: { body: string; kind: string; status: string }; parties: { id: string; role: string; roleLabel: string }[]; reservationWarnings: string[]; reservationIbanMissing: boolean }>)({ data: { id: contractId, revealIdData: false } });
}

works(AREA, "Șablonul Habitoo există, este cel din cod și, din RZ2B, este activ pe site; formularul de pe telefon nu îl primește", async () => {
  const rows = await db().sql<{ body: string; is_active: boolean; name: string }>("select body, is_active, name from contract_templates where kind = 'reservation'");
  expect(rows).toEqual([{ body: RESERVATION_TEMPLATE_BODY, is_active: true, name: "Contract de rezervare (șablon Habitoo)" }]);
  actAs(AGENT_A);
  const { listTemplates } = await import("@/lib/contracts.functions");
  const listed = await (listTemplates as unknown as () => Promise<{ kind: string; isPlatform: boolean }[]>)();
  expect(listed.filter((item) => item.kind === "reservation")).toMatchObject([{ isPlatform: true }]);
  const { mobileContractForm } = await import("@/lib/mobile-contract-new.server");
  // RZ5: în afară de câmpul care spune dacă agentul poate crea rezervarea, formularul obișnuit nu pomenește tipul.
  const { reservation: _offered, ...ordinaryForm } = await mobileContractForm(cv0.context!.supabase as never, AGENT_A, {});
  expect(JSON.stringify(ordinaryForm)).not.toMatch(/reservation|rezervare/i);
});

works(AREA, "Crearea: text complet, 1.500 EUR la 5,3494 = 8.024,10 lei, cursul și data lui păstrate pe contract", async (say) => {
  const made = await contract(await create(AGENT_A, await request()));
  expect([made.kind, made.status, made.doc_series, made.doc_number, made.price, made.currency]).toEqual(["reservation", "draft", "", 1, 100000, "EUR"]);
  expect(made.title).toBe("Contract de rezervare — Str. Nicăieri nr. 11, Orașul Test, ap. 12");
  const lines = made.body.split("\n");
  // Data contractului este ziua de azi, pe ora României.
  expect(lines[0]).toBe(`NR. 1 / DATA: ${roDate()}`);
  expect(lines[1]).toBe("CONTRACT DE REZERVARE APARTAMENT");
  expect(made.body).toContain("a) AGENTIA FICTIVA NORD IMOBILIARE SRL, CUI: RO");
  expect(made.body).toContain(", e-mail contact@agentie-fictiva.test, telefon 0700 000 900, reprezentată de Maria Inventată, în calitate de administrator, în calitate de reprezentant vânzător,");
  expect(made.body).toContain(`b) ${ANA.fullName}, domiciliat(ă) în ${ANA.address}, identificat(ă) cu CI seria ${ANA.idSeries} nr. ${ANA.idNumber}, eliberat(ă) de ${ANA.idIssuer} la data de ${ANA.idIssuedOn}, având CNP ${ANA.cnp}, e-mail ${ANA.email}, telefon ${ANA.phone}, în calitate de cumpărător,`);
  expect(made.body).toContain("- apartament nr. 12, etaj 3, compus din 2 camere;\n- locuință finalizată și recepționată.\n");
  expect(made.body).toContain("achită suma de 1.500 EUR, echivalentul a 8.024,10 lei la cursul BNR de 5,3494 lei/EUR din 04.01.2027, în numerar, în limita plafonului legal, denumită");
  expect(made.body).not.toMatch(/\{\{|\}\}|__________/);
  expect(readReservation(made.data)?.printed).toEqual({ ron: 8024.1, rate: 5.3494, rateDay: "2027-01-04", iban: null, bankName: null });
  expect(made.data["gdprNotice"]).toBeNull();
  expect((await partiesOf(made.id)).map((party) => party.role)).toEqual(["agent", "client"]);
  // La numerar, contul bancar al agenției nici nu se citește.
  expect(state.bankAsked).toEqual([]);
  say(lines[0]!);
});

works(AREA, "Numerotare proprie pe agenție, cu serie din Setări, inclusiv după ștergere", async () => {
  const first = await contract(await create(AGENT_A, await request()));
  const commission = await contract(await (async () => { const { mustCreate, requestFor } = await import("./world"); return mustCreate(AGENT_A, await requestFor("commission")); })());
  expect([first.doc_number, commission.doc_number]).toEqual([1, 1]);
  actAs(AGENT_A);
  const { saveContractNumberSeries } = await import("../numbering.functions");
  const save = saveContractNumberSeries as unknown as (input: { data: unknown }) => Promise<unknown>;
  expect(await refusal(() => save({ data: { kind: "reservation", series: "RZ", nextNumber: 20 } }))).toBe("Doar administratorul agenției poate modifica numerotarea.");
  actAs(ADMIN_A);
  await save({ data: { kind: "reservation", series: "RZ", nextNumber: 20 } });
  const second = await contract(await create(AGENT_A, await request()));
  expect([second.doc_series, second.doc_number, second.body.split("\n")[0]]).toEqual(["RZ", 20, `NR. RZ 20 / DATA: ${roDate()}`]);
  // Șters fără nicio semnătură: numărul se refolosește, ca la celelalte tipuri numerotate.
  actAs(ADMIN_A);
  const { deleteContract } = await import("@/lib/contracts.functions");
  await (deleteContract as unknown as (input: { data: unknown }) => Promise<unknown>)({ data: { id: second.id } });
  const third = await contract(await create(AGENT_A, await request()));
  expect([third.doc_series, third.doc_number]).toEqual(["RZ", 20]);
  // Cealaltă agenție își are numerotarea ei.
  const other = await contract(await create(ADMIN_B, { ...(await request()), parties: [{ role: "agent", fullName: "Bogdan Altundeva" }, buyer(ION)] }));
  expect([(other as unknown as { organization_id: string }).organization_id, other.doc_series, other.doc_number]).toEqual([ORG_B, "", 1]);
});

works(AREA, "Refuzuri la creare: fără curs BNR, peste 60 de zile, dată trecută, fără cumpărător, date ale agenției lipsă", async () => {
  state.rate = null;
  expect(await refusal(async () => create(AGENT_A, await request()))).toBe(BNR_RATE_UNAVAILABLE);
  state.rate = { day: "2027-01-04", rate: 5.3494 };
  expect(await refusal(async () => create(AGENT_A, await request({ deedDate: "2027-03-06" })))).toBe(RESERVATION_TOO_LONG);
  expect(await refusal(async () => create(AGENT_A, await request({ deedDate: "2027-01-03" })))).toBe(RESERVATION_TOO_LONG);
  await create(AGENT_A, await request({ deedDate: "2027-03-05" }));
  expect(await refusal(async () => create(AGENT_A, { ...(await request()), parties: [AGENT_PARTY, { ...ANA, role: "seller" }] }))).toBe(RESERVATION_PARTIES_MISSING);
  await db().pg.query("update organizations set legal_representative_title = null where id = $1", [ORG_A]);
  expect(await refusal(async () => create(AGENT_A, await request())))
    .toBe("Contractul nu poate fi creat: din datele agenției lipsește funcția reprezentantului legal. Cere administratorului să completeze în Setări → Agenție.");
  expect((await db().sql("select id from contracts where kind = 'reservation'")).length).toBe(1);
});

works(AREA, "Ciorna se reîmprospătează la deschidere și la PDF; după trimitere nu se mai schimbă nimic", async () => {
  const id = await create(AGENT_A, await request());
  state.today = "2027-01-05"; state.rate = { day: "2027-01-05", rate: 5.4 };
  const opened = await open(id);
  expect(opened.contract.body).toContain("echivalentul a 8.100,00 lei la cursul BNR de 5,4000 lei/EUR din 05.01.2027");
  expect(opened.reservationWarnings).toEqual([]);
  expect(opened.parties.map((party) => party.roleLabel)).toEqual(["Agent", "Cumpărător"]);
  expect(opened.reservationIbanMissing).toBe(false);
  state.today = "2027-01-06"; state.rate = { day: "2027-01-06", rate: 5.5 };
  const pdf = await pdfOf(id);
  keepPdf("16-rezervare", pdf.bytes);
  expect(flat(pdf.text)).toContain("8.250,00 lei la cursul BNR de 5,5000 lei/EUR din 06.01.2027");
  expect(flat(pdf.text)).toContain("VÂNZĂTOR (PRIN REPREZENTANT)");
  expect(flat(pdf.text)).toContain("CUMPĂRĂTOR (ÎN NUME PROPRIU)");
  expect(pdf.text).not.toMatch(/NOTĂ DE INFORMARE PRIVIND PRELUCRAREA/);
  // Fără curs la deschidere: textul rămâne cel de dinainte, fără eroare.
  state.rate = null;
  expect((await open(id)).contract.body).toContain("8.250,00 lei");
  // „Trimite la semnat”: ultima recalculare, apoi blocat.
  state.today = "2027-01-07"; state.rate = { day: "2027-01-07", rate: 5.6 };
  const links = await send(id, { inPerson: true });
  const sent = await contract(id);
  expect(sent.status).toBe("pending_signature");
  expect(sent.body).toContain("echivalentul a 8.400,00 lei la cursul BNR de 5,6000 lei/EUR din 07.01.2027");
  expect(readReservation(sent.data)).toMatchObject({ printed: { ron: 8400, rate: 5.6, rateDay: "2027-01-07" } });
  expect(readReservation(sent.data)?.lockedAt).toBeTruthy();
  state.today = "2027-01-08"; state.rate = { day: "2027-01-08", rate: 6 };
  expect((await open(id)).contract.body).toBe(sent.body);
  expect(flat((await pdfOf(id)).text)).toContain("8.400,00 lei la cursul BNR de 5,6000 lei/EUR din 07.01.2027");
  // RZ2A-final: pe pagina publică de semnare, cumpărătorul este „Cumpărător”.
  const roles = new Map(opened.parties.map((party) => [party.id, party.role]));
  const shown = await Promise.all(links.map(async (link) => [roles.get(link.partyId), ((await openLink(link.token)) as { partyRole?: string }).partyRole]));
  expect(shown).toEqual([["agent", "Agent"], ["client", "Cumpărător"]]);
  for (const [index, link] of links.entries()) await sign(link.token, index + 1);
  const signed = await contract(id);
  expect([signed.status, signed.body]).toEqual(["signed", sent.body]);
});

works(AREA, "Fragmentul editat de mână rămâne textul agentului, cu avertisment la deschidere", async () => {
  const id = await create(AGENT_A, await request());
  const made = await contract(id);
  const { editBody } = await import("./life");
  await editBody(id, made.body.replace("echivalentul a 8.024,10 lei", "adică aproximativ 8.000 lei"), made.title);
  state.rate = { day: "2027-01-05", rate: 5.4 }; state.today = "2027-01-05";
  const opened = await open(id);
  expect(opened.contract.body).toContain("adică aproximativ 8.000 lei la cursul BNR de 5,3494 lei/EUR din 04.01.2027");
  expect(opened.reservationWarnings).toEqual(["Suma în lei și cursul au fost modificate de mână în text, de aceea nu se mai actualizează automat. Verifică-le înainte de semnare."]);
});

const PLAIN_ART5 = "la cursul BNR de 5,3494 lei/EUR din 04.01.2027, prin transfer bancar, denumită în continuare „suma de rezervare”.";
const art5 = (body: string) => body.split("\n").find((line) => line.startsWith("Art. 5"))!;

works(AREA, "RZ7: transfer fără IBAN — se creează, se trimite și se semnează; textul este cel fără cont, iar contractul trimis nu se mai schimbă", async () => {
  const id = await create(AGENT_A, await request({ reservationMethod: "transfer" }));
  const made = await contract(id);
  expect(art5(made.body).endsWith(PLAIN_ART5)).toBe(true);
  expect(art5(made.body)).not.toMatch(/IBAN|_{5}|deschis la/);
  // Atenționarea de pe fișă rămâne, pentru agent și pentru administrator, dar nu oprește nimic.
  expect((await open(id)).reservationIbanMissing).toBe(true);
  expect((await open(id, ADMIN_A)).reservationIbanMissing).toBe(true);
  expect(RESERVATION_IBAN_NOTICE).toBe("IBAN-ul agenției nu este setat, deci nu apare în contract. Îl poți completa în Setări → Agenție sau poți continua fără el.");
  const links = await send(id, { inPerson: true });
  expect((await contract(id)).status).toBe("pending_signature");
  // IBAN-ul completat după trimitere nu mai intră în contractul trimis.
  state.banks.set(ORG_A, { iban: IBAN_A, bankName: "Banca Inventată" });
  const sent = await open(id);
  expect(sent.contract.body).toBe((await contract(id)).body);
  expect(art5(sent.contract.body).endsWith(PLAIN_ART5)).toBe(true);
  expect(sent.reservationIbanMissing).toBe(false);
  for (const [index, link] of links.entries()) await sign(link.token, index + 1);
  const signed = await contract(id);
  expect(signed.status).toBe("signed");
  expect(art5(signed.body).endsWith(PLAIN_ART5)).toBe(true);
  expect(flat((await pdfOf(id)).text)).not.toMatch(/RO49|IBAN/);
});

works(AREA, "RZ7: IBAN-ul completat după creare intră singur în ciornă; cu bifa „Nu trece contul bancar în contract” nu intră niciodată", async () => {
  const id = await create(AGENT_A, await request({ reservationMethod: "transfer" }));
  const ticked = await create(AGENT_A, await request({ reservationMethod: "transfer", omitBankAccount: true }));
  expect(state.bankAsked).toEqual([ORG_A]);
  expect((await contract(ticked)).body).toBe((await contract(id)).body.replace(/NR\. [^\n]+/, (await contract(ticked)).body.match(/NR\. [^\n]+/)![0]));
  expect((await open(ticked)).reservationIbanMissing).toBe(false);
  state.banks.set(ORG_A, { iban: IBAN_A, bankName: "Banca Inventată" });
  const filled = await open(id);
  expect(filled.contract.body).toContain("prin transfer bancar în contul agenției, IBAN RO49 AAAA 1B31 0075 9384 0000, deschis la Banca Inventată, denumită în continuare");
  expect(filled.reservationIbanMissing).toBe(false);
  // Cu bifa pusă, textul rămâne cel fără cont, chiar dacă agenția are IBAN: la deschidere, la PDF și după trimitere.
  const kept = await open(ticked);
  expect(art5(kept.contract.body).endsWith(PLAIN_ART5)).toBe(true);
  expect([kept.reservationIbanMissing, kept.reservationWarnings]).toEqual([false, []]);
  expect(flat((await pdfOf(ticked)).text)).not.toMatch(/RO49/);
  await send(ticked, { inPerson: true });
  expect(art5((await contract(ticked)).body).endsWith(PLAIN_ART5)).toBe(true);
  expect(readReservation((await contract(ticked)).data)?.input.omitBankAccount).toBe(true);
  // Creat cu IBAN setat și bifa pusă: tot textul fără cont. Fără bifă: textul de până acum.
  const tickedLater = await create(AGENT_A, await request({ reservationMethod: "transfer", omitBankAccount: true }));
  expect(art5((await contract(tickedLater)).body).endsWith(PLAIN_ART5)).toBe(true);
  const withAccount = await create(AGENT_A, await request({ reservationMethod: "transfer" }));
  expect((await contract(withAccount)).body).toContain("prin transfer bancar în contul agenției, IBAN RO49 AAAA 1B31 0075 9384 0000, deschis la Banca Inventată, denumită în continuare „suma de rezervare”.");
  // La numerar bifa nu are efect și nu se salvează nimic despre cont.
  const cash = await create(AGENT_A, await request({ omitBankAccount: true }));
  expect((await contract(cash)).body).toContain("în numerar, în limita plafonului legal, denumită");
  await send(id, { inPerson: true });
  expect((await contract(id)).status).toBe("pending_signature");
  // Jurnalul nu conține IBAN-ul.
  expect(JSON.stringify(await db().sql("select * from audit_logs"))).not.toMatch(/RO49|AAAA1B31/);
});

works(AREA, "RZ7: ciorna veche cu linie de completat — fără IBAN linia dispare la deschidere, cu IBAN contul îi ia locul; textul schimbat de mână rămâne", async () => {
  const old = async () => {
    const id = await create(AGENT_A, await request({ reservationMethod: "transfer" }));
    await db().pg.exec(`update contracts set body = replace(body, 'prin transfer bancar, denumită', 'prin transfer bancar în contul agenției, IBAN ${IBAN_BLANK}, denumită') where id = '${id}'`);
    expect((await contract(id)).body).toContain(`prin transfer bancar în contul agenției, IBAN ${IBAN_BLANK}, denumită în continuare`);
    return id;
  };
  const first = await old();
  const opened = await open(first);
  expect(art5(opened.contract.body).endsWith(PLAIN_ART5)).toBe(true);
  expect(opened.contract.body).not.toContain(IBAN_BLANK);
  expect((await contract(first)).body).toBe(opened.contract.body);
  // RZ8: ciorna creată cu textul RZ7 („… în contul agenției”, fără IBAN) trece la „prin transfer bancar” la deschidere.
  const rz7 = await create(AGENT_A, await request({ reservationMethod: "transfer" }));
  await db().pg.exec(`update contracts set body = replace(body, 'prin transfer bancar, denumită', 'prin transfer bancar în contul agenției, denumită') where id = '${rz7}'`);
  expect((await contract(rz7)).body).toContain("prin transfer bancar în contul agenției, denumită în continuare");
  const rz7Opened = await open(rz7);
  expect(rz7Opened.reservationWarnings).toEqual([]);
  expect(art5(rz7Opened.contract.body).endsWith(PLAIN_ART5)).toBe(true);
  expect(rz7Opened.contract.body).not.toContain("în contul agenției");
  const second = await old();
  state.banks.set(ORG_A, { iban: IBAN_A, bankName: null });
  // IBAN-ul completat după aceea intră o singură dată.
  const rz7Filled = (await open(rz7)).contract.body;
  expect(rz7Filled).toContain("prin transfer bancar în contul agenției, IBAN RO49 AAAA 1B31 0075 9384 0000, denumită în continuare");
  expect(rz7Filled.match(/în contul agenției/g)).toHaveLength(1);
  expect((await open(second)).contract.body).toContain("prin transfer bancar în contul agenției, IBAN RO49 AAAA 1B31 0075 9384 0000, denumită în continuare");
  // Agentul a scris el altceva în locul liniei: textul lui rămâne, cu avertisment.
  state.banks.clear();
  const third = await old();
  const made = await contract(third);
  const { editBody } = await import("./life");
  await editBody(third, made.body.replace(`IBAN ${IBAN_BLANK}`, "IBAN comunicat separat"), made.title);
  state.banks.set(ORG_A, { iban: IBAN_A, bankName: null });
  const edited = await open(third);
  expect(edited.contract.body).toContain("în contul agenției, IBAN comunicat separat, denumită");
  expect(edited.reservationWarnings).toEqual(["Contul bancar a fost modificat de mână în text, de aceea nu se mai actualizează automat. Verifică-l înainte de semnare."]);
});

works(AREA, "Trimiterea este refuzată pe server când data actului a trecut sau cursul lipsește", async () => {
  const id = await create(AGENT_A, await request({ deedDate: "2027-01-10" }));
  state.today = "2027-01-11"; state.rate = { day: "2027-01-11", rate: 5.4 };
  expect(await refusal(() => send(id, { inPerson: true }))).toBe(RESERVATION_TOO_LONG);
  state.today = "2027-01-09"; state.rate = null;
  expect(await refusal(() => send(id, { inPerson: true }))).toBe(BNR_RATE_UNAVAILABLE);
  expect((await contract(id)).status).toBe("draft");
});

works(AREA, "Izolare între agenții: contul bancar citit este al agenției contractului, iar colegii și alte agenții nu văd contractul", async () => {
  state.banks.set(ORG_A, { iban: IBAN_A, bankName: "Banca A" });
  state.banks.set(ORG_B, { iban: "RO09BBBB0000111122223333", bankName: "Banca B" });
  const idA = await create(AGENT_A, await request({ reservationMethod: "transfer" }));
  const idB = await create(ADMIN_B, { ...(await request({ reservationMethod: "transfer" })), parties: [{ role: "agent", fullName: "Bogdan Altundeva" }, buyer(ION)] });
  expect((await contract(idA)).body).toContain("deschis la Banca A,");
  expect((await contract(idA)).body).not.toContain("Banca B");
  expect((await contract(idB)).body).toContain("IBAN RO09 BBBB 0000 1111 2222 3333, deschis la Banca B,");
  state.bankAsked.length = 0;
  await open(idA);
  await pdfOf(idA);
  expect([...new Set(state.bankAsked)]).toEqual([ORG_A]);
  const NOT_FOUND = "Contractul nu există sau nu ai acces la el.";
  expect(await refusal(() => open(idA, ADMIN_B))).toBe(NOT_FOUND);
  expect(await refusal(() => open(idA, COLLEAGUE_A))).toBe(NOT_FOUND);
  expect(await refusal(() => open(idB, AGENT_A))).toBe(NOT_FOUND);
});

works(AREA, "Bilingv: cursul nou schimbă valorile în ambele coloane fără niciun apel AI, iar verificarea traducerii rămâne", async () => {
  // Traducerea de la creare vine de la traducătorul simulat al suitei, dat direct funcției de creare.
  const { createHash } = await import("node:crypto");
  const { createReservationCore } = await import("../reservation.server");
  const { createReservationInput } = await import("../reservation");
  const translator = { translation: () => ({
    ai: async (ask: { system: string; user: string; language: string }) => { cv0.ai.calls.push(ask); return simulatedTranslator("sensible", ask.language, ask.user); },
    hash: async (value: string) => createHash("sha256").update(value).digest("hex"), cacheGet: async () => null, cachePut: async () => undefined,
  }) };
  const { id } = await createReservationCore(actAs(AGENT_A), createReservationInput.parse(await request({ reservationMethod: "transfer", payment: "credit", creditEur: 60000 }, { secondLanguage: "en" })), translator);
  const made = await contract(id);
  expect(readReservation(made.data)?.signatureTitles).toBeTruthy();
  // RZ4: la doi cumpărători, coloana în română a contractului bilingv are pluralul, iar traducerea pornește de la acel rând.
  const pair = await createReservationCore(actAs(AGENT_A), createReservationInput.parse({ ...(await request({}, { secondLanguage: "en" })), parties: [AGENT_PARTY, buyer(ANA), buyer(ION)] }), translator);
  const pairRows = ((await contract(pair.id)).data["translation"] as { body: { paragraphs: { ro: string; translated: string }[] } }).body.paragraphs;
  const pairRow = pairRows.filter((item) => item.ro.startsWith(`b) ${ANA.fullName}`));
  expect(pairRow).toHaveLength(1);
  expect(pairRow[0]!.ro.endsWith(", în calitate de cumpărători,")).toBe(true);
  expect(pairRow[0]!.translated.length).toBeGreaterThan(0);
  expect(cv0.ai.calls.some((ask) => ask.user.includes("în calitate de cumpărători,"))).toBe(true);
  const soloRows = (made.data["translation"] as { body: { paragraphs: { ro: string }[] } }).body.paragraphs;
  expect(soloRows.find((item) => item.ro.startsWith(`b) ${ANA.fullName}`))!.ro.endsWith(", în calitate de cumpărător,")).toBe(true);
  await reviewTranslation(id);
  const calls = cv0.ai.calls.length;
  expect(calls).toBeGreaterThan(0);
  state.today = "2027-01-05"; state.rate = { day: "2027-01-05", rate: 5.4 }; state.banks.set(ORG_A, { iban: IBAN_A, bankName: null });
  const opened = await open(id);
  expect(opened.reservationWarnings).toEqual([]);
  const after = await contract(id);
  const rows = (after.data["translation"] as { body: { paragraphs: { ro: string; translated: string }[] } }).body.paragraphs;
  const row = rows.find((item) => item.ro.startsWith("Art. 5"))!;
  expect(row.ro).toContain("echivalentul a 8.100,00 lei la cursul BNR de 5,4000 lei/EUR din 05.01.2027, prin transfer bancar în contul agenției, IBAN RO49 AAAA 1B31 0075 9384 0000, denumită");
  for (const value of ["8.100,00", "5,4000", "05.01.2027", "RO49 AAAA 1B31 0075 9384 0000"]) expect(row.translated).toContain(value);
  for (const value of ["8.024,10", "5,3494", "04.01.2027", IBAN_BLANK]) expect(row.translated).not.toContain(value);
  expect(after.data["translationReview"]).toBeTruthy();
  // RZ7: contractul a fost creat fără IBAN, deci cu textul fără cont în ambele coloane; varianta „cu cont” a rândului a fost
  // tradusă o dată, la creare, iar IBAN-ul completat mai târziu a intrat fără niciun apel AI.
  const madeRow = (made.data["translation"] as { body: { paragraphs: { ro: string; translated: string }[] } }).body.paragraphs.find((item) => item.ro.startsWith("Art. 5"))!;
  expect(madeRow.ro).toContain("prin transfer bancar, denumită");
  expect(madeRow.translated).not.toMatch(/RO49|_{5}/);
  expect((made.data["reservation"] as { paymentAlt?: { ro: string } }).paymentAlt?.ro).toContain(`în contul agenției, IBAN ${IBAN_BLANK}, denumită`);
  // IBAN-ul șters din Setări: rândul revine, în ambele coloane, la textul fără cont, cu sumele de azi.
  state.banks.clear();
  expect((await open(id)).reservationWarnings).toEqual([]);
  const clearedRow = ((await contract(id)).data["translation"] as { body: { paragraphs: { ro: string; translated: string }[] } }).body.paragraphs.find((item) => item.ro.startsWith("Art. 5"))!;
  expect(clearedRow.ro).toContain("din 05.01.2027, prin transfer bancar, denumită");
  for (const value of ["8.100,00", "5,4000", "05.01.2027"]) expect(clearedRow.translated).toContain(value);
  expect(clearedRow.translated).not.toMatch(/RO49|_{5}/);
  state.banks.set(ORG_A, { iban: IBAN_A, bankName: null });
  expect((await open(id)).reservationWarnings).toEqual([]);
  expect(((await contract(id)).data["translation"] as { body: { paragraphs: { ro: string; translated: string }[] } }).body.paragraphs.find((item) => item.ro.startsWith("Art. 5"))!.translated).toContain("RO49 AAAA 1B31 0075 9384 0000");
  const pdf = await pdfOf(id);
  keepPdf("16-rezervare-bilingv", pdf.bytes);
  expect(flat(pdf.text)).toContain("8.100,00");
  await send(id, { inPerson: true });
  expect((await contract(id)).status).toBe("pending_signature");
  expect(cv0.ai.calls.length).toBe(calls);
});

works(AREA, "A doua persoană a cumpărătorului: pe același rând, ambele semnează, fără clauză de solidaritate", async () => {
  const id = await create(AGENT_A, { ...(await request()), parties: [AGENT_PARTY, buyer(ANA), buyer(ION)] });
  const made = await contract(id);
  expect(made.body).toContain(`telefon ${ANA.phone}, și ${ION.fullName}, domiciliat(ă) în ${ION.address},`);
  expect(made.body).not.toMatch(/solidar/i);
  expect((await partiesOf(id)).map((party) => party.role)).toEqual(["agent", "client", "client"]);
  // RZ4: rândul se încheie la plural; în PDF la fel, iar restul contractului rămâne la singular.
  expect(made.body.split("\n").find((line) => line.startsWith(`b) ${ANA.fullName}`))!.endsWith(", în calitate de cumpărători,")).toBe(true);
  expect(made.body.match(/cumpărători/g)).toHaveLength(1);
  expect(flat((await pdfOf(id)).text)).toContain("în calitate de cumpărători,");
  const single = await contract(await create(AGENT_A, { ...(await request()), parties: [AGENT_PARTY, buyer(ANA)] }));
  expect(single.body).not.toContain("cumpărători");
  expect(flat((await pdfOf(single.id)).text)).toContain("în calitate de cumpărător,");
});

works(AREA, "Cele cinci tipuri existente se creează cu același text ca înainte de migrare", async () => {
  const { mustCreate, requestFor } = await import("./world");
  const { createHash } = await import("node:crypto");
  const bodies: Record<string, string> = {};
  for (const kind of ["rent_agreement", "exclusive_representation", "commission", "loan_for_use", "viewing"] as const) {
    const made = await contract(await mustCreate(AGENT_A, await requestFor(kind)));
    bodies[kind] = createHash("md5").update(made.body.replace(/\d{2}\.\d{2}\.\d{4}/g, "ZZ.LL.AAAA")).digest("hex");
    expect(made.body).not.toMatch(/serie_numar_scurt|rezervare\./);
    // RZ2A-final: la celelalte tipuri rolul `client` rămâne „Client”, fără atenționări de rezervare.
    const seen = await open(made.id);
    expect(seen.parties.filter((party) => party.role === "client").every((party) => party.roleLabel === "Client")).toBe(true);
    expect([seen.reservationWarnings, seen.reservationIbanMissing]).toEqual([[], false]);
  }
  expect(bodies).toEqual(JSON.parse(readFileSync("src/lib/contracts/cv0/rz2a-bodies-before.json", "utf8")));
});

works(AREA, "RZ2B: previzualizarea formularului este, rând cu rând, textul creat pe server pentru aceleași date", async () => {
  state.banks.set(ORG_A, { iban: IBAN_A, bankName: "Banca Inventată" });
  state.banks.set(ORG_B, { iban: "RO09BBBB1B31007593840000", bankName: "Altă Bancă" });
  actAs(AGENT_A);
  const { getReservationFormContext } = await import("@/lib/contracts.functions");
  const context = await (getReservationFormContext as unknown as () => Promise<ReservationFormContext>)();
  // Formularul primește cursul BNR, contul agenției lui și rolul celui care cere; contul altei agenții nu este citit.
  expect(context).toMatchObject({ today: "2027-01-04", rate: { day: "2027-01-04", rate: 5.3494 }, bankRead: true, bank: { iban: IBAN_A, bankName: "Banca Inventată" }, isAdmin: false });
  expect(state.bankAsked).toEqual([ORG_A]);
  const form: ReservationForm = {
    ...emptyReservationForm("București"), stage: "future", completionDate: "2027-09-30", address: "Str. Nicăieri nr. 11, Orașul Test", apartment: "12", staircase: "B", floor: "3", rooms: "2",
    landBook: "yes", landBookNumber: "123456", cadastralNumber: "654321", uat: "Orașul Test", parking: "included", parkingNumber: "14", landShare: "proportional",
    roadShare: "set", roadShareValue: "1/24", roadCadastralNumber: "777", priceEur: "100.000", vat: "excluded", payment: "credit", creditEur: "70000",
    reservationEur: "1500", reservationMethod: "transfer", notary: "both", deedDate: "2027-02-10", buyerCommission: "brokerage",
  };
  const check = checkReservationForm(form, context.today);
  expect(check.errors).toEqual({});
  for (const parties of [[AGENT_PARTY, buyer(ANA)], [AGENT_PARTY, buyer(ANA), buyer(ION)]]) {
    const made = await contract(await create(AGENT_A, { templateId: await templateId(), parties, reservation: check.input }));
    const preview = reservationPreviewText({ templateBody: RESERVATION_TEMPLATE_BODY, form, rate: context.rate, bank: context.bank, org: context.org, profile: context.profile, parties }).split("\n");
    const saved = made.body.split("\n");
    // Singura diferență: numărul contractului, pus de baza de date la creare.
    expect(preview[0]).toBe(`NR. __________ / DATA: ${roDate()}`);
    expect(saved[0]).toMatch(/^NR\. \d+ \/ DATA: /);
    expect(preview.slice(1)).toEqual(saved.slice(1));
    // RZ4: pluralul numai la doi cumpărători, la fel în previzualizare și în textul serverului.
    const quality = parties.length === 3 ? "în calitate de cumpărători," : "în calitate de cumpărător,";
    for (const text of [preview, saved]) {
      expect(text.find((line) => line.startsWith(`b) ${ANA.fullName}`))!.endsWith(`, ${quality}`)).toBe(true);
      expect(text.join("\n").includes("cumpărători")).toBe(parties.length === 3);
    }
  }
  // Administratorul primește rolul lui, ca formularul să îi arate butonul către Setări.
  actAs(ADMIN_A);
  expect((await (getReservationFormContext as unknown as () => Promise<ReservationFormContext>)()).isAdmin).toBe(true);
});

works(AREA, "RZ2B: pe telefon, contractul apare în listă și în fișă cu numele tipului, iar refuzurile la trimitere sosesc cu propoziția lor", async () => {
  const id = await create(AGENT_A, await request({ reservationMethod: "transfer" }));
  const mobile = await import("@/lib/mobile-contracts.server");
  const { ContractDetail, ContractList } = await import("@/lib/api-schemas/mobile");
  const supabase = cv0.context!.supabase as never;
  const list = await mobile.mobileContracts(supabase, AGENT_A, {});
  expect(ContractList.safeParse(list).success).toBe(true);
  expect(list.contracts.find((item) => item.id === id)).toMatchObject({ kind: "reservation", kindLabel: "Contract de rezervare" });
  expect(list.kinds.map((item) => item.value)).not.toContain("reservation");
  const detail = await mobile.mobileContract(supabase, AGENT_A, id);
  expect(ContractDetail.safeParse(detail).success).toBe(true);
  expect(detail.parties.map((party) => party.roleLabel)).toEqual(["Agent", "Cumpărător"]);
  // Fără curs BNR, trimiterea este refuzată cu propoziția de pe site și starea 409, nu cu o eroare de server.
  // („Semnează pe loc” trece prin aceleași verificări ca „Trimite la semnat”, fără e-mail.)
  const buyerId = detail.parties.find((party) => party.roleLabel === "Cumpărător")!.id;
  state.rate = null;
  const refused = await mobile.mobileContractSignHere(supabase, AGENT_A, id, buyerId).catch((problem: unknown) => problem);
  expect(refused).toMatchObject({ status: 409, message: BNR_RATE_UNAVAILABLE });
  expect((await contract(id)).status).toBe("draft");
  // RZ7: fără IBAN, „Semnează pe loc” merge, și din versiunea instalată a aplicației; textul este cel fără cont.
  state.rate = { day: "2027-01-04", rate: 5.3494 };
  const here = await mobile.mobileContractSignHere(supabase, AGENT_A, id, buyerId).catch((problem: unknown) => problem);
  expect(here).not.toBeInstanceOf(Error);
  expect((here as { status?: number }).status).toBeUndefined();
  expect((await contract(id)).status).toBe("pending_signature");
  expect(art5((await contract(id)).body).endsWith(PLAIN_ART5)).toBe(true);
});

works(AREA, "RZ2C: tipul actului cumpărătorului — scris de mână, ales, de pe fișa clientului, a doua persoană; fără `docType`, carte de identitate", async (say) => {
  const { docType: _ana, ...anaManual } = ANA;
  const { docType: _ion, ...ionManual } = ION;
  const buyerLine = (body: string, name: string) => body.split("\n").find((line) => line.includes(`${name}, domiciliat(ă)`))!;
  const docTypes = async (id: string) => (await db().sql<{ doc_type: string | null }>("select doc_type from contract_parties where contract_id = $1 and role = 'client' order by sign_order", [id])).map((row) => row.doc_type);
  const form: ReservationForm = {
    ...emptyReservationForm("București"), stage: "finished", address: CHOICES.address, apartment: "12", floor: "3", rooms: "2", priceEur: "100000", vat: "included", payment: "own",
    reservationEur: "1500", reservationMethod: "cash", deedDate: "2027-02-10",
  };
  const context = await (async () => { actAs(AGENT_A); const { getReservationFormContext } = await import("@/lib/contracts.functions"); return (getReservationFormContext as unknown as () => Promise<ReservationFormContext>)(); })();
  const same = (body: string, parties: unknown[]) =>
    expect(reservationPreviewText({ templateBody: RESERVATION_TEMPLATE_BODY, form, rate: context.rate, bank: context.bank, org: context.org, profile: context.profile, parties: parties as never }).split("\n").slice(1))
      .toEqual(body.split("\n").slice(1));

  // Scris de mână, fără `docType` în cerere: serverul pune cartea de identitate, în text și pe partea salvată.
  const manualParties = [AGENT_PARTY, buyer(anaManual as typeof ANA)];
  const manualId = await create(AGENT_A, { ...(await request()), parties: manualParties });
  const manual = await contract(manualId);
  expect(buyerLine(manual.body, ANA.fullName)).toContain(`identificat(ă) cu CI seria ${ANA.idSeries} nr. ${ANA.idNumber},`);
  expect(await docTypes(manualId)).toEqual(["ci"]);
  same(manual.body, manualParties);

  // Tipul ales de agent, la ambii cumpărători; pașaportul fără serie lasă seria ca linie (textul șablonului nu se schimbă).
  const chosenParties = [AGENT_PARTY, buyer({ ...anaManual, idSeries: "", docType: "pasaport" } as unknown as typeof ANA), buyer({ ...ionManual, docType: "permis_sedere" } as unknown as typeof ANA)];
  const chosenId = await create(AGENT_A, { ...(await request()), parties: chosenParties });
  const chosen = await contract(chosenId);
  expect(buyerLine(chosen.body, ANA.fullName)).toContain(`identificat(ă) cu pașaport seria __________ nr. ${ANA.idNumber},`);
  expect(buyerLine(chosen.body, ION.fullName)).toContain(`identificat(ă) cu permis de ședere seria ${ION.idSeries} nr. ${ION.idNumber},`);
  expect(await docTypes(chosenId)).toEqual(["pasaport", "permis_sedere"]);
  same(chosen.body, chosenParties);
  say(`Pașaport fără serie: „${buyerLine(chosen.body, ANA.fullName).match(/identificat\(ă\) cu [^,]+/)![0]}”.`);

  // Din fișa clientului: actul salvat completează tipul lipsă; alegerea agentului câștigă în fața lui.
  const { error } = await db().admin.from("contact_identities").insert({
    contact_id: C_ANA, doc_type: "cei", full_name: ANA.fullName, birth_date: "1990-01-01", citizenship: "română", id_issuer: ANA.idIssuer, id_issued_on: "2021-03-11",
    address: ANA.address, address_source: "act", extracted_at: "2026-12-01T10:00:00Z", confirmed_by: AGENT_A,
    cnp_enc: encryptPii(ANA.cnp), id_series_enc: encryptPii(ANA.idSeries), id_number_enc: encryptPii(ANA.idNumber),
  } as never);
  if (error) throw new Error(error.message);
  const fromCard = [AGENT_PARTY, { role: "client", fullName: ANA.fullName, email: ANA.email }];
  const stored = await contract(await create(AGENT_A, { ...(await request()), parties: fromCard, contactId: C_ANA }));
  expect(buyerLine(stored.body, ANA.fullName)).toContain(`identificat(ă) cu carte electronică de identitate seria ${ANA.idSeries} nr. ${ANA.idNumber},`);
  const overridden = await contract(await create(AGENT_A, { ...(await request()), parties: [AGENT_PARTY, { ...fromCard[1], docType: "pasaport" }], contactId: C_ANA }));
  expect(buyerLine(overridden.body, ANA.fullName)).toContain(`identificat(ă) cu pașaport seria ${ANA.idSeries} nr. ${ANA.idNumber},`);
  for (const made of [manual, chosen, stored, overridden]) expect(made.body).not.toMatch(/identificat\(ă\) cu _+/);
});

/* ------------------------------------------------------------------ */
/* RZ3 — crearea din aplicația de telefon                              */
/* ------------------------------------------------------------------ */

const phoneBuyer = (person: Partial<typeof ANA>, extra: Record<string, unknown> = {}) => ({
  fullName: "", email: "", phone: "", address: "", cnp: "", idSeries: "", idNumber: "", idIssuer: "", idIssuedOn: "", birthDate: "", citizenship: "", ...person, ...extra,
});
const PHONE_FORM = {
  stage: "finished", address: CHOICES.address, apartment: "12", floor: "3", rooms: "2", priceEur: "100000", vat: "included", payment: "own",
  reservationEur: "1500", reservationMethod: "cash", deedDate: "2027-02-10",
};
async function phoneDraft(form: Record<string, string> = {}, more: Record<string, unknown> = {}) {
  const { emptyReservationForm: blank } = await import("../reservation-form");
  return { templateId: await templateId(), form: { ...blank("București"), ...PHONE_FORM, ...form }, buyer: phoneBuyer({ fullName: ANA.fullName, address: ANA.address, email: ANA.email, phone: ANA.phone }), ...more };
}
const phoneOps = async (userId = AGENT_A) => {
  const { supabase } = actAs(userId);
  const ops = await import("@/lib/mobile-reservation.server");
  return {
    form: () => ops.mobileReservationForm(supabase as never, userId, {}),
    check: (draft: unknown) => ops.mobileReservationCheck(supabase as never, userId, draft as never, "https://crm.habitoo.ro"),
    create: (draft: unknown) => ops.mobileReservationCreate(supabase as never, userId, draft as never).catch((problem: unknown) => ({ status: (problem as { status?: number }).status ?? 500, refused: (problem as Error).message })),
  };
};

works(AREA, "RZ3: formularul de pe telefon are secțiunile, opțiunile și valorile implicite ale site-ului, iar fiecare opțiune schimbă textul", async () => {
  const phone = await phoneOps();
  const info = await phone.form();
  const { ReservationFormInfo, ReservationCheck } = await import("@/lib/api-schemas/mobile");
  expect(ReservationFormInfo.safeParse(info).success).toBe(true);
  expect(info.steps.flatMap((step) => step.sections.map((section) => section.title))).toEqual([
    "Apartamentul", "Cotele indivize (art. 2)", "Cumpărătorul", "Prețul (art. 4)", "Suma de rezervare (art. 5)", "Semnarea la notar (art. 8 și 12)", "Agenția (art. 10 și 11)",
  ]);
  // Numai variantele implicite ale site-ului sunt alese dinainte; stadiul, TVA-ul, plata și metoda le alege agentul.
  expect(info.defaults).toEqual(emptyReservationForm(info.defaults.locality));
  expect(info.defaults).toMatchObject({ stage: "", vat: "", payment: "", reservationMethod: "", landBook: "no", parking: "none", landShare: "later", roadShare: "later", notary: "seller", buyerCommission: "none", vatRate: "21" });
  expect(info.docType.options.map((option) => option.value)).toEqual(["ci", "cei", "pasaport", "permis_sedere", "altul"]);
  expect(info.buyer.second?.add).toBe("Adaugă al doilea cumpărător");
  const fields = info.steps.flatMap((step) => step.sections.flatMap((section) => section.fields));
  // Câmpurile care se deschid: termenul doar la „În construcție”, cartea funciară, drumul, parcarea, cota TVA, creditul.
  expect(Object.fromEntries(fields.filter((field) => field.shownWhen).map((field) => [field.field, `${field.shownWhen!.field}=${field.shownWhen!.values.join("|")}`]))).toEqual({
    completionDate: "stage=future", landBookNumber: "landBook=yes", cadastralNumber: "landBook=yes", uat: "landBook=yes", parkingNumber: "parking=included|excluded",
    roadShareValue: "roadShare=set", roadCadastralNumber: "roadShare=set", vatRate: "vat=included|excluded", creditEur: "payment=credit",
  });
  // Fiecare grup de opțiuni: fiecare variantă dă alt text al contractului.
  const groups = fields.filter((field) => field.type === "options");
  expect(groups.map((field) => field.field)).toEqual(["stage", "landBook", "parking", "landShare", "roadShare", "vat", "payment", "reservationMethod", "notary", "buyerCommission"]);
  for (const group of groups) {
    const texts = [];
    for (const option of group.options) {
      const answer = await phone.check(await phoneDraft({ [group.field]: option.value }));
      expect(ReservationCheck.safeParse(answer).success).toBe(true);
      texts.push(answer.text.join("\n"));
    }
    expect(new Set(texts).size, group.label).toBe(group.options.length);
  }
});

works(AREA, "RZ3: aceleași date dau același text pe telefon și pe site; datele actului apar ascunse pe telefon, iar contractul creat este cel al site-ului", async () => {
  const phone = await phoneOps();
  const context = await (async () => { actAs(AGENT_A); const { getReservationFormContext } = await import("@/lib/contracts.functions"); return (getReservationFormContext as unknown as () => Promise<ReservationFormContext>)(); })();
  const form: ReservationForm = { ...emptyReservationForm("București"), ...PHONE_FORM } as ReservationForm;
  const sitePreview = (parties: unknown[]) => reservationPreviewText({ templateBody: RESERVATION_TEMPLATE_BODY, form, rate: context.rate, bank: context.bank, org: context.org, profile: context.profile, parties: parties as never }).split("\n");

  // Cumpărător fără date de act: previzualizarea de pe telefon este, rând cu rând, cea de pe site.
  const plain = await phoneDraft();
  const answer = await phone.check(plain);
  expect(answer.canCreate).toBe(true);
  expect(answer.rateLine).toBe("8.024,10 lei, la cursul BNR 5,3494 din 04.01.2027. Cursul este preluat automat.");
  expect(answer.text).toEqual(sitePreview([AGENT_PARTY, { role: "client", fullName: ANA.fullName, address: ANA.address, email: ANA.email, phone: ANA.phone }]));
  // …și textul creat de telefon este textul previzualizat (diferă numai rândul cu numărul contractului).
  const made = await phone.create({ ...plain, requestId: "00000000-0000-4000-8000-00000000a001" });
  expect("id" in made).toBe(true);
  const body = (await contract((made as { id: string }).id)).body.split("\n");
  expect(body.slice(1)).toEqual(answer.text.slice(1));

  // Cu actul completat de mână: pe telefon numerele apar ascunse, iar contractul creat este identic cu al site-ului.
  const full = await phoneDraft({}, { buyer: phoneBuyer(ANA as never), buyer2: phoneBuyer(ION as never, { docType: "pasaport" }) });
  const masked = (await phone.check(full)).text.join("\n");
  for (const secret of [ANA.cnp, ANA.idNumber, ION.cnp, ION.idNumber]) expect(masked).not.toContain(secret);
  expect(masked).toContain("identificat(ă) cu pașaport");
  const onPhone = await phone.create(full);
  const onSite = await create(AGENT_A, { ...(await request()), parties: [AGENT_PARTY, buyer(ANA), buyer({ ...ION, docType: "pasaport" } as unknown as typeof ANA)] });
  expect((await contract((onPhone as { id: string }).id)).body.split("\n").slice(1)).toEqual((await contract(onSite)).body.split("\n").slice(1));
  expect((await partiesOf((onPhone as { id: string }).id)).map((party) => party.role)).toEqual(["agent", "client", "client"]);
});

works(AREA, "RZ3: avertismentele, 60 și 61 de zile și IBAN-ul lipsă vin de pe server, pentru administrator și pentru agent", async () => {
  const agent = await phoneOps(AGENT_A);
  // Cele două avertismente ale site-ului, sub câmpul lor; nu opresc crearea.
  const warned = await agent.check(await phoneDraft({ stage: "future", completionDate: "2027-09-30", reservationEur: "6000" }));
  expect(warned.notices.filter((notice) => notice.tone === "warn")).toEqual([
    { field: "reservationEur", tone: "warn", title: null, action: null, text: expect.stringContaining("Suma depășește 5% din prețul fără TVA") },
    { field: "reservationMethod", tone: "warn", title: null, action: null, text: expect.stringContaining("Suma trece de plafon.") },
  ]);
  expect(warned.canCreate).toBe(true);

  // 60 de zile trec, 61 nu: mesajul apare imediat și oprește crearea, și la verificare, și la creare.
  expect((await agent.check(await phoneDraft({ deedDate: "2027-03-05" }))).canCreate).toBe(true);
  const late = await agent.check(await phoneDraft({ deedDate: "2027-03-06" }));
  expect(late.errors).toEqual([{ field: "deedDate", always: true, message: "Sunt 61 zile până la această dată. Rezervarea poate dura cel mult 60 de zile." }]);
  expect(late.canCreate).toBe(false);
  expect(await agent.create(await phoneDraft({ deedDate: "2027-03-06" }))).toEqual({ status: 422, refused: "Sunt 61 zile până la această dată. Rezervarea poate dura cel mult 60 de zile." });
  expect((await agent.check(await phoneDraft({ deedDate: "" }))).notices).toContainEqual({ field: "deedDate", tone: "info", title: null, action: null, text: "Rezervarea poate dura cel mult 60 de zile." });

  // Transfer fără IBAN: agentul vede ce are de cerut, administratorul primește butonul către pagina de pe site. Ciorna se poate crea.
  const transfer = await phoneDraft({ reservationMethod: "transfer" });
  const forAgent = await agent.check(transfer);
  expect(forAgent.notices).toEqual([{
    field: "reservationMethod", tone: "warn", title: null, action: null,
    text: "IBAN-ul agenției nu este setat, deci nu apare în contract. Îl poți completa în Setări → Agenție sau poți continua fără el. Cere administratorului să îl completeze.",
  }]);
  expect(forAgent.text.join("\n")).toContain("prin transfer bancar, denumită în continuare");
  expect(forAgent.text.join("\n")).not.toMatch(/IBAN/);
  expect(forAgent.canCreate).toBe(true);
  const forAdmin = await (await phoneOps(ADMIN_A)).check(transfer);
  expect(forAdmin.notices).toEqual([{
    field: "reservationMethod", tone: "warn", title: null, text: "IBAN-ul agenției nu este setat, deci nu apare în contract. Îl poți completa în Setări → Agenție sau poți continua fără el.",
    action: { label: "Deschide Setări agenție", url: "https://crm.habitoo.ro/app/settings?tab=agency#cont-bancar" },
  }]);
  // La numerar nu apare; după setare dispare, iar IBAN-ul stă numai în textul contractului.
  expect((await agent.check(await phoneDraft())).notices).toEqual([]);
  state.banks.set(ORG_A, { iban: IBAN_A, bankName: "Banca Inventată" });
  const set = await (await phoneOps(AGENT_A)).check(transfer);
  expect(set.notices).toEqual([]);
  expect(set.text.join("\n")).toContain("IBAN RO49 AAAA 1B31 0075 9384 0000");
  const { text: _text, ...rest } = set;
  expect(JSON.stringify(rest)).not.toMatch(/RO49|AAAA/);

  // RZ7: cu bifa pusă, atenționarea dispare și contul nu intră în text, cu sau fără IBAN.
  const ticked = await phoneDraft({ reservationMethod: "transfer", omitBankAccount: "yes" });
  const tickedSet = await agent.check(ticked);
  expect(tickedSet.notices).toEqual([]);
  expect(tickedSet.text.join("\n")).toContain("prin transfer bancar, denumită în continuare");
  expect(tickedSet.text.join("\n")).not.toMatch(/IBAN|RO49/);
  state.banks.clear();
  expect((await agent.check(ticked)).notices).toEqual([]);
  const created = await agent.create(ticked) as { id: string };
  expect(readReservation((await contract(created.id)).data)?.input.omitBankAccount).toBe(true);
  // Cererea unei versiuni instalate, fără câmpul nou: trece de schema operației, înseamnă „nebifat” și nu este oprită de lipsa IBAN-ului.
  const { ReservationDraft } = await import("@/lib/api-schemas/mobile");
  const { omitBankAccount: _new, ...oldForm } = transfer.form as Record<string, string>;
  const old = { ...transfer, form: oldForm };
  expect(ReservationDraft.safeParse(old).success).toBe(true);
  const oldCheck = await agent.check(old);
  expect(oldCheck.canCreate).toBe(true);
  expect(oldCheck.notices.map((notice) => notice.tone)).toEqual(["warn"]);
  const oldMade = await agent.create(old) as { id: string };
  const saved = await contract(oldMade.id);
  expect(readReservation(saved.data)?.input.omitBankAccount).toBeUndefined();
  expect(art5(saved.body).endsWith(PLAIN_ART5)).toBe(true);
  state.banks.set(ORG_A, { iban: IBAN_A, bankName: null });
  expect((await open(oldMade.id)).contract.body).toContain("IBAN RO49 AAAA 1B31 0075 9384 0000, denumită");

  // Formularul: bifa ajunge numai la versiunea care spune că știe să o deseneze; celelalte primesc câmpurile de până acum.
  const ops = await import("@/lib/mobile-reservation.server");
  const fieldsOf = (info: Awaited<ReturnType<typeof ops.mobileReservationForm>>) => info.steps.flatMap((step) => step.sections.flatMap((section) => section.fields));
  const { supabase } = actAs(AGENT_A);
  expect(fieldsOf(await ops.mobileReservationForm(supabase as never, AGENT_A, {})).some((field) => field.type === "check")).toBe(false);
  expect(fieldsOf(await ops.mobileReservationForm(supabase as never, AGENT_A, { knows: ["check"] })).filter((field) => field.type === "check")).toEqual([{
    field: "omitBankAccount", type: "check", label: "Nu trece contul bancar în contract", options: [], placeholder: null, maxLength: null,
    shownWhen: { field: "reservationMethod", values: ["transfer"] },
  }]);
});

works(AREA, "RZ3: reîncercarea nu creează două contracte, iar versiunea instalată nu primește tipul în filtre", async () => {
  const phone = await phoneOps();
  const draft = await phoneDraft({}, { requestId: "00000000-0000-4000-8000-00000000a002" });
  const first = await phone.create(draft);
  const again = await phone.create(draft);
  expect(again).toEqual(first);
  expect((await db().sql("select id from contracts where kind = 'reservation'")).length).toBe(1);
  // Fără nume de cumpărător, refuzul vine cu propoziția site-ului, iar nimic nu se creează.
  expect(await phone.create({ ...(await phoneDraft()), buyer: phoneBuyer({}) })).toMatchObject({ status: 422 });
  expect((await db().sql("select id from contracts where kind = 'reservation'")).length).toBe(1);

  const mobile = await import("@/lib/mobile-contracts.server");
  const supabase = cv0.context!.supabase as never;
  const installed = await mobile.mobileContracts(supabase, AGENT_A, {});
  expect(installed.kinds.map((item) => item.value)).toEqual(["rent_agreement", "exclusive_representation", "commission", "loan_for_use", "viewing"]);
  expect(installed.contracts).toHaveLength(1);
  const newer = await mobile.mobileContracts(supabase, AGENT_A, { knows: ["reservation"], kind: "reservation" });
  expect(newer.kinds.map((item) => item.value)).toEqual([...installed.kinds.map((item) => item.value), "reservation"]);
  expect(newer.contracts.map((item) => item.kind)).toEqual(["reservation"]);
  // Formularul obișnuit al telefonului, pe care îl cheamă și versiunile instalate, nu pomenește tipul.
  const { mobileContractForm } = await import("@/lib/mobile-contract-new.server");
  // RZ5: spune doar, printr-un câmp nou, dacă agentul poate crea rezervarea; versiunile instalate nu îl citesc.
  const { reservation: allowed, ...installedForm } = await mobileContractForm(supabase, AGENT_A, {});
  expect(allowed).toBe(true);
  expect(JSON.stringify(installedForm)).not.toMatch(/reservation|rezervare/i);
});

/* ------------------------------------------------------------------ */
/* RZ5 — administratorul alege cine poate crea contractul de rezervare */
/* ------------------------------------------------------------------ */

const DENIED = "Administratorul agenției nu ți-a dat acces la contractul de rezervare.";
async function formContext(userId: string) {
  actAs(userId);
  const { getReservationFormContext } = await import("@/lib/contracts.functions");
  return (getReservationFormContext as unknown as () => Promise<{ today: string }>)();
}
const phoneRefusal = async (run: () => Promise<unknown>) => run().then(() => null, (problem: unknown) => ({ status: (problem as { status?: number }).status ?? 500, refused: (problem as Error).message }));
async function phoneAnswers(userId: string) {
  const { supabase } = actAs(userId);
  const ops = await import("@/lib/mobile-reservation.server");
  const { mobileContractForm } = await import("@/lib/mobile-contract-new.server");
  const draft = await phoneDraft();
  return {
    offered: (await mobileContractForm(supabase as never, userId, {})).reservation,
    form: await phoneRefusal(() => ops.mobileReservationForm(supabase as never, userId, {})),
    property: await phoneRefusal(() => ops.mobileReservationProperty(supabase as never, userId, { propertyId: "00000000-0000-4000-8000-000000000999", form: {} })),
    check: await phoneRefusal(() => ops.mobileReservationCheck(supabase as never, userId, draft as never, "https://crm.example.test")),
    create: await phoneRefusal(() => ops.mobileReservationCreate(supabase as never, userId, draft as never)),
  };
}
const reservationCount = async () => (await db().sql<{ n: number }>("select count(*)::int as n from contracts where kind = 'reservation'"))[0]!.n;

works(AREA, "RZ5: fără nicio alegere, regula este „Doar administratorii”: agentul este refuzat la formular și la creare, pe site și pe telefon, iar administratorul creează", async () => {
  await noAccess();
  expect(await refusal(() => formContext(AGENT_A))).toBe(DENIED);
  expect(await refusal(async () => create(AGENT_A, await request()))).toBe(DENIED);
  const phone = await phoneAnswers(AGENT_A);
  expect(phone.offered).toBe(false);
  const refused = { status: 403, refused: DENIED };
  expect([phone.form, phone.property, phone.check, phone.create]).toEqual([refused, refused, refused, refused]);
  expect(await reservationCount()).toBe(0);
  // Administratorul poate mereu, pe site și pe telefon.
  expect((await formContext(ADMIN_A)).today).toBe(state.today);
  await create(ADMIN_A, await request());
  const admin = await phoneAnswers(ADMIN_A);
  expect([admin.offered, admin.form, admin.check, admin.create]).toEqual([true, null, null, null]);
  expect(await reservationCount()).toBe(2);
});

works(AREA, "RZ5: la „Agenții aleși de mine” creează numai agentul bifat; la „Toți agenții”, oricare; lista bifată rămâne salvată între opțiuni", async () => {
  await noAccess();
  const chosen = await access(ADMIN_A, "selected", [AGENT_A]);
  expect(chosen.mode).toBe("selected");
  expect(chosen.agents.map((agent) => [agent.id, agent.selected])).toEqual(expect.arrayContaining([[AGENT_A, true], [COLLEAGUE_A, false]]));
  expect(chosen.agents.some((agent) => agent.id === ADMIN_A)).toBe(false);
  await create(AGENT_A, await request());
  expect(await refusal(async () => create(COLLEAGUE_A, await request({}, { parties: [AGENT_PARTY, buyer(ION)] })))).toBe(DENIED);
  expect((await phoneAnswers(COLLEAGUE_A)).create).toEqual({ status: 403, refused: DENIED });
  // „Toți agenții”, apoi înapoi: bifa lui Andrei a rămas, colega tot nu este aleasă.
  expect((await access(ADMIN_A, "all")).agents.find((agent) => agent.id === AGENT_A)?.selected).toBe(true);
  expect((await formContext(COLLEAGUE_A)).today).toBe(state.today);
  expect((await access(ADMIN_A, "admins")).agents.find((agent) => agent.id === AGENT_A)?.selected).toBe(true);
  expect(await refusal(() => formContext(AGENT_A))).toBe(DENIED);
  await access(ADMIN_A, "selected");
  expect((await formContext(AGENT_A)).today).toBe(state.today);
  expect(await refusal(() => formContext(COLLEAGUE_A))).toBe(DENIED);
});

works(AREA, "RZ5: agentul căruia i se retrage accesul își deschide, își trimite la semnat și își semnează contractul deja creat, dar nu mai poate crea altul", async () => {
  const id = await create(AGENT_A, await request());
  await access(ADMIN_A, "admins");
  expect(await refusal(async () => create(AGENT_A, await request()))).toBe(DENIED);
  const opened = await open(id);
  expect([opened.contract.kind, opened.contract.status]).toEqual(["reservation", "draft"]);
  expect((await pdfOf(id)).text).toContain("CONTRACT DE REZERVARE");
  const links = await send(id, { inPerson: true });
  for (const [index, link] of links.entries()) await sign(link.token, index + 1);
  expect((await contract(id)).status).toBe("signed");
  // Filtrul din listă rămâne, și pe telefon.
  const mobile = await import("@/lib/mobile-contracts.server");
  const { supabase } = actAs(AGENT_A);
  const listed = await mobile.mobileContracts(supabase as never, AGENT_A, { knows: ["reservation"], kind: "reservation" });
  expect(listed.contracts.map((item) => item.id)).toEqual([id]);
});

works(AREA, "RZ5: celelalte cinci tipuri se creează ca înainte de un agent fără acces la rezervare", async () => {
  await noAccess();
  const { mustCreate, requestFor } = await import("./world");
  for (const kind of ["rent_agreement", "exclusive_representation", "commission", "loan_for_use", "viewing"] as const)
    expect((await contract(await mustCreate(AGENT_A, await requestFor(kind)))).kind).toBe(kind);
  const { supabase } = actAs(AGENT_A);
  const { mobileContractForm } = await import("@/lib/mobile-contract-new.server");
  expect((await mobileContractForm(supabase as never, AGENT_A, {})).kinds.map((item) => item.kind)).toEqual(["rent_agreement", "exclusive_representation", "commission", "loan_for_use", "viewing"]);
});

works(AREA, "RZ5: altă agenție nu vede și nu schimbă alegerea; agentul nu o poate citi sau schimba; fiecare schimbare ajunge în jurnal", async () => {
  await noAccess();
  await db().pg.exec("delete from public.audit_logs");
  await access(ADMIN_A, "selected", [AGENT_A, COLLEAGUE_A]);
  await access(ADMIN_A, "selected", [COLLEAGUE_A]);
  // Administratorul altei agenții: vede doar agenția lui și nu poate bifa un agent străin.
  const other = await access(ADMIN_B, "admins");
  expect([other.mode, other.agents.some((agent) => agent.id === AGENT_A || agent.id === COLLEAGUE_A)]).toEqual(["admins", false]);
  expect(await refusal(() => access(ADMIN_B, "selected", [AGENT_A]))).toMatch(/nu mai este activ în agenție/);
  expect((await access(ADMIN_A, "selected")).agents.filter((agent) => agent.selected).map((agent) => agent.id)).toEqual([COLLEAGUE_A]);
  // Agentul: nici citire, nici schimbare, nici rânduri din tabele.
  expect(await refusal(() => access(AGENT_A, "all"))).toMatch(/Doar administratorul agenției/);
  const agent = actAs(AGENT_A).supabase as unknown as { rpc: (name: string) => Promise<{ error: { message: string } | null }>; from: (table: string) => { select: (columns: string) => Promise<{ data: unknown[] | null }> } };
  expect((await agent.rpc("reservation_access_get")).error?.message).toMatch(/Doar administratorul agenției/);
  expect((await agent.from("reservation_access_agents").select("user_id")).data ?? []).toEqual([]);
  expect((await agent.from("reservation_access_settings").select("mode")).data ?? []).toEqual([]);
  expect(await refusal(() => formContext(AGENT_A))).toBe(DENIED);
  const log = await db().sql<{ action: string; actor_id: string; entity_id: string; organization_id: string; new_values: { mode?: string } }>(
    "select action, actor_id, entity_id, organization_id, new_values from audit_logs where entity = 'reservation_access' order by created_at, action");
  expect(log.filter((row) => row.organization_id === ORG_A).map((row) => [row.action, row.actor_id, row.entity_id]).sort()).toEqual([
    ["reservation_access.agent_added", ADMIN_A, AGENT_A], ["reservation_access.agent_added", ADMIN_A, COLLEAGUE_A],
    ["reservation_access.agent_removed", ADMIN_A, AGENT_A], ["reservation_access.mode_changed", ADMIN_A, ORG_A],
  ].sort());
  expect(log.filter((row) => row.organization_id === ORG_B)).toEqual([]);
});

works(AREA, "RZ6: cardul citește și salvează ca administrator; agentul, administratorul și vizitatorul nu pot scrie direct în tabele", async () => {
  await noAccess();
  // Cardul: aceleași două operații, cu drepturile administratorului.
  expect((await access(ADMIN_A, "selected", [AGENT_A])).agents.filter((agent) => agent.selected).map((agent) => agent.id)).toEqual([AGENT_A]);
  const admin = actAs(ADMIN_A).supabase as unknown as { rpc: (name: string) => Promise<{ data: { mode: string } | null; error: { message: string } | null }>; from: (table: string) => { select: (columns: string) => Promise<{ data: unknown[] | null }> } };
  expect((await admin.rpc("reservation_access_get")).data?.mode).toBe("selected");
  expect((await admin.from("reservation_access_settings").select("mode")).data).toEqual([{ mode: "selected" }]);
  expect(await refusal(() => formContext(AGENT_A))).toBeNull();
  // Drepturile rămase pe tabele: numai citire pentru cei autentificați, nimic pentru vizitator.
  const grants = await db().sql<{ t: string; g: string; p: string }>(
    `select table_name as t, grantee as g, string_agg(privilege_type, ',' order by privilege_type) as p from information_schema.role_table_grants
      where table_schema = 'public' and table_name like 'reservation_access_%' and grantee in ('anon', 'authenticated', 'PUBLIC') group by 1, 2 order by 1, 2`);
  expect(grants).toEqual([{ t: "reservation_access_agents", g: "authenticated", p: "SELECT" }, { t: "reservation_access_settings", g: "authenticated", p: "SELECT" }]);
  const direct = (role: string, uid: string, sql: string) => refusal(() => db().pg.transaction(async (tx) => {
    await tx.query("select set_config('test.uid', $1, true)", [uid]);
    await tx.exec(`set local role ${role}`);
    await tx.exec(sql);
  }));
  const writes = [
    `insert into public.reservation_access_settings (organization_id, mode) values ('${ORG_B}', 'all')`,
    "update public.reservation_access_settings set mode = 'all'",
    "delete from public.reservation_access_settings",
    "truncate public.reservation_access_settings cascade",
    `insert into public.reservation_access_agents (organization_id, user_id) values ('${ORG_A}', '${COLLEAGUE_A}')`,
    "update public.reservation_access_agents set granted_at = now()",
    "delete from public.reservation_access_agents",
    "truncate public.reservation_access_agents",
  ];
  for (const sql of writes) {
    expect(await direct("authenticated", AGENT_A, sql), `agent: ${sql}`).toMatch(/permission denied/);
    expect(await direct("authenticated", ADMIN_A, sql), `administrator: ${sql}`).toMatch(/permission denied/);
    expect(await direct("anon", "", sql), `vizitator: ${sql}`).toMatch(/permission denied/);
  }
  for (const table of ["reservation_access_settings", "reservation_access_agents"])
    expect(await direct("anon", "", `select 1 from public.${table}`)).toMatch(/permission denied/);
  // Funcțiile: vizitatorul nu poate chema niciuna; funcția declanșatorului nu poate fi chemată direct de nimeni.
  for (const call of ["reservation_can_create()", "reservation_access_get()", "reservation_access_set('all', null)"])
    expect(await direct("anon", "", `select public.${call}`), call).toMatch(/permission denied/);
  for (const [role, uid] of [["anon", ""], ["authenticated", AGENT_A], ["authenticated", ADMIN_A]] as const)
    expect(await direct(role, uid, "select public.reservation_access_profile_cleanup()")).toMatch(/permission denied/);
  // Nimic nu s-a schimbat în date.
  expect(await db().sql("select organization_id, mode from reservation_access_settings")).toEqual([{ organization_id: ORG_A, mode: "selected" }]);
  expect((await db().sql<{ user_id: string }>("select user_id from reservation_access_agents")).map((row) => row.user_id)).toEqual([AGENT_A]);
});

works(AREA, "RZ5: agentul nou primește acces numai la „Toți agenții”; cel dezactivat sau scos din agenție îl pierde și nu îl recapătă singur", async () => {
  await noAccess();
  const NEW_AGENT = "00000000-0000-4000-8000-000000000077";
  const can = async (userId: string) => (await refusal(() => formContext(userId))) === null;
  const join = async () => {
    await db().pg.exec(`delete from public.user_roles where user_id = '${NEW_AGENT}'; delete from public.profiles where id = '${NEW_AGENT}';`);
    const { error } = await db().admin.from("profiles").insert([{ id: NEW_AGENT, organization_id: ORG_A, full_name: "Nelu Nou", email: "nou@agentie-fictiva.test" }]);
    if (error) throw new Error(error.message);
    await db().admin.from("user_roles").insert([{ user_id: NEW_AGENT, organization_id: ORG_A, role: "agent" }]);
  };
  // Agenția existentă, fără nicio alegere salvată: nici agentul vechi, nici cel nou.
  await join();
  expect([await can(AGENT_A), await can(NEW_AGENT)]).toEqual([false, false]);
  await access(ADMIN_A, "selected", [AGENT_A]);
  await join();
  expect([await can(AGENT_A), await can(NEW_AGENT)]).toEqual([true, false]);
  await access(ADMIN_A, "all");
  await join();
  expect(await can(NEW_AGENT)).toBe(true);
  // Dezactivat: fără acces la orice opțiune și scos din lista celor aleși; reactivat, rămâne nebifat.
  await access(ADMIN_A, "selected", [AGENT_A, NEW_AGENT]);
  await db().pg.exec("delete from public.audit_logs");
  await db().pg.exec(`update public.profiles set is_active = false where id = '${NEW_AGENT}'`);
  expect(await can(NEW_AGENT)).toBe(false);
  expect((await access(ADMIN_A, "selected")).agents.map((agent) => agent.id)).not.toContain(NEW_AGENT);
  await access(ADMIN_A, "all");
  expect(await can(NEW_AGENT)).toBe(false);
  await db().pg.exec(`update public.profiles set is_active = true where id = '${NEW_AGENT}'`);
  expect((await access(ADMIN_A, "selected")).agents.find((agent) => agent.id === NEW_AGENT)?.selected).toBe(false);
  expect(await can(NEW_AGENT)).toBe(false);
  // Scos din agenție: bifa dispare, iar în agenția nouă nu are nimic.
  await db().pg.exec(`update public.profiles set organization_id = '${ORG_B}' where id = '${AGENT_A}'; update public.user_roles set organization_id = '${ORG_B}' where user_id = '${AGENT_A}';`);
  expect(await can(AGENT_A)).toBe(false);
  expect((await db().sql<{ n: number }>("select count(*)::int as n from reservation_access_agents"))[0]!.n).toBe(0);
  const log = await db().sql<{ entity_id: string; reason: string | null }>("select entity_id, new_values->>'reason' as reason from audit_logs where action = 'reservation_access.agent_removed' order by created_at");
  expect(log).toEqual([{ entity_id: NEW_AGENT, reason: "deactivated" }, { entity_id: AGENT_A, reason: "left_agency" }]);
  // Fără autentificare, regula nu poate fi nici măcar întrebată.
  expect(await refusal(() => db().pg.exec("set role anon; select public.reservation_can_create();"))).toMatch(/permission denied/);
  await db().pg.exec("reset role");
});
