// @vitest-environment jsdom
// RZ2B — „Contract de rezervare” în „Document nou”: tipul apare, formularul cu textul alături, completarea din proprietate,
// previzualizarea care se actualizează fără să ia cursorul, datele de act mascate, IBAN lipsă, câmpuri obligatorii,
// refuzul serverului cu datele păstrate și dublu clic. Date inventate, fără rețea.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { RESERVATION_TEMPLATE_BODY } from "@/lib/contracts/reservation-template";

const PROPERTY_ID = "00000000-0000-4000-8000-000000000003";
const OTHER_PROPERTY_ID = "00000000-0000-4000-8000-000000000004";
const CONTACT_ID = "00000000-0000-4000-8000-000000000005";
const TEMPLATE_ID = "00000000-0000-4000-8000-000000000009";
const mock = vi.hoisted(() => ({
  mutationFn: null as null | (() => Promise<unknown>),
  mutation: { mutate: null as unknown as (...args: unknown[]) => void, isPending: false, isError: false, error: null as Error | null },
  createReservation: null as unknown as (input: { data: Record<string, unknown> }) => Promise<unknown>,
  createContract: null as unknown as () => Promise<unknown>,
  identity: null as unknown as () => Promise<unknown>,
  contextOptions: null as null | Record<string, unknown>,
  context: null as unknown,
  templateBody: "",
  scan: {} as Record<string, (result: unknown) => void>,
  /** RZ5: ce răspunde serverul la „pot crea contractul de rezervare?”. */
  access: true as boolean | undefined,
}));
mock.mutation.mutate = vi.fn();
mock.createReservation = vi.fn(async () => ({ id: "contract-1", identityWarning: null, companyWarning: null }));
mock.createContract = vi.fn();
mock.identity = vi.fn(async () => ({
  canAccessIdentity: true,
  identity: { doc_type: "ci", full_name: "Ana Exemplu", address: "Str. Fictivă nr. 1", citizenship: "română", id_issuer: "SPCLEP Test", id_issued_on: "11.03.2021", birth_date: "01.01.1990", cnp: "2•••••••••456", idSeries: "••", idNumber: "•••001" },
}));
mock.templateBody = RESERVATION_TEMPLATE_BODY;

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => vi.fn(),
  Link: ({ to, search, hash, children, ...rest }: { to: string; search?: Record<string, string>; hash?: string; children: ReactNode }) => (
    <a href={`${to}?${new URLSearchParams(search).toString()}#${hash ?? ""}`} {...rest}>{children}</a>
  ),
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@tanstack/react-query", () => ({
  useMutation: (options: { mutationFn: () => Promise<unknown> }) => { mock.mutationFn = options.mutationFn; return mock.mutation; },
  useQuery: (options: { queryKey: string[] } & Record<string, unknown>) => {
    const key = options.queryKey[0];
    if (key === "contract-templates") {
      return { data: [
        { id: "rent-template", kind: "rent_agreement", name: "Închiriere", isPlatform: true, body: "" },
        { id: TEMPLATE_ID, kind: "reservation", name: "Contract de rezervare (șablon Habitoo)", isPlatform: true, body: mock.templateBody },
      ] };
    }
    if (key === "contract-properties") {
      return { data: [
        { id: PROPERTY_ID, title: "Apartament Test", reference: "HB-1", address: "Str. Nicăieri nr. 11", city: "Orașul Test", county: "Județul Test", rooms: 2, floor: 3, floor_label: null, price: 98000, currency: "EUR", owner_contact_id: null },
        { id: OTHER_PROPERTY_ID, title: "Apartament în lei", reference: "HB-2", address: "Bd. Plăsmuit nr. 2", city: "Orașul Test", county: "Județul Test", rooms: 4, floor: null, floor_label: "Parter", price: 450000, currency: "RON", owner_contact_id: null },
      ] };
    }
    if (key === "contract-contacts") return { data: [{ id: CONTACT_ID, first_name: "Ana", last_name: "Exemplu", email: "ana@exemplu.test", phone: "0700 000 001" }] };
    if (key === "contract-number-series") return { data: [{ kind: "reservation", series: "RZ" }], isSuccess: true };
    if (key === "contract-readiness") return { data: { blocked: null, warning: null, templates: {} } };
    if (key === "reservation-access") return { data: mock.access };
    if (key === "reservation-form-context") { mock.contextOptions = options; return options["enabled"] ? { data: mock.context, isSuccess: true } : { data: undefined, isSuccess: false }; }
    return { data: [] };
  },
}));
vi.mock("@/hooks/use-session", () => ({
  useCurrentUser: () => ({ data: { email: "agent@agentie-fictiva.test", role: "agent", profile: { full_name: "Andrei Agent" }, organization: { id: "org-1", name: "Agenția Fictivă", city: "Orașul Test" } } }),
}));
vi.mock("@/lib/contracts.functions", () => ({
  createContract: (...args: unknown[]) => (mock.createContract as (...a: unknown[]) => unknown)(...args),
  createReservationContract: (input: { data: Record<string, unknown> }) => mock.createReservation(input),
  getContractReadiness: {}, getReservationFormContext: {}, listTemplates: {},
}));
vi.mock("@/lib/contracts/numbering.functions", () => ({ getContractNumberSeries: {} }));
vi.mock("@/lib/contracts/contact-identity.functions", () => ({ getContactIdentity: () => mock.identity() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/lib/errors", () => ({ toastError: vi.fn() }));
vi.mock("@/components/ui/sonner", () => ({ toast: { success: vi.fn(), warning: vi.fn() } }));
vi.mock("@/components/ui/dialog", () => ({
  Dialog: ({ children, open }: { children: ReactNode; open: boolean }) => open ? children : null,
  DialogContent: ({ children, className }: { children: ReactNode; className?: string }) => <div data-dialog className={className}>{children}</div>,
  DialogDescription: ({ children }: { children: ReactNode }) => <p>{children}</p>,
  DialogFooter: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  DialogHeader: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  DialogTitle: ({ children }: { children: ReactNode }) => <h2>{children}</h2>,
}));
vi.mock("@/components/ui/select", () => ({
  Select: ({ value, onValueChange, children }: { value: string; onValueChange: (value: string) => void; children: ReactNode }) =>
    <select value={value} onChange={(event) => onValueChange(event.target.value)}>{children}</select>,
  SelectTrigger: () => null,
  SelectValue: () => null,
  SelectContent: ({ children }: { children: ReactNode }) => <>{children}</>,
  SelectItem: ({ value, children }: { value: string; children: ReactNode }) => <option value={value}>{children}</option>,
}));
vi.mock("./IdScanPanel", () => ({ IdScanPanel: (props: { idPrefix: string; onResult: (result: unknown) => void }) => { mock.scan[props.idPrefix] = props.onResult; return null; } }));
vi.mock("./InventoryEditor", () => ({ InventoryEditor: () => null }));
vi.mock("./C5Fields", () => ({ C5Fields: () => null }));
vi.mock("./ContractLanguageSelect", () => ({ ContractLanguageSelect: () => null }));

import { NewContractDialog } from "./NewContractDialog";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
class ResizeObserverStub { observe() {} unobserve() {} disconnect() {} }
(globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = ResizeObserverStub;
Element.prototype.scrollIntoView = () => undefined;
globalThis.requestAnimationFrame = ((run: FrameRequestCallback) => { run(0); return 0; }) as typeof requestAnimationFrame;

const ORG = {
  name: "Agenția Fictivă", legal_name: "AGENTIA FICTIVA SRL", cui: "99000170", trade_registry_number: "J40/9999/2020", registered_seat: "București, Str. Sediului nr. 10",
  city: "București", county: "București", phone: "0700 000 900", email: "contact@agentie-fictiva.test", legal_representative: "Maria Inventată",
  legal_representative_title: "administrator", company_vat_payer: true,
};
const context = (extra: Record<string, unknown> = {}) => ({
  today: "2027-01-04", rate: { day: "2027-01-04", rate: 5.3494 }, bankRead: true, bank: null, isAdmin: false, org: ORG,
  profile: { full_name: "Andrei Agent", phone: "0700 000 901", email: "agent@agentie-fictiva.test" }, ...extra,
});

let root: Root | null = null;
let host: HTMLDivElement | null = null;
const element = () => <NewContractDialog open onOpenChange={vi.fn()} />;
async function renderDialog() {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root!.render(element()));
}
const rerender = () => act(async () => root!.render(element()));
beforeEach(() => {
  mock.access = true;
  mock.context = context();
  mock.mutation.isPending = false; mock.mutation.isError = false; mock.mutation.error = null;
  (mock.mutation.mutate as ReturnType<typeof vi.fn>).mockReset();
  (mock.createReservation as ReturnType<typeof vi.fn>).mockClear();
});
afterEach(async () => { if (root) await act(async () => root!.unmount()); root = null; host?.remove(); host = null; });

const selects = () => [...host!.querySelectorAll("select")];
const selectWith = (value: string) => selects().find((node) => [...node.options].some((option) => option.value === value))!;
async function choose(select: HTMLSelectElement, value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(select, value);
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
}
const field = (id: string) => host!.querySelector<HTMLInputElement>(`#rz-${id}`)!;
async function type(input: HTMLInputElement, value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
const radio = (label: string) => [...host!.querySelectorAll<HTMLButtonElement>('[role="radio"]')].find((node) => node.textContent === label)!;
const pick = (label: string) => act(async () => radio(label).click());
const createButton = () => [...host!.querySelectorAll("button")].find((button) => button.textContent?.includes("Creează contractul"))!;
const previewText = () => [...host!.querySelectorAll("[data-reservation-preview] p")].map((node) => node.textContent).join("\n");
const buyerName = () => [...host!.querySelectorAll("section")].find((node) => node.querySelector("h3")?.textContent === "Cumpărător")!.querySelector("input")!;
const toReservation = () => choose(selectWith("reservation"), "reservation");
async function fillRequired() {
  await pick("Finalizat și recepționat");
  await type(field("address"), "Str. Inventată nr. 7, Orașul Test");
  await type(field("apartment"), "12");
  await type(buyerName(), "Ana Exemplu");
  await type(field("priceEur"), "100000");
  await pick("Inclus în preț");
  await pick("Surse proprii");
  await type(field("reservationEur"), "1500");
  await pick("Numerar");
  await type(field("deedDate"), "2027-02-10");
}

describe("RZ2B „Contract de rezervare” în Document nou", () => {
  it("tipul apare în „Tip document”; celelalte tipuri păstrează fereastra lor, fără formularul și fără cererea rezervării", async () => {
    await renderDialog();
    expect([...selectWith("rent_agreement").options].map((option) => option.textContent)).toEqual([
      "Contract de închiriere", "Contract de reprezentare exclusivă", "Contract de comision", "Contract de comodat", "Contract de vizionare", "Contract de rezervare",
    ]);
    expect(host!.querySelector("[data-reservation-layout]")).toBeNull();
    expect(host!.querySelector("[data-reservation-form]")).toBeNull();
    expect(host!.querySelector("[data-dialog]")!.className).toBe("max-h-[92vh] max-w-5xl overflow-y-auto");
    expect(mock.contextOptions?.["enabled"]).toBe(false);
    expect(host!.textContent).toContain("1. Proprietar (locator)");
  });

  it("la rezervare: formularul cu textul alături, două file pe ecran îngust, șablonul tipului și localitatea agenției", async () => {
    await renderDialog();
    await toReservation();
    expect(host!.querySelector("[data-reservation-layout]")).not.toBeNull();
    expect([...host!.querySelectorAll('[role="tab"]')].map((node) => node.textContent)).toEqual(["Formular", "Contract"]);
    expect([...host!.querySelectorAll('[role="tab"]')].every((node) => node.className.includes("min-h-[44px]"))).toBe(true);
    expect(selectWith(TEMPLATE_ID).value).toBe(TEMPLATE_ID);
    expect(field("locality").value).toBe("Orașul Test");
    expect(host!.textContent).not.toContain("1. Proprietar (locator)");
    expect(host!.textContent).not.toContain("Chirie lunară");
    expect(mock.contextOptions).toMatchObject({ enabled: true, refetchOnWindowFocus: true, staleTime: 0 });
    expect(previewText()).toContain("CONTRACT DE REZERVARE APARTAMENT");
    expect(previewText()).toContain("a) AGENTIA FICTIVA SRL, CUI: RO99000170");
    await act(async () => (host!.querySelectorAll<HTMLElement>('[role="tab"]')[1]!).click());
    expect(host!.querySelector("#rz-panel-form")!.className).toContain("hidden lg:block");
    expect(field("locality").value).toBe("Orașul Test");
  });

  it("alegerea proprietății completează adresa, etajul, camerele și prețul în EUR, fără să suprascrie ce a scris agentul", async () => {
    await renderDialog();
    await toReservation();
    await type(field("rooms"), "3");
    await choose(selectWith(PROPERTY_ID), PROPERTY_ID);
    expect([field("address").value, field("floor").value, field("rooms").value, field("priceEur").value]).toEqual(["Str. Nicăieri nr. 11, Orașul Test, Județul Test", "3", "3", "98000"]);
    await choose(selectWith(PROPERTY_ID), OTHER_PROPERTY_ID);
    expect([field("address").value, field("floor").value, field("rooms").value, field("priceEur").value]).toEqual(["Bd. Plăsmuit nr. 2, Orașul Test, Județul Test", "Parter", "3", ""]);
  });

  it("previzualizarea se actualizează la fiecare modificare, evidențiază rândul schimbat și nu ia cursorul din câmp", async () => {
    await renderDialog();
    await toReservation();
    const address = field("address");
    address.focus();
    await type(address, "Str. Inventată nr. 7");
    expect(document.activeElement).toBe(address);
    expect(field("address")).toBe(address);
    expect(previewText()).toContain("asupra imobilului situat în Str. Inventată nr. 7, având următoarele date de identificare:");
    const marked = [...host!.querySelectorAll("[data-reservation-preview] [data-changed]")];
    expect(marked).toHaveLength(1);
    expect(marked[0]!.textContent).toContain("Str. Inventată nr. 7");
    expect(marked[0]!.className).toContain("rz-flash");
    await pick("Transfer bancar");
    expect(previewText()).toContain("prin transfer bancar în contul agenției, denumită");
    await pick("Numerar");
    expect(previewText()).toContain("în numerar, în limita plafonului legal, denumită");
  });

  it("datele actului citite din fișa clientului rămân mascate în previzualizare", async () => {
    await renderDialog();
    await toReservation();
    await choose(selectWith(CONTACT_ID), CONTACT_ID);
    expect(previewText()).toContain("b) Ana Exemplu, domiciliat(ă) în Str. Fictivă nr. 1, identificat(ă) cu CI seria •• nr. •••001, eliberat(ă) de SPCLEP Test la data de 11.03.2021, având CNP 2•••••••••456, e-mail ana@exemplu.test, telefon 0700 000 001, în calitate de cumpărător,");
    expect(host!.textContent).toContain("Date din fișa clientului: CNP 2•••••••••456");
  });

  it("Transfer bancar fără IBAN: agentul vede îndemnul, administratorul butonul; după setare dispare; la Numerar nu apare", async () => {
    await renderDialog();
    await toReservation();
    const box = () => host!.querySelector("[data-iban-missing]");
    expect(box()).toBeNull();
    await pick("Transfer bancar");
    expect(box()!.textContent).toContain("IBAN-ul agenției nu este setat, deci nu apare în contract.");
    expect(box()!.textContent).toContain("Cere administratorului să îl completeze.");
    expect(box()!.querySelector("a")).toBeNull();
    mock.context = context({ isAdmin: true });
    await rerender();
    expect(box()!.querySelector("a")!.textContent).toBe("Deschide Setări agenție");
    expect(box()!.querySelector("a")!.getAttribute("target")).toBe("_blank");
    // Ciorna se poate crea și fără IBAN.
    await fillRequired();
    await pick("Transfer bancar");
    expect(createButton().disabled).toBe(false);
    // La revenirea în fereastră datele se recitesc: contul setat între timp face atenționarea să dispară.
    mock.context = context({ isAdmin: true, bank: { iban: "RO49AAAA1B31007593840000", bankName: "Banca Inventată" } });
    await rerender();
    expect(box()).toBeNull();
    expect(previewText()).toContain("IBAN RO49 AAAA 1B31 0075 9384 0000, deschis la Banca Inventată");
    // RZ7: cu bifa pusă, contul iese din previzualizare chiar dacă agenția are IBAN, iar alegerea pleacă la creare.
    await act(async () => host!.querySelector<HTMLButtonElement>("#rz-omitBankAccount")!.click());
    expect(previewText()).toContain("prin transfer bancar în contul agenției, denumită");
    expect(previewText()).not.toContain("RO49");
    await act(async () => host!.querySelector<HTMLButtonElement>("#rz-omitBankAccount")!.click());
    expect(previewText()).toContain("IBAN RO49 AAAA 1B31 0075 9384 0000");
    mock.context = context();
    await rerender();
    await pick("Numerar");
    expect(box()).toBeNull();
  });

  it("data actului lipsă, în trecut sau peste 60 de zile oprește „Creează contractul”", async () => {
    await renderDialog();
    await toReservation();
    expect(createButton().disabled).toBe(true);
    await type(field("deedDate"), "2027-03-06");
    expect(createButton().disabled).toBe(true);
    expect(host!.textContent).toContain("Sunt 61 zile până la această dată. Rezervarea poate dura cel mult 60 de zile.");
    await type(field("deedDate"), "2027-01-03");
    expect(createButton().disabled).toBe(true);
    await type(field("deedDate"), "2027-03-05");
    expect(createButton().disabled).toBe(false);
  });

  it("câmp obligatoriu lipsă: mesajul apare lângă el, focusul ajunge la primul, iar cererea nu pleacă", async () => {
    await renderDialog();
    await toReservation();
    await type(field("deedDate"), "2027-02-10");
    await act(async () => createButton().click());
    expect(mock.mutation.mutate).not.toHaveBeenCalled();
    expect(field("address").parentElement!.querySelector('[role="alert"]')!.textContent).toBe("Completează adresa imobilului.");
    expect(field("apartment").parentElement!.querySelector('[role="alert"]')!.textContent).toBe("Completează numărul apartamentului.");
    expect(host!.querySelector("#rz-stage")!.parentElement!.querySelector('[role="alert"]')!.textContent).toBe("Alege stadiul apartamentului.");
    expect(host!.querySelector("#rz-buyer")!.textContent).toContain("Completează numele cumpărătorului.");
    expect(document.activeElement).toBe(radio("În construcție"));
    // Mesajul dispare când câmpul este completat.
    await type(field("address"), "Str. Inventată nr. 7");
    expect(field("address").parentElement!.querySelector('[role="alert"]')).toBeNull();
  });

  it("formular complet: pleacă alegerile validate, agentul și cumpărătorul; dublu clic nu creează două contracte", async () => {
    await renderDialog();
    await toReservation();
    await fillRequired();
    await act(async () => { createButton().click(); createButton().click(); });
    expect(mock.mutation.mutate).toHaveBeenCalledTimes(1);
    await mock.mutationFn!();
    await mock.mutationFn!();
    const calls = (mock.createReservation as ReturnType<typeof vi.fn>).mock.calls.map((call) => (call[0] as { data: Record<string, unknown> }).data);
    expect(calls).toHaveLength(2);
    // Aceeași cerere retrimisă are același identificator: serverul întoarce același contract.
    expect(calls[0]!["requestId"]).toBe(calls[1]!["requestId"]);
    expect(calls[0]).toMatchObject({
      templateId: TEMPLATE_ID,
      parties: [{ role: "agent", fullName: "Andrei Agent" }, { role: "client", fullName: "Ana Exemplu" }],
      reservation: {
        stage: "finished", address: "Str. Inventată nr. 7, Orașul Test", apartment: "12", landBook: "no", parking: "none", landShare: "later", roadShare: "later",
        priceEur: 100000, vat: "included", vatRate: 21, payment: "own", reservationEur: 1500, reservationMethod: "cash", notary: "seller", deedDate: "2027-02-10",
        buyerCommission: "none", locality: "Orașul Test",
      },
    });
    expect(mock.createContract).not.toHaveBeenCalled();
  });

  it("serverul refuză: mesajul apare, iar datele completate rămân în fereastră", async () => {
    await renderDialog();
    await toReservation();
    await fillRequired();
    mock.mutation.isError = true;
    mock.mutation.error = new Error("Cursul BNR nu este disponibil acum. Încearcă din nou în câteva minute.");
    await rerender();
    expect([...host!.querySelectorAll('[role="alert"]')].map((node) => node.textContent)).toContain(
      "Contractul nu a fost creat. Cursul BNR nu este disponibil acum. Încearcă din nou în câteva minute. Datele completate au rămas în fereastră.");
    expect([field("address").value, field("apartment").value, field("priceEur").value, field("reservationEur").value, field("deedDate").value, buyerName().value])
      .toEqual(["Str. Inventată nr. 7, Orașul Test", "12", "100000", "1500", "2027-02-10", "Ana Exemplu"]);
    expect(radio("Numerar").getAttribute("aria-checked")).toBe("true");
    expect(createButton().disabled).toBe(false);
  });
});

describe("RZ2C „Tip act” la cumpărător", () => {
  const docSelects = () => selects().filter((node) => [...node.options].some((option) => option.value === "permis_sedere"));
  const sent = async () => {
    (mock.createReservation as ReturnType<typeof vi.fn>).mockClear();
    await mock.mutationFn!();
    return ((mock.createReservation as ReturnType<typeof vi.fn>).mock.calls[0]![0] as { data: { parties: { role: string; fullName: string; docType?: string }[] } }).data.parties.filter((party) => party.role === "client");
  };
  const scanned = (docType: string) => ({
    docType, mrz: { present: false, valid: false, failures: [] }, warnings: [], expired: false, needsAddressSource: false, addressSource: null,
    fields: Object.fromEntries(["last_name", "first_name", "cnp", "birth_date", "birth_place", "sex", "nationality", "doc_series", "doc_number", "issued_by", "issued_at", "expires_at", "address"]
      .map((name) => [name, { value: null, confidence: null, source: "ocr", flags: [] }])),
  });
  const idLine = () => previewText().split("\n").filter((line) => line.includes("identificat(ă) cu"));

  it("scris de mână: implicit carte de identitate, cu variantele serverului; alegerea se tipărește și pleacă la creare", async () => {
    await renderDialog();
    await toReservation();
    await fillRequired();
    expect(docSelects()).toHaveLength(1);
    expect([...docSelects()[0]!.options].map((option) => [option.value, option.textContent])).toEqual([
      ["ci", "Carte de identitate (CI)"], ["cei", "Carte electronică de identitate (CEI)"], ["pasaport", "Pașaport"], ["permis_sedere", "Permis de ședere"], ["altul", "Alt act"],
    ]);
    expect(host!.textContent).toContain("Tip act");
    expect(docSelects()[0]!.value).toBe("ci");
    expect(idLine()[0]).toContain("identificat(ă) cu CI seria __________ nr. __________,");
    // Fără alegere și fără scanare, tipul îl hotărăște serverul (fișa clientului, apoi cartea de identitate).
    expect((await sent())[0]!.docType).toBeUndefined();
    await choose(docSelects()[0]!, "pasaport");
    expect(idLine()[0]).toContain("identificat(ă) cu pașaport seria __________ nr. __________,");
    expect((await sent())[0]!.docType).toBe("pasaport");
  });

  it("scanarea completează tipul; alegerea agentului câștigă, și în fața unei scanări ulterioare", async () => {
    await renderDialog();
    await toReservation();
    await fillRequired();
    await act(async () => mock.scan["party-client"]!(scanned("cei")));
    expect(docSelects()[0]!.value).toBe("cei");
    expect(idLine()[0]).toContain("identificat(ă) cu carte electronică de identitate seria");
    expect((await sent())[0]!.docType).toBe("cei");
    await choose(docSelects()[0]!, "permis_sedere");
    await act(async () => mock.scan["party-client"]!(scanned("ci")));
    expect(docSelects()[0]!.value).toBe("permis_sedere");
    expect(idLine()[0]).toContain("identificat(ă) cu permis de ședere seria");
    expect((await sent())[0]!.docType).toBe("permis_sedere");
  });

  it("din fișa clientului: tipul salvat apare în câmp și în text, rămâne al serverului la creare; alegerea agentului câștigă", async () => {
    (mock.identity as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      canAccessIdentity: true,
      identity: { doc_type: "pasaport", full_name: "Ana Exemplu", address: "Str. Fictivă nr. 1", citizenship: "română", id_issuer: "SPCLEP Test", id_issued_on: "11.03.2021", birth_date: "01.01.1990", cnp: "2•••••••••456", idSeries: "••", idNumber: "•••001" },
    });
    await renderDialog();
    await toReservation();
    await fillRequired();
    await choose(selectWith(CONTACT_ID), CONTACT_ID);
    expect(docSelects()[0]!.value).toBe("pasaport");
    expect(idLine()[0]).toContain("identificat(ă) cu pașaport seria •• nr. •••001,");
    expect((await sent())[0]!.docType).toBeUndefined();
    await choose(docSelects()[0]!, "ci");
    expect(idLine()[0]).toContain("identificat(ă) cu CI seria •• nr. •••001,");
    expect((await sent())[0]!.docType).toBe("ci");
  });

  it("a doua persoană are câmpul ei, cu aceeași regulă; renunțarea la ea uită alegerea", async () => {
    await renderDialog();
    await toReservation();
    await fillRequired();
    const button = (label: string) => [...host!.querySelectorAll("button")].find((node) => node.textContent?.includes(label))!;
    await act(async () => button("Adaugă al doilea cumpărător").click());
    expect(docSelects()).toHaveLength(2);
    expect(docSelects()[1]!.value).toBe("ci");
    const secondName = [...host!.querySelectorAll("section")].find((node) => node.querySelector("h3")?.textContent === "Al doilea cumpărător")!.querySelector("input")!;
    await type(secondName, "Ion Fictiv");
    await choose(docSelects()[1]!, "permis_sedere");
    expect(previewText()).toContain("Ana Exemplu, domiciliat(ă) în __________, identificat(ă) cu CI seria");
    expect(previewText()).toContain("Ion Fictiv, domiciliat(ă) în __________, identificat(ă) cu permis de ședere seria");
    expect((await sent()).map((party) => party.docType)).toEqual([undefined, "permis_sedere"]);
    await act(async () => button("Renunță la a doua persoană").click());
    await act(async () => button("Adaugă al doilea cumpărător").click());
    expect(docSelects()[1]!.value).toBe("ci");
  });

  it("celelalte tipuri de document nu primesc câmpul „Tip act”", async () => {
    await renderDialog();
    expect(docSelects()).toHaveLength(0);
    for (const kind of [...selectWith("reservation").options].map((option) => option.value).filter((value) => value !== "reservation")) {
      await choose(selectWith("reservation"), kind);
      expect(docSelects()).toHaveLength(0);
    }
  });
});

describe("RZ5 „Contract de rezervare” numai pentru cine are acces", () => {
  const kinds = () => [...selectWith("rent_agreement").options].map((option) => option.value);
  it("agentul fără acces nu primește tipul în „Tip document”, iar celelalte cinci rămân", async () => {
    mock.access = false;
    await renderDialog();
    expect(kinds()).toEqual(["rent_agreement", "exclusive_representation", "commission", "loan_for_use", "viewing"]);
    expect(mock.contextOptions === null || mock.contextOptions["enabled"] === false).toBe(true);
  });
  it("cât răspunsul nu a sosit, tipul nu apare; cu acces, apare ultimul", async () => {
    mock.access = undefined;
    await renderDialog();
    expect(kinds()).not.toContain("reservation");
    mock.access = true;
    await rerender();
    expect(kinds()).toEqual(["rent_agreement", "exclusive_representation", "commission", "loan_for_use", "viewing", "reservation"]);
  });
});
