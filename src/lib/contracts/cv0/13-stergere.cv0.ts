// CV0 · 13 — CR6: ștergerea unui contract generat. Drepturile (și prin cereri directe către baza de date), fluxul
// cerere → răspuns, numerele eliberate și păstrate, linkurile semnatarilor, listele și operațiile de telefon.
// Totul rulează pe baza de probă, cu migrările reale; persoanele și firmele sunt inventate.
import { beforeEach, expect } from "vitest";
import { linkDocument, openLink, refusal, send, sign } from "./life";
import { cv0, db } from "./state";
import { ADMIN_A, ADMIN_B, AGENT_A, C_ANA, COLLEAGUE_A, ORG_A, ORG_B, P1, P2, actAs, contract, id, mustCreate, partiesOf, pdfOf, requestFor, seed, useWorld, works } from "./world";

useWorld("13-stergere");
const AREA = "13 Ștergerea contractului";
const AGENT_B = id(21);
const GONE = "Documentul nu mai este disponibil. Contactează agenția.";
const ONLY_ADMIN_DELETES = "Doar administratorul agenției poate șterge contractul.";

beforeEach(async () => {
  await seed();
  await db().admin.from("profiles").insert({ id: AGENT_B, organization_id: ORG_B, full_name: "Bianca Dinaltăparte", email: "agent@demo-rezidential.test" });
  await db().admin.from("user_roles").insert({ user_id: AGENT_B, organization_id: ORG_B, role: "agent" });
});

type Fn<T> = (input?: { data?: unknown }) => Promise<T>;
const site = async () => (await import("@/lib/contracts.functions")) as unknown as Record<string, Fn<never>>;
const call = async <T>(name: string, userId: string, data?: unknown): Promise<T> => { actAs(userId); return ((await site())[name] as Fn<T>)(data === undefined ? undefined : { data }); };
const remove = (contractId: string, userId = ADMIN_A) => call<{ ok: true }>("deleteContract", userId, { id: contractId });
const restore = (contractId: string, userId = ADMIN_A) => call<{ ok: true }>("restoreContract", userId, { id: contractId });
const ask = (contractId: string, reason = "Contract făcut din greșeală, pe altă proprietate.", userId = AGENT_A) => call<{ requestId: string }>("requestContractDeletion", userId, { id: contractId, reason });
const withdraw = (requestId: string, userId = AGENT_A) => call<{ ok: true }>("withdrawContractDeletion", userId, { requestId });
const decide = (requestId: string, approve: boolean, userId = ADMIN_A, note?: string) => call<{ ok: true }>("decideContractDeletion", userId, { requestId, approve, ...(note ? { note } : {}) });
type ListRow = { id: string; title: string; deletionRequested: boolean; docNumber: number | null };
const list = (userId: string, filters: Record<string, unknown> = {}) => call<ListRow[]>("listContracts", userId, filters);
type Detail = { contract: { id: string; status: string }; deletion: { canDelete: boolean; open: { id: string; reason: string; requestedByName: string; mine: boolean } | null; lastAnswer: { decisionNote: string | null; decidedByName: string | null } | null } };
const detail = (contractId: string, userId = AGENT_A) => call<Detail>("getContract", userId, { id: contractId, revealIdData: false });
type DeletedRow = { id: string; title: string; docNumber: number | null; numberReleased: boolean; deletedByName: string | null; requestedByName: string | null; reason: string | null; partiesSigned: number; hasDocument: boolean; deletedAt: string };
const deletedList = (userId = ADMIN_A) => call<DeletedRow[]>("listDeletedContracts", userId);
const row = async (contractId: string) => (await db().sql<Record<string, unknown>>("select * from contracts where id = $1", [contractId]))[0]!;
const numberOf = async (contractId: string) => (await contract(contractId)).doc_number;
const commission = (userId = AGENT_A) => requestFor("commission").then((request) => mustCreate(userId, request));
const notes = async (userId?: string) => db().sql<{ user_id: string; title: string; body: string; link: string }>(
  `select user_id, title, body, link from notifications where type = 'contract' and title like '%tergere%' ${userId ? "and user_id = $1" : ""} order by created_at, title`, userId ? [userId] : []);
const journal = async (contractId: string) => (await db().sql<{ action: string }>(
  "select action from audit_logs where entity_id = $1 and (action like 'contract.delet%' or action = 'contract.restored') order by created_at, action", [contractId])).map((entry) => entry.action);
const emails = () => cv0.signEmails.length + cv0.finalEmails.length;
/** O cerere directă către baza de date, cu drepturile utilizatorului (fără aplicație). */
const direct = (userId: string) => db().as(userId);
const said = (answer: { error: { message: string } | null }) => answer.error?.message ?? null;

/* ---------------- drepturi ---------------- */

works(AREA, "Agentul cu acces la contract nu îl poate șterge, marca drept șters sau restaura printr-o cerere directă către baza de date", async (say) => {
  const contractId = await commission();
  const agent = direct(AGENT_A);
  await agent.from("contracts").delete().eq("id", contractId);
  expect((await row(contractId))["id"]).toBe(contractId);
  expect(said(await agent.from("contracts").update({ deleted_at: new Date().toISOString() }).eq("id", contractId))).toContain("numai din aplicație");
  expect(said(await agent.from("contracts").update({ doc_number_released: true }).eq("id", contractId))).toContain("numai din aplicație");
  expect(said(await agent.rpc("delete_contract", { _contract_id: contractId }))).toBe(ONLY_ADMIN_DELETES);
  expect(said(await agent.rpc("contract_soft_delete_apply", { _contract_id: contractId, _actor: AGENT_A, _requested_by: null, _reason: null }))).toContain("permission denied");
  expect(await refusal(() => remove(contractId, AGENT_A))).toBe(ONLY_ADMIN_DELETES);
  await remove(contractId);
  expect(said(await agent.rpc("restore_contract", { _contract_id: contractId }))).toBe("Doar administratorul agenției poate restaura contractul.");
  expect(await refusal(() => restore(contractId, AGENT_A))).toBe("Doar administratorul agenției poate restaura contractul.");
  expect((await row(contractId))["deleted_at"]).not.toBeNull();
  say(ONLY_ADMIN_DELETES);
});

works(AREA, "Agentul nu își poate aproba singur cererea și nu poate răspunde la cererea altcuiva", async (say) => {
  const contractId = await commission();
  const { requestId } = await ask(contractId);
  const message = "Doar administratorul agenției poate răspunde la cererea de ștergere.";
  expect(await refusal(() => decide(requestId, true, AGENT_A))).toBe(message);
  expect(said(await direct(AGENT_A).rpc("decide_contract_deletion_request", { _request_id: requestId, _approve: true }))).toBe(message);
  expect(said(await direct(COLLEAGUE_A).rpc("decide_contract_deletion_request", { _request_id: requestId, _approve: false }))).toBe(message);
  await direct(AGENT_A).from("contract_deletion_requests").update({ status: "approved" }).eq("id", requestId);
  expect((await db().sql<{ status: string }>("select status from contract_deletion_requests where id = $1", [requestId]))[0]!.status).toBe("open");
  expect((await row(contractId))["deleted_at"]).toBeNull();
  say(message);
});

works(AREA, "Nimeni nu șterge definitiv un contract din aplicație, nici administratorul agenției", async (say) => {
  const contractId = await commission();
  await direct(ADMIN_A).from("contracts").delete().eq("id", contractId);
  expect((await row(contractId))["id"]).toBe(contractId);
  expect(said(await direct(ADMIN_A).from("contracts").update({ deleted_at: new Date().toISOString() }).eq("id", contractId))).toContain("numai din aplicație");
  // Nici codul de pe server nu poate scrie câmpurile de ștergere pe lângă operațiile dedicate.
  expect(said(await db().admin.from("contracts").update({ deleted_at: new Date().toISOString() }).eq("id", contractId))).toContain("numai din aplicație");
  expect(await db().sql("select id from contracts where id = $1 and deleted_at is null", [contractId])).toHaveLength(1);
  say("Rândul rămâne; câmpurile de ștergere se scriu numai prin operațiile dedicate.");
});

works(AREA, "Colegul fără acces la contract nu poate cere ștergerea lui", async (say) => {
  const contractId = await commission();
  expect(await refusal(() => ask(contractId, "Vreau să dispară acest contract.", COLLEAGUE_A))).toBe("Contractul nu a fost găsit.");
  expect(await db().sql("select id from contract_deletion_requests")).toEqual([]);
  say("Contractul nu a fost găsit.");
});

works(AREA, "Agentul și administratorul altei agenții nu pot cere, șterge, restaura, aproba sau vedea nimic", async (say) => {
  const contractId = await commission();
  const { requestId } = await ask(contractId);
  for (const stranger of [ADMIN_B, AGENT_B]) {
    expect(await refusal(() => remove(contractId, stranger)), stranger).toBe(ONLY_ADMIN_DELETES);
    expect(await refusal(() => ask(contractId, "Motiv din altă agenție.", stranger)), stranger).toBe("Contractul nu a fost găsit.");
    expect(await refusal(() => decide(requestId, true, stranger)), stranger).toBe("Doar administratorul agenției poate răspunde la cererea de ștergere.");
    expect(await refusal(() => withdraw(requestId, stranger)), stranger).toBe("Cererea nu a fost găsită.");
    expect((await direct(stranger).from("contract_deletion_requests").select("id")).data, stranger).toEqual([]);
  }
  await remove(contractId);
  for (const stranger of [ADMIN_B, AGENT_B]) {
    expect(await refusal(() => restore(contractId, stranger)), stranger).toBe("Doar administratorul agenției poate restaura contractul.");
    expect((await direct(stranger).rpc("contract_is_deleted", { _contract_id: contractId })).data, stranger).toBe(false);
  }
  expect(await deletedList(ADMIN_B)).toEqual([]);
  expect(await refusal(() => call("deletedContractDocumentUrl", ADMIN_B, { id: contractId }))).toBe("Contractul nu există sau nu ai acces la el.");
  expect((await row(contractId))["deleted_at"]).not.toBeNull();
  say("Refuzat peste tot; administratorul altei agenții nu vede contractul nici în „Contracte șterse”.");
});

works(AREA, "Cont dezactivat: administratorul dezactivat nu șterge și nu răspunde, agentul dezactivat nu cere, iar notificarea nu ajunge la un administrator dezactivat", async (say) => {
  const contractId = await commission();
  await db().pg.query("update profiles set is_active = false where id = $1", [AGENT_A]);
  expect(await refusal(() => ask(contractId))).toBe("Contractul nu a fost găsit.");
  await db().pg.query("update profiles set is_active = true where id = $1", [AGENT_A]);
  await db().pg.query("update profiles set is_active = false where id = $1", [ADMIN_A]);
  const { requestId } = await ask(contractId);
  expect(await notes(ADMIN_A)).toEqual([]);
  expect(await refusal(() => remove(contractId))).toBe(ONLY_ADMIN_DELETES);
  expect(await refusal(() => decide(requestId, true))).toBe("Doar administratorul agenției poate răspunde la cererea de ștergere.");
  expect(await refusal(() => deletedList())).toBe("Doar administratorul agenției vede contractele șterse.");
  expect((await row(contractId))["deleted_at"]).toBeNull();
  say("Refuzat pentru conturile dezactivate.");
});

works(AREA, "Agentul nu vede contractul șters nici prin cereri directe: contractul, părțile, documentele și linkurile lui dispar", async (say) => {
  const contractId = await commission();
  await send(contractId);
  await remove(contractId);
  for (const who of [AGENT_A, ADMIN_A]) {
    const client = direct(who);
    expect((await client.from("contracts").select("id").eq("id", contractId)).data, who).toEqual([]);
    for (const table of ["contract_parties", "contract_documents", "contract_signature_tokens"]) {
      expect((await client.from(table).select("id").eq("contract_id", contractId)).data, `${who} ${table}`).toEqual([]);
    }
  }
  expect(await refusal(() => deletedList(AGENT_A))).toBe("Doar administratorul agenției vede contractele șterse.");
  expect(await refusal(() => call("deletedContractDocumentUrl", AGENT_A, { id: contractId }))).toBe("Doar administratorul agenției vede contractele șterse.");
  expect((await deletedList()).map((item) => item.id)).toEqual([contractId]);
  say("Nimic vizibil prin regulile obișnuite; administratorul îl găsește numai în „Contracte șterse”.");
});

/* ---------------- administratorul șterge și restaurează ---------------- */

works(AREA, "Administratorul agenției șterge fără aprobare: contractul rămâne păstrat în „Contracte șterse”, cu data și cine l-a șters", async (say) => {
  const contractId = await commission();
  await pdfOf(contractId);
  await remove(contractId);
  const [gone] = await deletedList();
  expect(gone).toMatchObject({ id: contractId, deletedByName: "Adina Administrator", requestedByName: null, reason: null, partiesSigned: 0, numberReleased: true, hasDocument: true });
  expect(Date.now() - new Date(gone!.deletedAt).getTime()).toBeLessThan(60_000);
  expect((await partiesOf(contractId)).length).toBeGreaterThan(0); // nimic nu a fost distrus
  expect((await call<{ url: string }>("deletedContractDocumentUrl", ADMIN_A, { id: contractId })).url).toContain(contractId);
  expect(await refusal(() => remove(contractId))).toBe("Contractul este deja șters.");
  expect(await journal(contractId)).toEqual(["contract.deleted", "contract.deleted_document_opened"]);
  say("Șters de Adina Administrator; PDF-ul se deschide numai din „Contracte șterse”.");
});

works(AREA, "Restaurarea readuce contractul în liste, cu același număr, și se vede în jurnal", async (say) => {
  const contractId = await commission();
  const number = await numberOf(contractId);
  await remove(contractId);
  await restore(contractId);
  expect(await row(contractId)).toMatchObject({ deleted_at: null, deleted_by: null, deletion_reason: null, doc_number_released: false, doc_number: number });
  expect((await list(AGENT_A)).map((item) => item.id)).toEqual([contractId]);
  expect(await deletedList()).toEqual([]);
  expect(await refusal(() => restore(contractId))).toBe("Contractul nu este șters.");
  expect(await journal(contractId)).toEqual(["contract.deleted", "contract.restored"]);
  say("Contractul revine în listă cu numărul lui.");
});

/* ---------------- cererea agentului ---------------- */

works(AREA, "Agentul cere ștergerea: motiv obligatoriu, o singură cerere deschisă, contractul rămâne neschimbat cu eticheta „Ștergere cerută”", async (say) => {
  const contractId = await commission();
  const before = await row(contractId);
  for (const short of ["", "abc", "    a   "]) expect(await refusal(() => ask(contractId, short)), short).toBe("Scrie motivul ștergerii (minimum 5 caractere).");
  expect(said(await direct(AGENT_A).rpc("request_contract_deletion", { _contract_id: contractId, _reason: "abc" }))).toBe("Scrie motivul ștergerii (minimum 5 caractere).");
  const mails = emails();
  await db().pg.query("insert into user_roles (user_id, organization_id, role) values ($1, $2, 'agency_admin')", [COLLEAGUE_A, ORG_A]);
  await ask(contractId, "Creat din greșeală.");
  expect(await refusal(() => ask(contractId, "Încă o dată, același contract."))).toBe("Există deja o cerere de ștergere pentru acest contract.");
  expect(await notes()).toEqual([ADMIN_A, COLLEAGUE_A].map((user_id) => ({ user_id, title: "Cerere de ștergere a unui contract", body: `${before["title"]} — cerută de Andrei Agent`, link: `/app/contracts/${contractId}` })));
  expect(emails()).toBe(mails);
  const after = await row(contractId);
  for (const field of ["status", "body", "deleted_at", "doc_number", "doc_number_released"]) expect(after[field], field).toEqual(before[field]);
  expect((await list(AGENT_A))[0]).toMatchObject({ id: contractId, deletionRequested: true });
  expect((await detail(contractId)).deletion).toMatchObject({ canDelete: false, open: { reason: "Creat din greșeală.", requestedByName: "Andrei Agent", mine: true } });
  expect((await detail(contractId, ADMIN_A)).deletion).toMatchObject({ canDelete: true, open: { reason: "Creat din greșeală.", mine: false } });
  expect((await send(contractId)).length).toBeGreaterThan(0); // contractul poate fi folosit până la răspuns
  say("Cerere trimisă; ambii administratori activi au primit numai notificare în aplicație.");
});

works(AREA, "Fluxul complet: cerere, refuz cu motiv, cerere nouă, retragere, a treia cerere, aprobare, restaurare", async (say) => {
  const contractId = await commission();
  const title = String((await row(contractId))["title"]);
  const first = await ask(contractId, "Prima cerere: client greșit.");
  await decide(first.requestId, false, ADMIN_A, "Contractul este corect, rămâne.");
  expect((await row(contractId))["deleted_at"]).toBeNull();
  expect(await notes(AGENT_A)).toEqual([{ user_id: AGENT_A, title: "Ștergerea contractului a fost refuzată", body: `${title} — Contractul este corect, rămâne.`, link: `/app/contracts/${contractId}` }]);
  expect((await detail(contractId)).deletion).toMatchObject({ open: null, lastAnswer: { decisionNote: "Contractul este corect, rămâne.", decidedByName: "Adina Administrator" } });
  expect((await list(AGENT_A))[0]!.deletionRequested).toBe(false);

  const second = await ask(contractId, "A doua cerere: tot greșit.");
  expect(await refusal(() => withdraw(second.requestId, ADMIN_A))).toBe("Cererea nu a fost găsită."); // o retrage numai cine a făcut-o
  await withdraw(second.requestId);
  expect(await refusal(() => withdraw(second.requestId))).toBe("Cererea a primit deja răspuns și nu mai poate fi retrasă.");
  expect(await refusal(() => decide(second.requestId, true))).toBe("Cererea a fost retrasă de agent.");
  expect((await row(contractId))["deleted_at"]).toBeNull();

  const third = await ask(contractId, "A treia cerere: dublură.");
  const mails = emails();
  await decide(third.requestId, true);
  expect(emails()).toBe(mails);
  expect(await row(contractId)).toMatchObject({ deleted_by: ADMIN_A, deletion_requested_by: AGENT_A, deletion_reason: "A treia cerere: dublură." });
  expect((await deletedList())[0]).toMatchObject({ id: contractId, deletedByName: "Adina Administrator", requestedByName: "Andrei Agent", reason: "A treia cerere: dublură." });
  expect((await notes(AGENT_A)).at(-1)).toEqual({ user_id: AGENT_A, title: "Ștergerea contractului a fost aprobată", body: title, link: "/app/contracts" });
  await restore(contractId);
  expect(await journal(contractId)).toEqual([
    "contract.deletion_requested", "contract.deletion_refused", "contract.deletion_requested", "contract.deletion_request_withdrawn",
    "contract.deletion_requested", "contract.deleted", "contract.deletion_approved", "contract.restored",
  ]);
  expect((await db().sql<{ status: string }>("select status from contract_deletion_requests where contract_id = $1 order by created_at", [contractId])).map((r) => r.status)).toEqual(["refused", "withdrawn", "approved"]);
  say("Refuzată, retrasă, aprobată, apoi restaurată; fiecare pas este în jurnal.");
});

works(AREA, "Doi administratori răspund la aceeași cerere: al doilea află cine a răspuns și nimic nu se execută de două ori", async (say) => {
  await db().pg.query("insert into user_roles (user_id, organization_id, role) values ($1, $2, 'agency_admin')", [COLLEAGUE_A, ORG_A]);
  const contractId = await commission();
  const { requestId } = await ask(contractId);
  await decide(requestId, true, ADMIN_A);
  expect(await refusal(() => decide(requestId, true, COLLEAGUE_A))).toBe("Cererea a fost deja aprobată de Adina Administrator.");
  expect(await refusal(() => decide(requestId, false, COLLEAGUE_A))).toBe("Cererea a fost deja aprobată de Adina Administrator.");
  expect((await journal(contractId)).sort()).toEqual(["contract.deleted", "contract.deletion_approved", "contract.deletion_requested"]);
  expect((await notes(AGENT_A)).filter((note) => note.title.includes("aprobată"))).toHaveLength(1);

  // În același moment: unul aprobă, celălalt refuză.
  const other = await commission();
  const second = await ask(other);
  const answers = await Promise.allSettled([decide(second.requestId, true, ADMIN_A), decide(second.requestId, false, COLLEAGUE_A)]);
  expect(answers.filter((answer) => answer.status === "fulfilled")).toHaveLength(1);
  const [request] = await db().sql<{ status: string }>("select status from contract_deletion_requests where id = $1", [second.requestId]);
  expect((await row(other))["deleted_at"] !== null).toBe(request!.status === "approved");
  expect((await journal(other)).filter((action) => action === "contract.deleted").length).toBe(request!.status === "approved" ? 1 : 0);
  // Agentul primește un singur răspuns pentru a doua cerere (plus cel de la prima).
  expect((await notes(AGENT_A)).filter((note) => !note.title.startsWith("Cerere"))).toHaveLength(2);
  say("Cererea a fost deja aprobată de Adina Administrator.");
});

works(AREA, "Administratorul șterge direct un contract care are o cerere deschisă: cererea se închide ca aprobată, iar agentul este anunțat", async (say) => {
  const contractId = await commission();
  const { requestId } = await ask(contractId, "Contract dublat din greșeală.");
  await remove(contractId);
  expect((await db().sql<{ status: string; decided_by: string }>("select status, decided_by from contract_deletion_requests where id = $1", [requestId]))[0]).toEqual({ status: "approved", decided_by: ADMIN_A });
  expect(await row(contractId)).toMatchObject({ deletion_requested_by: AGENT_A, deletion_reason: "Contract dublat din greșeală." });
  expect((await notes(AGENT_A)).map((note) => note.title)).toEqual(["Ștergerea contractului a fost aprobată"]);
  say("Cerere închisă ca aprobată.");
});

/* ---------------- numărul contractului ---------------- */

works(AREA, "Fără nicio semnătură: numărul se eliberează, următorul contract de același tip îl primește, apoi numerotarea continuă", async (say) => {
  const [one, two, three] = [await commission(), await commission(), await commission()];
  expect([await numberOf(one), await numberOf(two), await numberOf(three)]).toEqual([1, 2, 3]);
  await remove(two);
  expect((await row(two))["doc_number_released"]).toBe(true);
  const next = await commission();
  const after = await commission();
  expect([await numberOf(next), await numberOf(after)]).toEqual([2, 4]);
  expect((await contract(next)).body).toContain("nr. 2");
  say("Numere: 1, 2, 3 → ștergere 2 → următoarele primesc 2, apoi 4.");
});

works(AREA, "Două numere eliberate: se refolosește întâi cel mai mic", async (say) => {
  const made = [await commission(), await commission(), await commission(), await commission()];
  await remove(made[2]!);
  await remove(made[1]!);
  expect([await numberOf(await commission()), await numberOf(await commission()), await numberOf(await commission())]).toEqual([2, 3, 5]);
  say("Eliberate 2 și 3 → următoarele primesc 2, 3, apoi 5.");
});

works(AREA, "Ultimul contract șters, fără semnături: numărul lui este primul refolosit", async (say) => {
  const [, last] = [await commission(), await commission()];
  await remove(last!);
  expect(await numberOf(await commission())).toBe(2);
  expect(await numberOf(await commission())).toBe(3);
  say("Numere: 1, 2 → ștergere 2 → 2, 3.");
});

for (const [label, signers] of [["semnat de o parte", 1], ["semnat de toate părțile", 99]] as const) {
  works(AREA, `Contract ${label}: numărul rămâne ocupat pentru totdeauna`, async (say) => {
    const [, two] = [await commission(), await commission()];
    const links = await send(two!);
    for (const [index, link] of links.slice(0, signers).entries()) await sign(link.token, index + 1);
    await remove(two!);
    const [gone] = await deletedList();
    expect(gone).toMatchObject({ id: two, docNumber: 2, numberReleased: false, partiesSigned: Math.min(signers, links.length) });
    expect(await numberOf(await commission())).toBe(3);
    expect(await numberOf(await commission())).toBe(4);
    await restore(two!);
    expect(await numberOf(two!)).toBe(2);
    say("Numărul 2 nu se refolosește; următoarele contracte primesc 3 și 4.");
  });
}

works(AREA, "Restaurare cu numărul liber: contractul își reia numărul", async (say) => {
  const [, two] = [await commission(), await commission(), await commission()];
  await remove(two!);
  await restore(two!);
  expect(await row(two!)).toMatchObject({ doc_number: 2, doc_number_released: false });
  expect(await numberOf(await commission())).toBe(4);
  say("Contractul revine cu numărul 2; următorul primește 4.");
});

works(AREA, "Restaurare după ce numărul a fost refolosit: refuzată, cu numărul spus", async (say) => {
  const [, two] = [await commission(), await commission()];
  await remove(two!);
  const taker = await commission();
  expect(await numberOf(taker)).toBe(2);
  expect(await refusal(() => restore(two!))).toBe("Numărul 2 a fost folosit între timp la alt contract, de aceea contractul nu poate fi restaurat.");
  expect((await row(two!))["deleted_at"]).not.toBeNull();
  // Dacă și contractul care a luat numărul este șters, numărul redevine liber, iar primul se poate restaura.
  await remove(taker);
  await restore(two!);
  expect(await refusal(() => restore(taker))).toBe("Numărul 2 a fost folosit între timp la alt contract, de aceea contractul nu poate fi restaurat.");
  say("Numărul 2 a fost folosit între timp la alt contract, de aceea contractul nu poate fi restaurat.");
});

works(AREA, "Numărul de pornire schimbat în Setări: un număr eliberat mai mic decât pornirea nu se refolosește", async (say) => {
  const [, two] = [await commission(), await commission(), await commission()];
  expect(said(await direct(ADMIN_A).rpc("save_contract_number_series", { _kind: "commission", _series: "", _next_number: 100 }))).toBeNull();
  await remove(two!);
  const hundred = await commission();
  expect(await numberOf(hundred)).toBe(100);
  await remove(hundred);
  expect(await numberOf(await commission())).toBe(100); // eliberat și nu sub pornire: se refolosește
  expect(await numberOf(await commission())).toBe(101);
  await restore(two!); // numărul 2 a rămas liber
  expect(await numberOf(two!)).toBe(2);
  say("După pornirea 100: următoarele sunt 100 și 101; numărul 2 eliberat nu se refolosește.");
});

works(AREA, "Numărul eliberat nu mai ține loc la alegerea pornirii, iar pornirea trebuie să depășească numerele păstrate", async (say) => {
  const [, two, three] = [await commission(), await commission(), await commission()];
  await remove(three!);
  expect(said(await direct(ADMIN_A).rpc("save_contract_number_series", { _kind: "commission", _series: "", _next_number: 2 }))).toContain("mai mare decât 2");
  expect(said(await direct(ADMIN_A).rpc("save_contract_number_series", { _kind: "commission", _series: "", _next_number: 3 }))).toBeNull();
  expect(await numberOf(await commission())).toBe(3);
  void two;
  say("Pornirea 3 este acceptată după eliberarea numărului 3.");
});

works(AREA, "Două contracte create în același timp nu primesc același număr, nici când există un număr eliberat", async (say) => {
  const [, two] = [await commission(), await commission(), await commission()];
  await remove(two!);
  const request = await requestFor("commission");
  const made = await Promise.all([mustCreate(AGENT_A, request), mustCreate(AGENT_A, { ...request }), mustCreate(AGENT_A, { ...request })]);
  const numbers = (await Promise.all(made.map(numberOf))).sort((a, b) => (a ?? 0) - (b ?? 0));
  expect(numbers).toEqual([2, 4, 5]);
  say("Trei creări deodată: numerele 2, 4 și 5.");
});

works(AREA, "Serii și tipuri diferite: un număr eliberat se refolosește numai la același tip și în aceeași serie", async (say) => {
  const one = await commission();
  await remove(one);
  const viewing = await mustCreate(AGENT_A, await requestFor("viewing"));
  const exclusive = await mustCreate(AGENT_A, await requestFor("exclusive_representation"));
  expect([await numberOf(viewing), await numberOf(exclusive)]).toEqual([1, 1]); // fiecare tip are numerotarea lui
  expect((await row(one))["doc_number_released"]).toBe(true);
  expect(said(await direct(ADMIN_A).rpc("save_contract_number_series", { _kind: "commission", _series: "CM", _next_number: 5 }))).toBeNull();
  const inSeries = await commission();
  expect(await contract(inSeries)).toMatchObject({ doc_series: "CM", doc_number: 5 });
  await remove(inSeries);
  expect(await contract(await commission())).toMatchObject({ doc_series: "CM", doc_number: 5 });
  const taken = await commission();
  expect(await contract(taken)).toMatchObject({ doc_series: "CM", doc_number: 6 });
  expect(await refusal(() => restore(inSeries))).toBe("Numărul CM 5 a fost folosit între timp la alt contract, de aceea contractul nu poate fi restaurat.");
  await restore(one); // numărul 1 fără serie a rămas liber
  expect(await contract(one)).toMatchObject({ doc_series: "", doc_number: 1 });
  say("Numărul 1 fără serie nu este luat de vizionare, de reprezentare sau de seria CM.");
});

works(AREA, "Tipurile fără număr tipărit (închiriere, comodat) se șterg și se restaurează fără să atingă vreo numerotare", async (say) => {
  const rent = await mustCreate(AGENT_A, await requestFor("rent_agreement"));
  const loan = await mustCreate(AGENT_A, await requestFor("loan_for_use"));
  await remove(rent); await remove(loan);
  expect((await deletedList()).map((item) => ({ number: item.docNumber, released: item.numberReleased }))).toEqual([{ number: null, released: false }, { number: null, released: false }]);
  await restore(rent); await restore(loan);
  expect((await list(AGENT_A)).map((item) => item.id).sort()).toEqual([rent, loan].sort());
  say("Șterse și restaurate.");
});

/* ---------------- linkurile semnatarilor ---------------- */

works(AREA, "După ștergere, linkul de semnare nu mai funcționează: pagina, documentul și semnarea spun că documentul nu mai este disponibil", async (say) => {
  const contractId = await commission();
  const links = await send(contractId);
  await remove(contractId);
  for (const link of links) {
    expect((await openLink(link.token)).state).toBe("deleted");
    expect(await linkDocument(link.token)).toEqual({ url: null, error: GONE });
    expect(await refusal(() => sign(link.token))).toBe(GONE);
  }
  expect((await partiesOf(contractId)).every((party) => party.signed_at === null)).toBe(true);
  const { SIGN_REFUSALS } = await import("../sign-document");
  expect(SIGN_REFUSALS.deleted).toBe(GONE);
  say(GONE);
});

works(AREA, "O semnătură trimisă în același timp cu ștergerea: baza de date o refuză pe contractul șters, iar una intrată înainte păstrează numărul ocupat", async (say) => {
  const [first, second] = [await commission(), await commission()];
  const late = (await partiesOf(first))[0]!;
  await remove(first);
  // Semnătura care a trecut de verificările paginii, dar ajunge după ștergere: refuzată de baza de date.
  const answer = await db().admin.from("contract_parties").update({ signed_at: new Date().toISOString() }).eq("id", late.id).is("signed_at", null).select("id");
  expect(said(answer)).toContain(GONE);
  expect((await partiesOf(first)).every((party) => party.signed_at === null)).toBe(true);
  // Semnătura intrată înainte: ștergerea o numără și păstrează numărul.
  const links = await send(second);
  await sign(links[0]!.token);
  await remove(second);
  expect(await row(second)).toMatchObject({ doc_number_released: false });
  say("Refuzată după ștergere; cea intrată înainte ține numărul ocupat.");
});

works(AREA, "Linkul de citire al unei părți care a semnat nu mai merge după ștergere și merge din nou după restaurare, la fel și semnarea", async (say) => {
  const contractId = await commission();
  const links = await send(contractId);
  await sign(links[0]!.token);
  expect((await openLink(links[0]!.token)).state).toBe("signed");
  await remove(contractId);
  expect((await openLink(links[0]!.token)).state).toBe("deleted");
  expect((await linkDocument(links[0]!.token, "download")).error).toBe(GONE);
  expect((await openLink(links[1]!.token)).state).toBe("deleted");
  await restore(contractId);
  expect((await openLink(links[0]!.token)).state).toBe("signed");
  expect((await linkDocument(links[0]!.token)).url).toBeTruthy();
  expect((await openLink(links[1]!.token)).state).toBe("ready");
  await sign(links[1]!.token, 2);
  expect((await partiesOf(contractId)).filter((party) => party.signed_at).length).toBe(2);
  say("După restaurare, linkul de citire și cel de semnare funcționează din nou.");
});

/* ---------------- unde nu mai apare ---------------- */

works(AREA, "Contractul șters dispare din listă, din căutare, din fișa proprietății și a contactului, iar fișa lui spune „Contract șters”", async (say) => {
  const kept = await mustCreate(AGENT_A, await requestFor("commission", { propertyId: P2 }));
  const contractId = await commission();
  await db().pg.query("update contracts set contact_id = $2 where id = $1", [contractId, C_ANA]);
  const title = String((await row(contractId))["title"]);
  for (const filters of [{}, { search: title.slice(0, 12) }, { propertyId: P1 }, { contactId: C_ANA }, { kind: "commission" }, { status: "draft" }]) {
    expect((await list(AGENT_A, filters)).map((item) => item.id), JSON.stringify(filters)).toContain(contractId);
  }
  await remove(contractId);
  for (const who of [AGENT_A, ADMIN_A]) {
    for (const filters of [{}, { search: title.slice(0, 12) }, { propertyId: P1 }, { contactId: C_ANA }, { kind: "commission" }, { status: "draft" }]) {
      expect((await list(who, filters)).map((item) => item.id), `${who} ${JSON.stringify(filters)}`).not.toContain(contractId);
    }
    expect(await refusal(() => detail(contractId, who)), who).toBe("Contract șters");
  }
  expect((await list(AGENT_A)).map((item) => item.id)).toEqual([kept]);
  expect(await refusal(() => detail(contractId, COLLEAGUE_A))).toBe("Contract șters"); // colegul din agenție află doar că a fost șters
  expect(await refusal(() => detail(contractId, AGENT_B))).toBe("Contractul nu există sau nu ai acces la el."); // altă agenție nu află nimic
  say("Contract șters");
});

works(AREA, "Operațiile existente pe un contract șters sunt refuzate: editare, PDF, trimitere la semnat, anulare, cerere de ștergere", async (say) => {
  const contractId = await commission();
  await remove(contractId);
  const { cancel, editBody, regeneratePdf } = await import("./life");
  expect(await refusal(() => cancel(contractId))).toBe("Contract șters");
  const saved = await contract(contractId);
  expect(await refusal(() => editBody(contractId, `${saved.body}\nUn rând în plus.`, saved.title))).toBe("Contract șters");
  expect(await refusal(() => regeneratePdf(contractId))).toBe("Contract șters");
  expect(await refusal(() => send(contractId))).toBe("Contract șters");
  expect(await refusal(() => ask(contractId))).toBe("Contractul nu a fost găsit.");
  expect((await row(contractId))["status"]).toBe("draft");
  say("Contract șters");
});

works(AREA, "Aplicația de telefon: contractul șters dispare din listă, iar fișa, documentul, trimiterea, anularea și comisionul din contract nu dau eroare de server", async (say) => {
  const contractId = await commission();
  const phone = await import("@/lib/mobile-contracts.server");
  const mine = direct(AGENT_A) as never;
  expect((await phone.mobileContracts(mine, AGENT_A, {})).contracts.map((item: { id: string }) => item.id)).toEqual([contractId]);
  await remove(contractId);
  expect((await phone.mobileContracts(mine, AGENT_A, {})).contracts).toEqual([]);
  expect((await phone.mobileContracts(direct(ADMIN_A) as never, ADMIN_A, {})).contracts).toEqual([]);
  const refused = async (run: () => Promise<unknown>) => { try { await run(); return null; } catch (error) { return { status: (error as { status?: number }).status, message: (error as Error).message }; } };
  for (const run of [
    () => phone.mobileContract(mine, AGENT_A, contractId), () => phone.mobileContractDocument(mine, AGENT_A, contractId),
    () => phone.mobileContractCancel(mine, AGENT_A, contractId), () => phone.mobileContractSend(mine, AGENT_A, contractId, []),
    () => phone.mobileContractReview(mine, AGENT_A, contractId, true),
  ]) expect(await refused(run)).toEqual({ status: 404, message: "Contract șters" });
  // „Adaugă comision” pornit dintr-un contract șters: formularul vine gol, fără eroare.
  const { mobileCommissionForm } = await import("@/lib/mobile-results.server");
  const form = await mobileCommissionForm(mine, AGENT_A, { contractId });
  expect(form).toBeTruthy();
  expect((await direct(AGENT_A).rpc("contract_is_deleted", { _contract_id: contractId })).data).toBe(true);
  say("Contract șters (404), fără erori de server.");
});
