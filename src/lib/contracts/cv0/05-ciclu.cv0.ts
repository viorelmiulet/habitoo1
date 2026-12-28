// CV0 · 5 — ciclul de viață: ciornă, editare, inventar, trimitere la semnat (link și pe loc), semnare parțială,
// link expirat, link nou, ultima semnătură, eșec la PDF-ul final și reluarea lui, anulare, emailul final.
import { afterEach, beforeEach, expect, vi } from "vitest";
import { cancel, editBody, editInventory, linkDocument, openLink, refusal, regeneratePdf, reviewTranslation, send, sign } from "./life";
import { cv0, db } from "./state";
import { ADMIN_A, AGENT_A, COLLEAGUE_A, actAs, contract, defect, flat, mustCreate, partiesOf, pdfText, requestFor, seed, useWorld, works } from "./world";

useWorld("05-ciclu");
beforeEach(seed);
afterEach(() => { vi.useRealTimers(); });
const AREA = "5 Ciclul de viață";
const audits = (action: string, contractId: string) =>
  db().sql<{ new_values: Record<string, unknown> }>("select new_values from audit_logs where action = $1 and entity_id = $2 order by created_at", [action, contractId]);
const stored = (path: string | null) => flat(pdfText(db().storage.files.get(`contract-documents/${path}`)!));

/* ---------------- ciornă și editare ---------------- */

works(AREA, "Ciorna: creată ca „ciornă”, o vede agentul care a creat-o și administratorul, nu și un coleg", async (say) => {
  const id = await mustCreate(AGENT_A, await requestFor("commission"));
  expect((await contract(id)).status).toBe("draft");
  const { getContract } = (await import("@/lib/contracts.functions")) as unknown as { getContract: (input: { data: unknown }) => Promise<{ contract: { id: string } }> };
  actAs(ADMIN_A);
  expect((await getContract({ data: { id } })).contract.id).toBe(id);
  actAs(COLLEAGUE_A);
  expect(await refusal(() => getContract({ data: { id } }))).toBe("Contractul nu există sau nu ai acces la el.");
  say("Coleg: „Contractul nu există sau nu ai acces la el.”");
});

works(AREA, "Editarea textului în ciornă: textul nou apare în PDF", async (say) => {
  const id = await mustCreate(AGENT_A, await requestFor("commission"));
  const row = await contract(id);
  await editBody(id, `${row.body}\n\n9.9. Clauză adăugată de agent: cheile se predau la semnare.`, row.title);
  const { renderAndStorePdf } = await import("@/lib/contracts.functions");
  const made = await renderAndStorePdf(id, AGENT_A);
  expect(stored(made.path)).toContain("Clauză adăugată de agent: cheile se predau la semnare.");
  say("Salvat; clauza apare în PDF.");
});

works(AREA, "Editarea textului unui contract bilingv: se retraduce doar paragraful schimbat, iar bifa de verificare se anulează", async (say) => {
  const id = await mustCreate(AGENT_A, await requestFor("commission", { language: "en" }));
  await reviewTranslation(id);
  expect((await contract(id)).data["translationReview"]).toBeTruthy();
  const row = await contract(id);
  const before = cv0.ai.calls.length;
  await editBody(id, row.body.replace("4.1. Pentru serviciile prestate", "4.1. Pentru serviciile prestate integral"), row.title);
  const after = await contract(id);
  expect(after.data["translationReview"]).toBeUndefined();
  expect(cv0.ai.calls.length - before).toBe(1);
  expect(await refusal(() => send(id))).toBe("Contractul este bilingv și traducerea nu a fost verificată. Bifează „Am verificat traducerea” înainte de a-l trimite la semnat.");
  say("După editare: „Contractul este bilingv și traducerea nu a fost verificată. Bifează „Am verificat traducerea” înainte de a-l trimite la semnat.”");
});

works(AREA, "Inventarul în ciornă: obiectele schimbate apar în PDF", async (say) => {
  const id = await mustCreate(AGENT_A, await requestFor("rent_agreement"));
  await editInventory(id, [{ name: "Mașină de spălat", quantity: 1, condition: "Nou", notes: "în garanție" }, { name: "Scaune", quantity: 4, condition: "Buna", notes: "" }]);
  const { renderAndStorePdf } = await import("@/lib/contracts.functions");
  const text = stored((await renderAndStorePdf(id, AGENT_A)).path);
  expect(text).toContain("Mașină de spălat 1 Nou în garanție");
  expect(text).toContain("Total articole inventariate: 2");
  expect(text).not.toContain("Frigider");
  say("Salvat; inventarul nou apare în PDF.");
});

works(AREA, "Inventar pe un contract fără anexă de inventar: refuz cu mesaj", async (say) => {
  const id = await mustCreate(AGENT_A, await requestFor("rent_agreement", { overrides: { includeInventory: false, inventory: undefined } }));
  expect(await refusal(() => editInventory(id, [{ name: "Scaun", quantity: 1, condition: "Buna", notes: "" }]))).toBe("Acest document nu include o anexă de inventar.");
  say("Acest document nu include o anexă de inventar.");
});

/* ---------------- trimitere la semnat ---------------- */

works(AREA, "Trimitere la semnat prin link: fiecare parte cu email primește un email, contractul devine „în așteptarea semnăturii”", async (say) => {
  const id = await mustCreate(AGENT_A, await requestFor("rent_agreement"));
  const links = await send(id);
  expect(links).toHaveLength(2);
  expect(cv0.signEmails.map((mail) => mail.to).sort()).toEqual(["persoana1@exemplu.test", "persoana2@exemplu.test"]);
  expect(cv0.signEmails[0]!.subject).toContain("Semnează documentul: Contract de închiriere");
  expect((await contract(id)).status).toBe("pending_signature");
  const view = await openLink(links[0]!.token);
  expect(view).toMatchObject({ state: "ready", hasDocument: true, final: false, pendingSignatures: true, finalByEmail: true });
  expect((await linkDocument(links[0]!.token)).url).toBeTruthy();
  say("2 emailuri (simulate), stare „în așteptarea semnăturii”; semnatarul vede documentul înainte de a semna.");
});

works(AREA, "Trimitere la semnat pentru o parte fără email: nu pleacă email, agentul primește linkul de copiat", async (say) => {
  const id = await mustCreate(AGENT_A, await requestFor("commission", { first: { email: undefined } }));
  const links = await send(id);
  const client = links.find((link) => link.fullName === "Ana-Maria Exemplu")!;
  expect(client.email).toBeNull();
  expect(cv0.signEmails.map((mail) => mail.to)).toEqual(["agent@agentie-fictiva.test"]);
  expect((await openLink(client.token)).finalByEmail).toBe(false);
  say("Linkul se întoarce agentului; niciun email pentru partea fără adresă.");
});

works(AREA, "„Semnează pe loc”: se creează linkurile, dar nu pleacă niciun email", async (say) => {
  const id = await mustCreate(AGENT_A, await requestFor("rent_agreement"));
  const links = await send(id, { inPerson: true });
  expect(links).toHaveLength(2);
  expect(cv0.signEmails).toEqual([]);
  await sign(links[0]!.token);
  expect((await contract(id)).status).toBe("partially_signed");
  say("Niciun email; semnătura se pune pe loc.");
});

works(AREA, "Contract bilingv fără bifa „Am verificat traducerea”: nu pleacă la semnat", async (say) => {
  const id = await mustCreate(AGENT_A, await requestFor("rent_agreement", { language: "fr" }));
  expect(await refusal(() => send(id))).toBe("Contractul este bilingv și traducerea nu a fost verificată. Bifează „Am verificat traducerea” înainte de a-l trimite la semnat.");
  await reviewTranslation(id);
  expect(await send(id)).toHaveLength(2);
  say("Contractul este bilingv și traducerea nu a fost verificată. Bifează „Am verificat traducerea” înainte de a-l trimite la semnat.");
});

works(AREA, "După trimitere, textul și inventarul nu mai pot fi schimbate", async (say) => {
  const id = await mustCreate(AGENT_A, await requestFor("rent_agreement"));
  await send(id);
  const row = await contract(id);
  expect(await refusal(() => editBody(id, `${row.body}\nceva în plus`, row.title))).toBe("Contractul a fost deja trimis la semnat și nu mai poate fi modificat.");
  expect(await refusal(() => editInventory(id, []))).toBe("Inventarul nu mai poate fi modificat după trimiterea la semnat.");
  say("Contractul a fost deja trimis la semnat și nu mai poate fi modificat. · Inventarul nu mai poate fi modificat după trimiterea la semnat.");
});

/* ---------------- semnare ---------------- */

works(AREA, "Semnare parțială: contractul devine „semnat parțial”, PDF-ul arată semnătura pusă, agentul primește notificare", async (say) => {
  const id = await mustCreate(AGENT_A, await requestFor("rent_agreement"));
  const links = await send(id);
  expect(await sign(links[0]!.token)).toEqual({ allSigned: false });
  const row = await contract(id);
  expect(row.status).toBe("partially_signed");
  const text = stored(row.document_path);
  expect(text.match(/Semnat electronic olograf/g)).toHaveLength(1);
  expect(cv0.finalEmails).toEqual([]);
  const notes = await db().sql<{ title: string }>("select title from notifications where user_id = $1", [AGENT_A]);
  expect(notes.map((note) => note.title)).toEqual(["Document semnat de o parte"]);
  expect(await openLink(links[0]!.token)).toMatchObject({ state: "signed", pendingSignatures: true, final: false });
  say("Stare „semnat parțial”; notificare „Document semnat de o parte”.");
});

works(AREA, "Linkul folosit nu mai poate semna a doua oară", async (say) => {
  const id = await mustCreate(AGENT_A, await requestFor("rent_agreement"));
  const links = await send(id);
  await sign(links[0]!.token);
  expect(await refusal(() => sign(links[0]!.token))).toBe("Linkul a fost deja folosit.");
  say("Linkul a fost deja folosit.");
});

works(AREA, "Link expirat după 7 zile: semnarea este refuzată, iar un link nou merge", async (say) => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-02-01T09:00:00Z"));
  const id = await mustCreate(AGENT_A, await requestFor("rent_agreement"));
  const first = await send(id);
  vi.setSystemTime(new Date("2027-02-08T09:00:01Z"));
  expect((await openLink(first[0]!.token)).state).toBe("expired");
  expect(await refusal(() => sign(first[0]!.token))).toBe("Linkul a expirat.");
  const again = await send(id, { partyIds: [first[0]!.partyId] });
  expect(await refusal(() => sign(first[0]!.token))).toBe("Link invalid.");
  expect(await sign(again[0]!.token)).toEqual({ allSigned: false });
  say("„Linkul a expirat.”; după linkul nou, cel vechi dă „Link invalid.”");
});

works(AREA, "Link nou cerut pentru o parte care a semnat deja: nu se creează, semnătura rămâne", async (say) => {
  const id = await mustCreate(AGENT_A, await requestFor("rent_agreement"));
  const links = await send(id);
  await sign(links[0]!.token);
  const again = await send(id);
  expect(again.map((link) => link.partyId)).toEqual([links[1]!.partyId]);
  expect((await contract(id)).status).toBe("partially_signed");
  expect(await refusal(() => sign(links[1]!.token))).toBe("Link invalid.");
  say("Doar partea nesemnată primește link nou; starea rămâne „semnat parțial”.");
});

works(AREA, "Ultima semnătură: contract „semnat”, document final, un email cu link de citire pentru fiecare parte cu adresă", async (say) => {
  const id = await mustCreate(AGENT_A, await requestFor("rent_agreement", { persons: 2 }));
  const links = await send(id);
  expect(links).toHaveLength(4);
  for (const [index, link] of links.entries()) expect(await sign(link.token, index + 1)).toEqual({ allSigned: index === 3 });
  const row = await contract(id);
  expect(row.status).toBe("signed");
  expect(row.signed_at).toBeTruthy();
  expect(stored(row.signed_document_path).match(/Semnat electronic olograf/g)).toHaveLength(4);
  expect(cv0.finalEmails.map((mail) => mail.to).sort()).toEqual(["persoana1@exemplu.test", "persoana2@exemplu.test", "persoana3@exemplu.test", "persoana4@exemplu.test"]);
  expect(new Set(cv0.finalEmails.map((mail) => mail.key)).size).toBe(4);
  expect(JSON.stringify(cv0.finalEmails)).not.toMatch(/29\d{11}|ZB|900001/); // fără date de act în email
  const readToken = new URL(String(cv0.finalEmails[0]!.data["url"])).searchParams.get("t")!;
  expect(await openLink(readToken)).toMatchObject({ state: "signed", final: true, pendingSignatures: false });
  expect(await refusal(() => sign(readToken))).toBe("Linkul a fost deja folosit.");
  expect((await audits("contract.final_email", id)).map((row) => row.new_values["outcome"])).toEqual(["sent", "sent", "sent", "sent"]);
  say("4 semnături, 4 emailuri (simulate), linkurile din email doar citesc.");
});

works(AREA, "Emailul final când o parte nu are adresă: ceilalți îl primesc, lipsa se notează în jurnal", async (say) => {
  const id = await mustCreate(AGENT_A, await requestFor("commission", { first: { email: undefined } }));
  for (const link of await send(id)) await sign(link.token);
  expect((await contract(id)).status).toBe("signed");
  expect(cv0.finalEmails.map((mail) => mail.to)).toEqual(["agent@agentie-fictiva.test"]);
  expect((await audits("contract.final_email", id)).map((row) => row.new_values["outcome"]).sort()).toEqual(["sent", "skipped_no_email"]);
  say("Partea fără adresă nu primește nimic; agentul nu este anunțat pe ecran (doar în jurnal).");
});

works(AREA, "Emailul final nu poate fi trimis (destinatar blocat): semnarea rămâne făcută", async (say) => {
  const id = await mustCreate(AGENT_A, await requestFor("commission"));
  cv0.finalEmailAnswer = () => ({ sent: false });
  for (const link of await send(id)) await sign(link.token);
  expect((await contract(id)).status).toBe("signed");
  expect((await audits("contract.final_email", id)).map((row) => row.new_values["outcome"])).toEqual(["suppressed", "suppressed"]);
  const left = await db().sql("select 1 from contract_signature_tokens where contract_id = $1", [id]);
  expect(left).toHaveLength(2); // doar linkurile cu care s-a semnat; cele de citire netrimise au fost șterse
  say("Contract „semnat”; în jurnal: „suppressed”.");
});

works(AREA, "Două părți semnează în aceeași clipă ultima semnătură: un singur rând de emailuri", async (say) => {
  const id = await mustCreate(AGENT_A, await requestFor("rent_agreement"));
  const links = await send(id);
  await Promise.all(links.map((link, index) => sign(link.token, index + 1)));
  expect((await contract(id)).status).toBe("signed");
  expect(cv0.finalEmails).toHaveLength(2);
  say("2 emailuri, fără dubluri.");
});

/* ---------------- eșec la PDF-ul final ---------------- */

defect(
  { area: AREA, scenario: "PDF-ul final nu poate fi salvat după ultima semnătură", verdict: "nu merge", code: "D12", file: "src/lib/contracts-sign.functions.ts (submitSignature)",
    reason: "semnătura este deja salvată când PDF-ul eșuează: contractul rămâne nesemnat, emailul final nu pleacă, iar regenerarea PDF-ului nu îl mai trece la „semnat”" },
  async (say) => {
    const id = await mustCreate(AGENT_A, await requestFor("commission"));
    const links = await send(id);
    await sign(links[0]!.token);
    db().storage.failUpload = (_bucket, path) => (path.endsWith(".pdf") ? "Spațiul de fișiere nu răspunde." : null);
    const seenBySigner = await refusal(() => sign(links[1]!.token));
    expect(seenBySigner).toBe("Spațiul de fișiere nu răspunde.");
    db().storage.failUpload = null;
    expect((await partiesOf(id)).every((party) => party.signed_at)).toBe(true);
    expect((await contract(id)).status).toBe("partially_signed");
    expect(cv0.finalEmails).toEqual([]);
    // Reluarea: semnatarul încearcă din nou, agentul regenerează PDF-ul și cere iar linkuri.
    expect(await refusal(() => sign(links[1]!.token))).toBe("Linkul a fost deja folosit.");
    await regeneratePdf(id);
    expect(await send(id)).toEqual([]);
    const after = await contract(id);
    expect(after.signed_document_path).toBeTruthy();
    expect(after.status).toBe("partially_signed");
    expect(after.signed_at).toBeNull();
    expect(cv0.finalEmails).toEqual([]);
    expect((await db().sql("select 1 from notifications where title = 'Document semnat de toate părțile'")).length).toBe(0);
    say("Semnatarul vede „Spațiul de fișiere nu răspunde.”, apoi „Linkul a fost deja folosit.”; agentul vede mereu „semnat parțial”, deși au semnat toți.");
    return { status: after.status, emails: cv0.finalEmails.length };
  },
  (seen) => { expect(seen.status).toBe("signed"); expect(seen.emails).toBe(2); },
);

works(AREA, "PDF-ul nu poate fi salvat la o semnătură care nu e ultima: semnătura rămâne, iar următoarea semnare reface documentul", async (say) => {
  const id = await mustCreate(AGENT_A, await requestFor("rent_agreement", { persons: 2 }));
  const links = await send(id);
  db().storage.failUpload = (_bucket, path) => (path.endsWith(".pdf") ? "Spațiul de fișiere nu răspunde." : null);
  expect(await refusal(() => sign(links[0]!.token))).toBe("Spațiul de fișiere nu răspunde.");
  db().storage.failUpload = null;
  await sign(links[1]!.token, 2);
  const row = await contract(id);
  expect(row.status).toBe("partially_signed");
  expect(stored(row.document_path).match(/Semnat electronic olograf/g)).toHaveLength(2);
  say("Semnatarul vede eroarea, dar semnătura lui este salvată și apare în documentul următor.");
});

works(AREA, "Trimiterea la semnat când PDF-ul nu poate fi generat: nu se creează linkuri și nu pleacă emailuri", async (say) => {
  const id = await mustCreate(AGENT_A, await requestFor("commission"));
  db().storage.failUpload = () => "Spațiul de fișiere nu răspunde.";
  expect(await refusal(() => send(id))).toBe("Spațiul de fișiere nu răspunde.");
  expect(cv0.signEmails).toEqual([]);
  expect((await contract(id)).status).toBe("draft");
  say("Spațiul de fișiere nu răspunde.");
});

/* ---------------- anulare ---------------- */

works(AREA, "Anularea unei ciorne și a unui contract trimis: linkurile nu mai merg", async (say) => {
  const id = await mustCreate(AGENT_A, await requestFor("commission"));
  const links = await send(id);
  await cancel(id);
  expect((await contract(id)).status).toBe("cancelled");
  expect((await openLink(links[0]!.token)).state).toBe("invalid");
  expect(await refusal(() => sign(links[0]!.token))).toBe("Link invalid.");
  expect(await refusal(() => send(id))).toBe("Contractul este anulat.");
  say("Semnatarul vede „Link invalid.”; agentul, la o nouă trimitere: „Contractul este anulat.”");
});

defect(
  { area: AREA, scenario: "Anularea unui contract semnat de toate părțile, printr-o cerere directă către site", verdict: "merge greșit", code: "D15", file: "src/lib/contracts/core.server.ts (cancelContractCore)",
    reason: "serverul site-ului nu verifică starea: un contract semnat poate fi anulat, iar linkurile de citire ale părților se șterg (butonul este ascuns pe ecran, iar aplicația de telefon refuză)" },
  async (say) => {
    const id = await mustCreate(AGENT_A, await requestFor("commission"));
    for (const link of await send(id)) await sign(link.token);
    expect((await contract(id)).status).toBe("signed");
    const readToken = new URL(String(cv0.finalEmails[0]!.data["url"])).searchParams.get("t")!;
    const answer = await refusal(() => cancel(id));
    expect(answer).toBeNull();
    const row = await contract(id);
    expect(row.status).toBe("cancelled");
    expect((await openLink(readToken)).state).toBe("invalid");
    say("Fără mesaj: contractul semnat devine „anulat”, iar linkul din emailul final dă „Link invalid.”");
    return answer;
  },
  (answer) => { expect(answer).toMatch(/semnat/i); },
);

defect(
  { area: AREA, scenario: "Contractul anulat nu eliberează numărul: următorul contract de același fel primește numărul următor, iar altul cu numărul lui este refuzat", verdict: "merge greșit", code: "D01", file: "drizzle/migrations/0025_c1_contract_numbering.sql, 0232_c2_document_numbering.sql",
    reason: "indexul unic pe agenție și număr ține și contractele anulate" },
  async (say) => {
    const first = await mustCreate(AGENT_A, await requestFor("exclusive_representation"));
    await cancel(first);
    const { createOnSite } = await import("./world");
    const made = await createOnSite(AGENT_A, await requestFor("commission"));
    expect(made).toEqual({ refused: "Numărul contractului este deja folosit în agenția ta." });
    say("Numărul contractului este deja folosit în agenția ta.");
    return made;
  },
  (made) => { expect(made).toHaveProperty("id"); },
);
