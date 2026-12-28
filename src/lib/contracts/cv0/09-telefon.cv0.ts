// CV0 · 9 — aceleași creări prin operațiile aplicației de telefon (`mobileContractCreate` și celelalte), comparate
// cu ce creează site-ul din aceleași date.
import { beforeEach, expect } from "vitest";
import { defaultC5Form } from "../c5";
import { defaultClassicForm, emptyNewContractParty, type NewContractDraft, type NewContractParty } from "../new-contract";
import { send, sign } from "./life";
import { cv0, db } from "./state";
import { AGENT_A, ANA, DAN, ION, MARA, P1, P2, actAs, contract, createOnSite, flat, mustCreate, partiesOf, pdfText, requestFor, seed, templateId, useWorld, withSameNumber, works, type Person } from "./world";

useWorld("09-telefon");
beforeEach(seed);
const AREA = "9 Aplicația de telefon";
type Kind = "commission" | "viewing" | "loan_for_use" | "rent_agreement" | "exclusive_representation";
const KINDS: [Kind, string][] = [["commission", "Comision"], ["viewing", "Vizionare"], ["loan_for_use", "Comodat"], ["rent_agreement", "Închiriere"], ["exclusive_representation", "Reprezentare exclusivă"]];

const phoneParty = (p: Person, extra: Partial<NewContractParty> = {}): NewContractParty => ({
  ...emptyNewContractParty(), fullName: p.fullName, email: p.email, phone: p.phone, address: p.address, cnp: p.cnp, idSeries: p.idSeries, idNumber: p.idNumber,
  idIssuer: p.idIssuer, idIssuedOn: p.idIssuedOn, birthDate: p.birthDate, citizenship: p.citizenship, docType: "ci", ...extra,
});

/** Formularul trimis de telefon, cu aceleași date ca cererea site-ului din `requestFor`. */
async function phoneDraft(kind: Kind, options: { persons?: 1 | 2; language?: string; propertyId?: string | null; classic?: Record<string, unknown>; first?: Partial<NewContractParty> } = {}): Promise<NewContractDraft> {
  const two = options.persons === 2;
  const first = (p: Person) => phoneParty(p, options.first);
  const base = {
    kind, templateId: await templateId(kind), ...(options.language ? { secondLanguage: options.language } : {}),
    ...(kind === "viewing" || options.propertyId === null ? {} : { propertyId: options.propertyId ?? P1 }),
  };
  const c5 = {
    ...defaultC5Form("București"), commission: "3% + TVA din prețul de vânzare", propertyAddress: "Str. Nicăieri nr. 11, Orașul Test, Județul Demo", landBook: "123456", cadastralNumber: "654321",
    startDate: "01.02.2027", viewingDate: "20.01.2027", viewingPropertyIds: kind === "viewing" ? [P1, P2] : [],
  };
  const classic = defaultClassicForm();
  if (kind === "rent_agreement") {
    Object.assign(classic, { rent: "450.5", currency: "EUR", durationMonths: "12", startDate: "01.02.2027", destination: "locuinta", deposit: "900", includeInventory: true,
      inventory: [{ name: "Frigider", quantity: 1, condition: "Buna", notes: "" }, { name: "Canapea extensibila", quantity: 1, condition: "Foarte buna", notes: "pată mică pe brațul stâng" }] });
    return { ...base, classic: { ...classic, ...options.classic }, c5, parties: { landlord: first(ANA), tenant: phoneParty(ION) }, ...(two ? { second: { landlord: phoneParty(MARA), tenant: phoneParty(DAN) } } : {}) } as NewContractDraft;
  }
  if (kind === "exclusive_representation") {
    Object.assign(classic, { durationMonths: "6", commission: "3", negotiable: "DA",
      exclusiveProperty: { locality: "Orașul Test", street: "Nicăieri", streetNumber: "11", county: "Județul Demo", rooms: "2", layout: "decomandat", floor: "3", comfort: "1", bathrooms: "1", balconies: "1", usableSurface: "54", price: "98765.5", currency: "EUR" } });
    return { ...base, classic: { ...classic, ...options.classic }, c5, parties: { beneficiary: first(ANA) }, ...(two ? { second: { beneficiary: phoneParty(MARA) } } : {}) } as NewContractDraft;
  }
  if (kind === "loan_for_use") return { ...base, classic, c5, parties: { lender: first(ANA), borrower: phoneParty(ION) }, ...(two ? { second: { lender: phoneParty(MARA), borrower: phoneParty(DAN) } } : {}) } as NewContractDraft;
  return { ...base, classic, c5, parties: { client: first(kind === "viewing" ? ION : ANA) }, ...(two ? { second: { client: phoneParty(kind === "viewing" ? DAN : MARA) } } : {}) } as NewContractDraft;
}

type PhoneAnswer = { id: string; warning: string | null } | { status: number; refused: string };
async function createOnPhone(draft: NewContractDraft, userId = AGENT_A): Promise<PhoneAnswer> {
  const { supabase } = actAs(userId);
  const { mobileContractCreate } = await import("@/lib/mobile-contract-new.server");
  try {
    return await mobileContractCreate(supabase, userId, draft as never);
  } catch (error) {
    return { status: (error as { status?: number }).status ?? 500, refused: error instanceof Error ? error.message : String(error) };
  }
}
const phone = async () => import("@/lib/mobile-contracts.server");
const refusedBy = async (run: () => Promise<unknown>) => { try { await run(); return null; } catch (error) { return { status: (error as { status?: number }).status ?? 500, message: (error as Error).message }; } };

/* ---------------- aceleași contracte ca pe site ---------------- */

for (const [kind, label] of KINDS) {
  for (const persons of [1, 2] as const) {
    works(AREA, `${label}, ${persons === 1 ? "o persoană" : "două persoane"} pe parte: telefonul creează același contract ca site-ul`, async (say) => {
      const site = await contract(await mustCreate(AGENT_A, await requestFor(kind, { persons })));
      const siteParties = (await partiesOf(site.id)).map((party) => `${party.role}:${party.full_name}`);
      await seed();
      const made = await createOnPhone(await phoneDraft(kind, { persons }));
      expect(made).toMatchObject({ warning: null });
      const fromPhone = await contract((made as { id: string }).id);
      expect(fromPhone.body).toBe(site.body);
      expect(fromPhone.title).toBe(site.title);
      expect((await partiesOf(fromPhone.id)).map((party) => `${party.role}:${party.full_name}`)).toEqual(siteParties);
      expect(JSON.stringify(made)).not.toContain(ANA.cnp); // răspunsul nu poartă date de act
      say("Același text, același titlu, aceleași părți.");
    });
  }
}

for (const [kind, label, language] of [["commission", "Comision", "en"], ["viewing", "Vizionare", "uk"], ["loan_for_use", "Comodat", "fr"], ["rent_agreement", "Închiriere", "hu"], ["exclusive_representation", "Reprezentare exclusivă", "en"]] as const) {
  works(AREA, `${label} bilingv (${language}) de pe telefon: aceeași traducere ca pe site`, async (say) => {
    const site = await contract(await mustCreate(AGENT_A, await requestFor(kind, { language })));
    await seed();
    const made = await createOnPhone(await phoneDraft(kind, { language }));
    expect(made).toHaveProperty("id");
    const fromPhone = await contract((made as { id: string }).id);
    expect(fromPhone.body).toBe(site.body);
    expect(JSON.stringify(fromPhone.data["translation"])).toBe(JSON.stringify(site.data["translation"]));
    say("Contract bilingv creat, cu aceeași traducere.");
  });
}

works(AREA, "Al doilea tip de contract de pe telefon, în aceeași agenție (comision după reprezentare): se creează, tot cu nr. 1", async (say) => {
  expect(await createOnPhone(await phoneDraft("exclusive_representation"))).toHaveProperty("id");
  const made = await createOnPhone(await phoneDraft("commission"));
  expect(made).toHaveProperty("id");
  expect((await contract((made as { id: string }).id)).doc_number).toBe(1);
  say("Contract creat, „nr. 1”.");
});

works(AREA, "Număr ocupat, de pe telefon: aceeași propoziție ca pe site", async (say) => {
  const TAKEN = "Numărul contractului este deja folosit în agenția ta.";
  await withSameNumber(async () => {
    const site = await createOnSite(AGENT_A, await requestFor("commission"));
    expect(site).toHaveProperty("id");
    expect(await createOnSite(AGENT_A, await requestFor("commission"))).toEqual({ refused: TAKEN });
    expect(await createOnPhone(await phoneDraft("commission"))).toEqual({ status: 409, refused: TAKEN });
  });
  expect(await db().sql("select id from contracts")).toHaveLength(1);
  say(`409: ${TAKEN}`);
});

/* ---------------- verificări și refuzuri pe telefon ---------------- */

works(AREA, "Închiriere de pe telefon fără proprietate și fără adresă: refuz cu propoziția de pe site", async (say) => {
  const made = await createOnPhone(await phoneDraft("rent_agreement", { propertyId: null }));
  expect(made).toMatchObject({ status: 422, refused: "Completează adresa imobilului." });
  say("Completează adresa imobilului.");
});

works(AREA, "Închiriere de pe telefon cu adresă scrisă de mână: aceeași adresă în contract și în titlu", async (say) => {
  const address = "Str. Scrisă de Mână nr. 4, ap. 12, Orașul Test";
  const made = await createOnPhone(await phoneDraft("rent_agreement", { propertyId: null, classic: { manualPropertyAddress: address, manualRooms: "3" } }));
  const row = await contract((made as { id: string }).id);
  expect(row.title).toBe(`Contract de închiriere — ${address}`);
  expect(row.body).toContain(`imobilul format din 3 camera/camere situat in ${address}`);
  say(row.title);
});

works(AREA, "CNP greșit de pe telefon: refuz cu numele persoanei, fără CNP în mesaj", async (say) => {
  const made = await createOnPhone(await phoneDraft("commission", { first: { cnp: "1234567890123" } }));
  expect(made).toMatchObject({ status: 422, refused: "CNP-ul pentru Ana-Maria Exemplu nu este valid." });
  say("CNP-ul pentru Ana-Maria Exemplu nu este valid.");
});

works(AREA, "Aceeași cerere trimisă de două ori de pe telefon (apăsare repetată): un singur contract", async (say) => {
  const draft = { ...(await phoneDraft("commission")), requestId: "00000000-0000-4000-8000-00000000c0f1" };
  const first = await createOnPhone(draft);
  const again = await createOnPhone(draft);
  expect(again).toMatchObject({ id: (first as { id: string }).id });
  expect(await db().sql("select 1 from contracts")).toHaveLength(1);
  say("Al doilea răspuns întoarce același contract.");
});

works(AREA, "Trimitere la semnat, „Semnează pe loc” și semnare, pornite de pe telefon", async (say) => {
  const made = await createOnPhone(await phoneDraft("rent_agreement"));
  const id = (made as { id: string }).id;
  const { supabase } = actAs(AGENT_A);
  const parties = await partiesOf(id);
  const { mobileContractSend, mobileContractSignHere, mobileContract } = await phone();
  const sent = await mobileContractSend(supabase, AGENT_A, id, [parties[0]!.id]);
  expect(cv0.signEmails.map((mail) => mail.to)).toEqual([parties[0]!.email]);
  await sign(new URL(sent.links[0]!.url).searchParams.get("t")!);
  const here = await mobileContractSignHere(supabase, AGENT_A, id, parties[1]!.id);
  expect(cv0.signEmails).toHaveLength(1); // „pe loc” nu trimite email
  await sign(new URL(here.url).searchParams.get("t")!, 2);
  const row = await contract(id);
  expect(row.status).toBe("signed");
  expect(flat(pdfText(db().storage.files.get(`contract-documents/${row.signed_document_path}`)!)).match(/Semnat electronic olograf/g)).toHaveLength(2);
  const detail = (await mobileContract(supabase, AGENT_A, id)) as { canCancel: boolean };
  expect(detail.canCancel).toBe(false);
  say("Contract semnat de ambele părți; documentul final are 2 semnături.");
});

works(AREA, "Anularea unui contract semnat, de pe telefon: refuz cu mesaj", async (say) => {
  const made = await createOnPhone(await phoneDraft("commission"));
  const id = (made as { id: string }).id;
  for (const link of await send(id)) await sign(link.token);
  const { supabase } = actAs(AGENT_A);
  const { mobileContractCancel } = await phone();
  const refused = await refusedBy(() => mobileContractCancel(supabase, AGENT_A, id));
  expect(refused?.status).toBe(409);
  expect((await contract(id)).status).toBe("signed");
  say(refused!.message);
});

works(AREA, "Contract bilingv de pe telefon fără bifa de verificare: nu pleacă la semnat", async (say) => {
  const made = await createOnPhone(await phoneDraft("commission", { language: "fr" }));
  const id = (made as { id: string }).id;
  const { supabase } = actAs(AGENT_A);
  const { mobileContractSend, mobileContractReview } = await phone();
  const parties = (await partiesOf(id)).map((party) => party.id);
  const refused = await refusedBy(() => mobileContractSend(supabase, AGENT_A, id, parties));
  expect(refused).toMatchObject({ status: 409, message: "Contractul este bilingv și traducerea nu a fost verificată. Bifează „Am verificat traducerea” înainte de a-l trimite la semnat." });
  await mobileContractReview(supabase, AGENT_A, id, true);
  expect((await mobileContractSend(supabase, AGENT_A, id, parties)).links).toHaveLength(2);
  say(refused!.message);
});

/* ---------------- CR2: aceleași reguli și mesaje pe telefon, prin răspunsul serverului ---------------- */

type PhoneForm = { kinds: { kind: string; note: string | null }[] };
async function phoneForm(userId = AGENT_A): Promise<PhoneForm> {
  const { supabase } = actAs(userId);
  const { mobileContractForm } = await import("@/lib/mobile-contract-new.server");
  return (await mobileContractForm(supabase, userId, {})) as unknown as PhoneForm;
}
async function phoneCheck(draft: NewContractDraft, userId = AGENT_A) {
  const { supabase } = actAs(userId);
  const { mobileContractCheck } = await import("@/lib/mobile-contract-new.server");
  return mobileContractCheck(supabase, userId, draft as never);
}
const noteOf = (form: PhoneForm, kind: Kind) => form.kinds.find((row) => row.kind === kind)!.note ?? "";

works(AREA, "Agenție fără reprezentant legal, de pe telefon: mesajul apare în formular, la verificare și la creare", async (say) => {
  await db().pg.query("update organizations set legal_representative = null where id = $1", [(await import("./world")).ORG_A]);
  const message = "Contractul nu poate fi creat: din datele agenției lipsește reprezentantul legal. Cere administratorului să completeze în Setări → Agenție.";
  const form = await phoneForm();
  expect(noteOf(form, "commission")).toContain(message);
  expect(noteOf(form, "exclusive_representation")).toContain(message);
  for (const kind of ["viewing", "loan_for_use", "rent_agreement"] as const) expect(noteOf(form, kind), kind).not.toContain("datele agenției");
  expect((await phoneCheck(await phoneDraft("commission"))).problems[0]).toBe(message);
  expect(await createOnPhone(await phoneDraft("commission"))).toEqual({ status: 409, refused: message });
  expect((await createOnPhone(await phoneDraft("viewing")) as { id?: string }).id).toBeTruthy();
  const admin = (await phoneForm((await import("./world")).ADMIN_A));
  expect(noteOf(admin, "commission")).toContain("lipsește reprezentantul legal. Completează în Setări → Agenție.");
  say(message);
});

works(AREA, "Firmă radiată, de pe telefon: contract nou refuzat și ciornă netrimisă la semnat, cu motivul", async (say) => {
  const id = await mustCreate(AGENT_A, await requestFor("commission"));
  await db().pg.query("update organizations set company_status = 'radiata' where id = $1", [(await import("./world")).ORG_A]);
  const create = "Firma agenției apare radiată la ANAF, de aceea nu se pot crea contracte noi.";
  const sendRefusal = "Firma agenției apare radiată la ANAF, de aceea ciornele nu se pot trimite la semnat.";
  expect(noteOf(await phoneForm(), "rent_agreement")).toContain(create);
  expect((await phoneCheck(await phoneDraft("rent_agreement"))).problems[0]).toBe(create);
  expect(await createOnPhone(await phoneDraft("rent_agreement"))).toEqual({ status: 409, refused: create });
  const { supabase } = actAs(AGENT_A);
  const parties = await partiesOf(id);
  const { mobileContractSend, mobileContractSignHere } = await phone();
  expect(await refusedBy(() => (mobileContractSend as never as (...args: unknown[]) => Promise<unknown>)(supabase, AGENT_A, id, parties.map((party) => party.id)))).toEqual({ status: 409, message: sendRefusal });
  expect(await refusedBy(() => (mobileContractSignHere as never as (...args: unknown[]) => Promise<unknown>)(supabase, AGENT_A, id, parties.find((party) => party.role === "client")!.id))).toEqual({ status: 409, message: sendRefusal });
  expect((await contract(id)).status).toBe("draft");
  say(`${create} · ${sendRefusal}`);
});

works(AREA, "Firmă inactivă fiscal, de pe telefon: avertisment în formular, la verificare și după creare; contractul se creează", async (say) => {
  await db().pg.query("update organizations set company_status = 'inactiva' where id = $1", [(await import("./world")).ORG_A]);
  const warning = "Firma agenției apare inactivă fiscal la ANAF. Poți continua, dar verifică situația firmei înainte de semnare.";
  expect(noteOf(await phoneForm(), "commission")).toContain(warning);
  const checked = await phoneCheck(await phoneDraft("commission"));
  expect(checked.problems).toEqual([]);
  expect(checked.notes).toContain(warning);
  const made = await createOnPhone(await phoneDraft("commission"));
  expect(made).toMatchObject({ warning });
  say(warning);
});

works(AREA, "Aceleași date tipărite de pe telefon ca de pe site: sediu, comision, sume și adresa imobilului", async (say) => {
  const commission = await contract((await createOnPhone(await phoneDraft("commission")) as { id: string }).id);
  expect(commission.body).toContain("cu sediul în București, Sector 3, Str. Sediului, nr. 10, Bl. A1,");
  expect(commission.body).toContain("situat în Str. Nicăieri nr. 11, Orașul Test, Județul Demo (referința HB-TEST-77)");
  const exclusive = await contract((await createOnPhone(await phoneDraft("exclusive_representation")) as { id: string }).id);
  expect(exclusive.body).toContain("este de 3% din valoarea imobilului, fiind datorat");
  expect(exclusive.body).toContain("Pretul de vanzare propus: 98.765,50 EUR");
  const rent = await contract((await createOnPhone(await phoneDraft("rent_agreement")) as { id: string }).id);
  expect(rent.body).toContain("este de 450,50 EUR/luna.");
  say("Sediul social, „3%”, „98.765,50 EUR”, „450,50 EUR/luna”.");
});
