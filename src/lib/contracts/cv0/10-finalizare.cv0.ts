// CV0 · 10 — CR4: ultima semnătură finalizează sigur contractul. PDF-ul final care eșuează (o dată, de mai multe
// ori, definitiv) și reluarea lui, semnături simultane, semnare simultană cu anularea, anularea unui contract semnat
// (site și telefon), contracte rămase blocate dinainte și datele agenției păstrate pe contract.
import { beforeEach, expect } from "vitest";
import { FINAL_PDF_ATTEMPTS } from "../finalize.server";
import { cancel, linkDocument, openLink, refusal, regeneratePdf, send, sign } from "./life";
import { cv0, db } from "./state";
import { ADMIN_A, AGENT_A, ORG_A, actAs, contract, flat, mustCreate, partiesOf, pdfOf, pdfText, requestFor, seed, useWorld, works } from "./world";

useWorld("10-finalizare");
beforeEach(seed);
const AREA = "10 Finalizarea după ultima semnătură";
const PENDING = "Contractul este semnat. PDF-ul final se pregătește.";
const SIGNED_NO_CANCEL = "Contractul este semnat de toate părțile și nu mai poate fi anulat.";

const audits = async (action: string, contractId: string) =>
  (await db().sql<{ new_values: Record<string, unknown> | null }>("select new_values from audit_logs where action = $1 and entity_id = $2 order by created_at", [action, contractId])).map((row) => row.new_values);
const notices = async (title: string) => (await db().sql("select 1 from notifications where title = $1", [title])).length;
const finalFiles = async (contractId: string) => (await db().sql("select 1 from contract_documents where contract_id = $1 and kind = 'signed'", [contractId])).length;
const stored = (path: string | null) => flat(pdfText(db().storage.files.get(`contract-documents/${path}`)!));
/** Următoarele `count` încercări de a salva un PDF eșuează; `Infinity` = toate. */
function failPdf(count: number) {
  let left = count;
  const seen = { tries: 0 };
  db().storage.failUpload = (_bucket, path) => {
    if (!path.endsWith(".pdf")) return null;
    seen.tries += 1;
    if (left <= 0) return null;
    left -= 1;
    return "Spațiul de fișiere nu răspunde.";
  };
  return seen;
}
const site = async () => (await import("@/lib/contracts.functions")) as unknown as Record<string, (input: { data: unknown }) => Promise<never>>;
const phone = async () => import("@/lib/mobile-contracts.server");
const refusedBy = async (run: () => Promise<unknown>) => { try { await run(); return null; } catch (error) { return { status: (error as { status?: number }).status ?? 500, message: (error as Error).message }; } };
type Detail = { contract: { status: string; finalPending: boolean }; documents: { kind: string; path: string }[] };
async function openOnSite(contractId: string, userId = AGENT_A) {
  actAs(userId);
  return ((await site())["getContract"] as unknown as (input: { data: unknown }) => Promise<Detail>)({ data: { id: contractId } });
}
async function openOnPhone(contractId: string) {
  const { supabase } = actAs(AGENT_A);
  return (await phone()).mobileContract(supabase, AGENT_A, contractId) as Promise<{ status: string; statusLabel: string; canCancel: boolean }>;
}
/** Tot ce trebuie să fie adevărat o singură dată după finalizare, oricâte reluări ar urma. */
async function expectFinalOnce(contractId: string, options: { emails?: number; signatures?: number } = {}) {
  const row = await contract(contractId);
  const parties = await partiesOf(contractId);
  expect(row.status).toBe("signed");
  expect(row.signed_at).toBeTruthy();
  expect(row.signed_document_path).toBeTruthy();
  // La comision, clientul semnează și primirea notei GDPR.
  const receipts = row.kind === "commission" ? parties.filter((party) => party.role !== "agent").length : 0;
  expect(stored(row.signed_document_path).match(/Semnat electronic olograf/g)).toHaveLength(options.signatures ?? parties.length + receipts);
  expect(cv0.finalEmails).toHaveLength(options.emails ?? parties.length);
  expect(new Set(cv0.finalEmails.map((mail) => mail.key)).size).toBe(cv0.finalEmails.length);
  expect(await audits("contract.final_email", contractId)).toHaveLength(parties.length);
  expect(await audits("contract.signed_by_all", contractId)).toHaveLength(1);
  expect(await audits("contract.signed_by_party", contractId)).toHaveLength(parties.length);
  expect(await notices("Document semnat de toate părțile")).toBe(1);
  expect(await finalFiles(contractId)).toBe(1);
  return row;
}
/** Contract de comision la care mai lipsește doar ultima semnătură. */
async function beforeLastSignature() {
  const id = await mustCreate(AGENT_A, await requestFor("commission"));
  const links = await send(id);
  await sign(links[0]!.token);
  return { id, links, last: links[1]!.token };
}

/* ---------------- PDF-ul final eșuează, apoi reușește ---------------- */

for (const failures of [1, 2]) {
  works(AREA, `PDF-ul final eșuează ${failures === 1 ? "o dată" : "de două ori"} după ultima semnătură: se reîncearcă pe loc și contractul se finalizează`, async (say) => {
    const { id, last } = await beforeLastSignature();
    const seen = failPdf(failures);
    expect(await sign(last, 2)).toEqual({ allSigned: true });
    expect(seen.tries).toBe(failures + 1);
    await expectFinalOnce(id);
    expect((await openOnSite(id)).contract.finalPending).toBe(false);
    await expectFinalOnce(id);
    say(`Semnatarul vede confirmarea; documentul final iese la încercarea ${failures + 1}.`);
  });
}

works(AREA, "PDF-ul final eșuează definitiv după ultima semnătură: contractul este „semnat”, semnatarul vede confirmarea, fișa spune că PDF-ul final se pregătește", async (say) => {
  const { id, links, last } = await beforeLastSignature();
  const seen = failPdf(Infinity);
  expect(await sign(last, 2)).toEqual({ allSigned: true });
  expect(seen.tries).toBe(FINAL_PDF_ATTEMPTS);
  const row = await contract(id);
  expect(row.status).toBe("signed");
  expect(row.signed_at).toBeTruthy();
  expect(row.signed_document_path).toBeNull();
  expect((await partiesOf(id)).every((party) => party.signed_at)).toBe(true);
  // Nimic nu pleacă înainte de documentul final; agentul este anunțat o singură dată că au semnat toți.
  expect(cv0.finalEmails).toEqual([]);
  expect(await audits("contract.final_email", id)).toEqual([]);
  expect(await notices("Document semnat de toate părțile")).toBe(1);
  expect(await audits("contract.signed_by_party", id)).toHaveLength(2);
  // Site: fișa o spune, „PDF” o spune, iar documentul de dinaintea ultimei semnături nu se dă drept final.
  const detail = await openOnSite(id);
  expect(detail.contract).toMatchObject({ status: "signed", finalPending: true });
  expect(detail.documents.filter((document) => document.kind === "signed")).toEqual([]);
  expect(await refusal(() => regeneratePdf(id))).toBe(PENDING);
  const draft = detail.documents.find((document) => document.kind === "draft")!;
  expect(await refusal(async () => ((await site())["contractDocumentUrl"] as (input: { data: unknown }) => Promise<unknown>)({ data: { id, path: draft.path } }))).toBe(PENDING);
  // Telefon: aceeași propoziție pe fișă și la deschiderea documentului.
  expect(await openOnPhone(id)).toMatchObject({ status: "signed", statusLabel: PENDING, canCancel: false });
  const { supabase } = actAs(AGENT_A);
  expect(await refusedBy(async () => (await phone()).mobileContractDocument(supabase, AGENT_A, id))).toEqual({ status: 409, message: PENDING });
  // Semnatarul: confirmarea, fără un document care nu are toate semnăturile.
  expect(await openLink(links[0]!.token)).toMatchObject({ state: "signed", hasDocument: false, final: false, pendingSignatures: false });
  expect((await linkDocument(last)).url).toBeNull();
  expect(await refusal(() => sign(last, 2))).toBe("Linkul a fost deja folosit.");
  expect(cv0.finalEmails).toEqual([]);
  expect(await notices("Document semnat de toate părțile")).toBe(1);
  say(PENDING);
});

const RESUMES: [string, (id: string, links: { token: string }[]) => Promise<unknown>][] = [
  ["deschiderea contractului pe site", (id) => openOnSite(id)],
  ["deschiderea contractului pe telefon", (id) => openOnPhone(id)],
  ["deschiderea linkului de citire de către un semnatar", (_id, links) => openLink(links[0]!.token)],
  ["descărcarea PDF-ului de către un semnatar", (_id, links) => linkDocument(links[1]!.token, "download")],
  ["descărcarea PDF-ului de pe site", async (id) => {
    const draft = (await db().sql<{ storage_path: string }>("select storage_path from contract_documents where contract_id = $1 and kind = 'draft' limit 1", [id]))[0]!;
    actAs(AGENT_A);
    return ((await site())["contractDocumentUrl"] as (input: { data: unknown }) => Promise<unknown>)({ data: { id, path: draft.storage_path } });
  }],
  ["descărcarea PDF-ului de pe telefon", async (id) => { const { supabase } = actAs(AGENT_A); return (await phone()).mobileContractDocument(supabase, AGENT_A, id); }],
  ["butonul „PDF” de pe site", (id) => regeneratePdf(id)],
];
for (const [name, resume] of RESUMES) {
  works(AREA, `Finalizarea rămasă în așteptare se reia la ${name}: document final, emailuri, notificare și jurnal o singură dată`, async (say) => {
    const { id, links, last } = await beforeLastSignature();
    failPdf(Infinity);
    await sign(last, 2);
    // Încă nu merge: reluarea nu strică nimic și nu trimite nimic.
    await refusal(() => resume(id, links));
    expect((await contract(id)).signed_document_path).toBeNull();
    expect(cv0.finalEmails).toEqual([]);
    db().storage.failUpload = null;
    const answer = await resume(id, links);
    const row = await expectFinalOnce(id);
    // Documentul oferit este cel final.
    if (answer && typeof answer === "object" && "url" in answer) expect(String((answer as { url: string }).url)).toContain(row.signed_document_path!);
    // Toate reluările la un loc, de două ori: nimic nu se dublează.
    for (let round = 0; round < 2; round += 1) for (const [, again] of RESUMES) await again(id, links);
    await expectFinalOnce(id);
    expect(await openLink(links[0]!.token)).toMatchObject({ state: "signed", hasDocument: true, final: true });
    expect((await openOnSite(id)).contract.finalPending).toBe(false);
    say("După reluare: „semnat”, document final cu ambele semnături, 2 emailuri, o notificare.");
  });
}

works(AREA, "Imaginea unei semnături nu poate fi citită la generarea documentului final: nu iese un document fără semnătură", async (say) => {
  const { id, last } = await beforeLastSignature();
  db().storage.failDownload = (_bucket, path) => path.includes("/signatures/");
  expect(await sign(last, 2)).toEqual({ allSigned: true });
  const row = await contract(id);
  expect(row.status).toBe("signed");
  expect(row.signed_document_path).toBeNull();
  expect(cv0.finalEmails).toEqual([]);
  db().storage.failDownload = null;
  await openOnSite(id);
  await expectFinalOnce(id);
  say(PENDING);
});

works(AREA, "Emailul final eșuează după ce documentul final există: contractul rămâne finalizat, iar reluările nu mai trimit nimic", async (say) => {
  const { id, last } = await beforeLastSignature();
  cv0.finalEmailAnswer = () => { throw new Error("serviciul de email nu răspunde"); };
  expect(await sign(last, 2)).toEqual({ allSigned: true });
  cv0.finalEmailAnswer = () => ({ sent: true });
  const row = await contract(id);
  expect(row.status).toBe("signed");
  expect(row.signed_document_path).toBeTruthy();
  expect((await audits("contract.final_email", id)).map((values) => values?.["outcome"])).toEqual(["failed", "failed"]);
  await openOnSite(id); await openOnPhone(id);
  expect(cv0.finalEmails).toEqual([]);
  expect(await audits("contract.final_email", id)).toHaveLength(2);
  say("Semnatarul vede confirmarea; eșecul emailului rămâne în jurnal.");
});

/* ---------------- în același timp ---------------- */

for (const persons of [1, 2] as const) {
  works(AREA, `${persons * 2} semnături trimise în același timp: „semnat”, documentul final le are pe toate, emailul final pleacă o singură dată`, async (say) => {
    const id = await mustCreate(AGENT_A, await requestFor("rent_agreement", { persons }));
    const links = await send(id);
    const answers = await Promise.all(links.map((link, index) => sign(link.token, index + 1)));
    expect(answers.some((answer) => (answer as unknown as { allSigned: boolean }).allSigned)).toBe(true);
    await expectFinalOnce(id);
    expect(await notices("Document semnat de toate părțile")).toBe(1);
    say(`${links.length} emailuri, o notificare „semnat de toate părțile”, un singur document final.`);
  });
}

works(AREA, "Aceeași semnătură trimisă de două ori în același timp: o singură semnătură, a doua cerere este refuzată", async (say) => {
  const { id, last } = await beforeLastSignature();
  const answers = await Promise.all([refusal(() => sign(last, 2)), refusal(() => sign(last, 2))]);
  expect(answers.filter((answer) => answer === null)).toHaveLength(1);
  expect(answers.find((answer) => answer !== null)).toBe("Linkul a fost deja folosit.");
  await expectFinalOnce(id);
  say("Linkul a fost deja folosit.");
});

works(AREA, "Ultima semnătură trimisă în același timp cu anularea: fie semnat și neanulat, fie anulat și nefinalizat, niciodată amândouă", async (say) => {
  const outcomes = new Set<string>();
  for (const order of ["sign-first", "cancel-first"] as const) {
    await seed();
    cv0.finalEmails.length = 0;
    const { id, last } = await beforeLastSignature();
    const [signed, cancelled] = order === "sign-first"
      ? await Promise.all([refusal(() => sign(last, 2)), refusal(() => cancel(id))])
      : (await Promise.all([refusal(() => cancel(id)), refusal(() => sign(last, 2))])).reverse() as [string | null, string | null];
    const row = await contract(id);
    outcomes.add(row.status);
    if (row.status === "signed") {
      expect(signed).toBeNull();
      expect(cancelled).toBe(SIGNED_NO_CANCEL);
      await expectFinalOnce(id);
      expect(await audits("contract.cancelled", id)).toEqual([]);
    } else {
      expect(row.status).toBe("cancelled");
      expect(cancelled).toBeNull();
      expect(["Documentul a fost anulat.", "Link invalid."]).toContain(signed);
      expect(row.signed_document_path).toBeNull();
      expect(row.signed_at).toBeNull();
      expect(cv0.finalEmails).toEqual([]);
      expect(await notices("Document semnat de toate părțile")).toBe(0);
      expect(await audits("contract.cancelled", id)).toHaveLength(1);
      // Reluările nu readuc la viață un contract anulat.
      await openOnSite(id);
      expect((await contract(id)).status).toBe("cancelled");
      expect(cv0.finalEmails).toEqual([]);
    }
  }
  say(`Stări finale văzute: ${[...outcomes].join(", ")}.`);
});

works(AREA, "Trimiterea la semnat în același timp cu anularea: contractul rămâne anulat, fără linkuri active", async (say) => {
  const id = await mustCreate(AGENT_A, await requestFor("commission"));
  const [sent, cancelled] = await Promise.all([refusal(() => send(id)), refusal(() => cancel(id))]);
  expect(cancelled).toBeNull();
  expect((await contract(id)).status).toBe("cancelled");
  expect(await db().sql("select 1 from contract_signature_tokens where contract_id = $1", [id])).toEqual([]);
  expect([null, "Contractul este anulat."]).toContain(sent);
  say("Contractul este anulat.");
});

/* ---------------- anulare ---------------- */

works(AREA, "Anularea unui contract semnat de toate părțile, pe site și pe telefon: refuz cu același mesaj, linkurile de citire rămân", async (say) => {
  const id = await mustCreate(AGENT_A, await requestFor("commission"));
  for (const link of await send(id)) await sign(link.token);
  const readToken = new URL(String(cv0.finalEmails[0]!.data["url"])).searchParams.get("t")!;
  expect(await refusal(() => cancel(id))).toBe(SIGNED_NO_CANCEL);
  const { supabase } = actAs(AGENT_A);
  expect(await refusedBy(async () => (await phone()).mobileContractCancel(supabase, AGENT_A, id))).toEqual({ status: 409, message: SIGNED_NO_CANCEL });
  // Și direct la funcția comună, fără verificarea de pe telefon.
  const { cancelContractCore } = await import("../core.server");
  expect(await refusal(() => cancelContractCore(actAs(ADMIN_A), id))).toBe(SIGNED_NO_CANCEL);
  expect((await contract(id)).status).toBe("signed");
  expect(await openLink(readToken)).toMatchObject({ state: "signed", final: true });
  expect(await audits("contract.cancelled", id)).toEqual([]);
  say(SIGNED_NO_CANCEL);
});

works(AREA, "Anularea când au semnat toți, dar documentul final încă lipsește: refuzată la fel", async (say) => {
  const { id, last } = await beforeLastSignature();
  failPdf(Infinity);
  await sign(last, 2);
  expect(await refusal(() => cancel(id))).toBe(SIGNED_NO_CANCEL);
  expect((await contract(id)).status).toBe("signed");
  say(SIGNED_NO_CANCEL);
});

works(AREA, "Contractul anulat: nu se anulează a doua oară, nu se trimite la semnat și nu se semnează; două anulări simultane dau o singură anulare", async (say) => {
  const id = await mustCreate(AGENT_A, await requestFor("commission"));
  const links = await send(id);
  const both = await Promise.all([refusal(() => cancel(id)), refusal(() => cancel(id, ADMIN_A))]);
  expect(both.filter((answer) => answer === null)).toHaveLength(1);
  expect(both.find((answer) => answer !== null)).toBe("Contractul este deja anulat.");
  expect(await audits("contract.cancelled", id)).toHaveLength(1);
  expect(await refusal(() => cancel(id))).toBe("Contractul este deja anulat.");
  const { supabase } = actAs(AGENT_A);
  expect(await refusedBy(async () => (await phone()).mobileContractCancel(supabase, AGENT_A, id))).toEqual({ status: 409, message: "Contractul este deja anulat." });
  expect(await refusal(() => send(id))).toBe("Contractul este anulat.");
  expect(await refusal(() => sign(links[0]!.token))).toBe("Link invalid.");
  expect(await audits("contract.cancelled", id)).toHaveLength(1);
  say("Contractul este deja anulat.");
});

works(AREA, "Starea se schimbă între citire și scriere: anularea nu se scrie peste o stare nouă", async (say) => {
  const id = await mustCreate(AGENT_A, await requestFor("commission"));
  await send(id);
  // Un declanșator de probă schimbă starea chiar înaintea scrierii, ca o altă cerere ajunsă între timp.
  await db().pg.exec(`
    create or replace function public.cv0_race() returns trigger language plpgsql as $$
    begin if new.status = 'cancelled' and old.status = 'pending_signature' then return null; end if; return new; end $$;
    create trigger contracts_zz_cv0_race before update on public.contracts for each row execute function public.cv0_race();`);
  try {
    expect(await refusal(() => cancel(id))).toBe("Starea contractului s-a schimbat între timp. Reîncarcă pagina și încearcă din nou.");
  } finally {
    await db().pg.exec("drop trigger contracts_zz_cv0_race on public.contracts; drop function public.cv0_race();");
  }
  expect((await contract(id)).status).toBe("pending_signature");
  expect(await db().sql("select 1 from contract_signature_tokens where contract_id = $1", [id])).toHaveLength(2);
  expect(await audits("contract.cancelled", id)).toEqual([]);
  say("Starea contractului s-a schimbat între timp. Reîncarcă pagina și încearcă din nou.");
});

/* ---------------- contracte rămase blocate dinainte ---------------- */

works(AREA, "Contract rămas „semnat parțial” deși au semnat toți (dinaintea reparației): se finalizează la prima deschidere", async (say) => {
  const { id, last } = await beforeLastSignature();
  await sign(last, 2);
  // Starea lăsată de codul vechi: toți au semnat, contractul nu este „semnat” și nu are document final.
  await db().pg.query("update contracts set status = 'partially_signed', signed_at = null, signed_document_path = null where id = $1", [id]);
  await db().pg.query("delete from contract_documents where contract_id = $1 and kind = 'signed'", [id]);
  await db().pg.exec("delete from audit_logs where action in ('contract.final_email', 'contract.signed_by_all'); delete from notifications where title = 'Document semnat de toate părțile';");
  cv0.finalEmails.length = 0;
  const detail = await openOnSite(id);
  expect(detail.contract).toMatchObject({ status: "signed", finalPending: false });
  await expectFinalOnce(id);
  say("La deschidere contractul devine „semnat”, cu document final și emailuri.");
});

works(AREA, "Contract blocat la care toți au semnat înainte de 27 decembrie 2026: se finalizează, dar nu pleacă emailuri", async (say) => {
  const { id, last } = await beforeLastSignature();
  await sign(last, 2);
  await db().pg.query("update contracts set status = 'partially_signed', signed_at = null, signed_document_path = null where id = $1", [id]);
  await db().pg.query("update contract_parties set signed_at = '2026-12-20T10:00:00Z' where contract_id = $1", [id]);
  cv0.finalEmails.length = 0;
  await openOnSite(id);
  const row = await contract(id);
  expect(row.status).toBe("signed");
  expect(row.signed_document_path).toBeTruthy();
  expect(cv0.finalEmails).toEqual([]);
  say("„Semnat”, cu document final; fără emailuri pentru semnări mai vechi.");
});

/* ---------------- datele agenției păstrate pe contract ---------------- */

const MOVE = "update organizations set legal_name = 'ALT NUME FICTIV IMOBILIARE SRL', registered_address = 'Sector 2, Str. Mutată nr. 99', name = 'Alt Nume Fictiv', cui = 'RO11111111', phone = '0700 111 111', email = 'alt@exemplu.test' where id = $1";
const head = (text: string) => flat(text).slice(0, 200);

works(AREA, "Contractul nou păstrează la creare toate datele agenției tipărite", async (say) => {
  const row = await contract(await mustCreate(AGENT_A, await requestFor("commission")));
  expect(row.data["agency"]).toMatchObject({
    name: "Agenția Fictivă Nord", legalName: "AGENTIA FICTIVA NORD IMOBILIARE SRL", cui: expect.stringMatching(/^RO\d+$/), registry: "J40/9999/2020",
    address: "București, Sector 3, Str. Sediului, nr. 10, Bl. A1", phone: "0700 000 900", email: "contact@agentie-fictiva.test", website: null,
    legalRepresentative: "Maria Inventată", legalRepresentativeTitle: "administrator", snapshotAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT/),
  });
  say("Denumire, CUI, Registrul Comerțului, sediu, telefon, email, site, reprezentant legal și calitate.");
});

works(AREA, "Datele agenției schimbate după creare nu schimbă documentul semnat parțial și nici documentul final", async (say) => {
  const id = await mustCreate(AGENT_A, await requestFor("commission"));
  const links = await send(id);
  await db().pg.query(MOVE, [ORG_A]);
  await sign(links[0]!.token);
  const partial = stored((await contract(id)).document_path);
  await sign(links[1]!.token, 2);
  const final = stored((await contract(id)).signed_document_path);
  for (const text of [partial, final]) {
    expect(text.slice(0, 200)).toContain("AGENTIA FICTIVA NORD IMOBILIARE SRL");
    expect(text).not.toMatch(/ALT NUME|Alt Nume|Mutată|RO11111111|0700 111 111|alt@exemplu\.test/);
  }
  say("Antetul și subsolul rămân cele de la creare, în ambele documente.");
});

works(AREA, "Ciornă veche, fără date păstrate: PDF-ul folosește datele de azi ale agenției și nu le păstrează", async (say) => {
  const id = await mustCreate(AGENT_A, await requestFor("rent_agreement"));
  await db().pg.query("update contracts set data = data #- '{agency,snapshotAt}' where id = $1", [id]);
  await db().pg.query(MOVE, [ORG_A]);
  expect(head((await pdfOf(id)).text)).toContain("ALT NUME FICTIV IMOBILIARE SRL");
  expect((await contract(id)).data["agency"]).not.toHaveProperty("snapshotAt");
  say("Ciorna veche arată datele de azi.");
});

works(AREA, "Contract vechi trimis deja la semnat, fără date păstrate: le păstrează pe cele de azi la prima regenerare, iar următoarele nu mai diferă", async (say) => {
  const id = await mustCreate(AGENT_A, await requestFor("rent_agreement"));
  await send(id);
  await db().pg.query("update contracts set data = data #- '{agency,snapshotAt}' where id = $1", [id]);
  await db().pg.query(MOVE, [ORG_A]);
  const first = head((await pdfOf(id)).text);
  expect(first).toContain("ALT NUME FICTIV IMOBILIARE SRL");
  expect((await contract(id)).data["agency"]).toMatchObject({ legalName: "ALT NUME FICTIV IMOBILIARE SRL", snapshotAt: expect.any(String) });
  await db().pg.query("update organizations set legal_name = 'A TREIA DENUMIRE FICTIVA SRL', registered_address = 'Str. A Treia nr. 3' where id = $1", [ORG_A]);
  const second = head((await pdfOf(id)).text);
  expect(second).toContain("ALT NUME FICTIV IMOBILIARE SRL");
  expect(second).not.toContain("A TREIA");
  say("Prima regenerare păstrează datele; a doua arată aceleași date.");
});
