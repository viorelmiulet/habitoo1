// CV0 · 9 — aceleași creări prin operațiile aplicației de telefon (`mobileContractCreate` și celelalte), comparate
// cu ce creează site-ul din aceleași date.
import { beforeEach, expect } from "vitest";
import { defaultC5Form } from "../c5";
import { defaultClassicForm, emptyNewContractParty, type NewContractDraft, type NewContractParty } from "../new-contract";
import { send, sign } from "./life";
import { cv0, db } from "./state";
import { AGENT_A, ANA, DAN, ION, MARA, P1, P2, actAs, contract, defect, flat, mustCreate, partiesOf, pdfText, requestFor, seed, templateId, useWorld, works, type Person } from "./world";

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

for (const [kind, label, language] of [["commission", "Comision", "en"], ["viewing", "Vizionare", "uk"], ["loan_for_use", "Comodat", "fr"], ["rent_agreement", "Închiriere", "hu"]] as const) {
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

defect(
  { area: AREA, scenario: "Reprezentare exclusivă bilingvă de pe telefon", verdict: "nu merge", code: "D02", file: "src/lib/contracts/translation.ts (referencesOf)",
    reason: "aceeași verificare a traducerii refuză contractul și de pe telefon" },
  async (say) => {
    const made = await createOnPhone(await phoneDraft("exclusive_representation", { language: "en" }));
    expect(made).toHaveProperty("refused");
    say(`${(made as { status: number }).status}: ${(made as { refused: string }).refused}`);
    return made;
  },
  (made) => { expect(made).toHaveProperty("id"); },
);

defect(
  { area: AREA, scenario: "Al doilea tip de contract de pe telefon, în aceeași agenție (comision după reprezentare)", verdict: "nu merge", code: "D01", file: "drizzle/migrations/0025_c1_contract_numbering.sql, 0232_c2_document_numbering.sql; src/lib/mobile-contract-new.ts",
    reason: "numărul 1 este deja luat de celălalt tip; pe telefon agentul nu primește nici măcar propoziția de pe site" },
  async (say) => {
    expect(await createOnPhone(await phoneDraft("exclusive_representation"))).toHaveProperty("id");
    const made = await createOnPhone(await phoneDraft("commission"));
    expect(made).toHaveProperty("refused");
    say(`${(made as { status: number }).status}: ${(made as { refused: string }).refused}`);
    return made;
  },
  (made) => { expect(made).toHaveProperty("id"); },
);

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
