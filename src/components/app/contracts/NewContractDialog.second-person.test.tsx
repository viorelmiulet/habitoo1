// @vitest-environment jsdom
// DP1: a doua persoană a unei părți în „Document nou” — adăugată, completată și scoasă. Persoane fictive.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";

const PROPERTY_ID = "00000000-0000-4000-8000-000000000003";
const TEMPLATE_ID = "00000000-0000-4000-8000-000000000001";
const mock = vi.hoisted(() => ({
  mutationFn: null as null | (() => Promise<unknown>),
  runCreate: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock("@tanstack/react-router", () => ({ useNavigate: () => vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: () => mock.runCreate }));
vi.mock("@tanstack/react-query", () => ({
  useMutation: (options: { mutationFn: () => Promise<unknown> }) => {
    mock.mutationFn = options.mutationFn;
    return { mutate: vi.fn(), isPending: false, isError: false };
  },
  useQuery: ({ queryKey }: { queryKey: string[] }) => {
    const key = queryKey[0];
    if (key === "contract-templates") {
      return { data: [
        { id: TEMPLATE_ID, kind: "rent_agreement", name: "Închiriere", isPlatform: true },
        { id: "exclusive-template", kind: "exclusive_representation", name: "Exclusiv", isPlatform: true },
        { id: "commission-template", kind: "commission", name: "Comision", isPlatform: true },
        { id: "loan-template", kind: "loan_for_use", name: "Comodat", isPlatform: true },
        { id: "viewing-template", kind: "viewing", name: "Vizionare", isPlatform: true },
      ] };
    }
    if (key === "contract-properties") {
      return { data: [{
        id: PROPERTY_ID,
        title: "Apartament Test",
        reference: "HB-1",
        address: "Bd. Test 1",
        city: "București",
        county: "București",
        rooms: 2,
      }] };
    }
    if (key === "contract-number-series") return { data: [], isSuccess: true };
    if (key === "contract-contacts") return { data: [{ id: "contact-1", first_name: "Contact", last_name: "Fictiv", email: null, phone: null }] };
    return { data: [] };
  },
}));
vi.mock("@/hooks/use-session", () => ({
  useCurrentUser: () => ({ data: {
    email: "agent@test.local",
    profile: { full_name: "Agent Test" },
    organization: { id: "org-1", name: "Agenție Test" },
  } }),
}));
vi.mock("@/lib/contracts.functions", () => ({ createContract: {}, createReservationContract: {}, getContractReadiness: {}, getReservationFormContext: {}, listTemplates: {} }));
vi.mock("@/lib/contracts/numbering.functions", () => ({ getContractNumberSeries: {} }));
vi.mock("@/lib/contracts/contact-identity.functions", () => ({ getContactIdentity: {} }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/lib/errors", () => ({ toastError: mock.toastError }));
vi.mock("@/components/ui/sonner", () => ({ toast: { success: vi.fn(), warning: vi.fn() } }));
vi.mock("@/components/ui/dialog", () => ({
  Dialog: ({ children, open }: { children: ReactNode; open: boolean }) => open ? children : null,
  DialogContent: ({ children }: { children: ReactNode }) => <div>{children}</div>,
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
vi.mock("./IdScanPanel", () => ({ IdScanPanel: () => null }));
vi.mock("./InventoryEditor", () => ({ InventoryEditor: () => null }));
vi.mock("./C5Fields", () => ({ C5Fields: () => null }));

import { NewContractDialog } from "./NewContractDialog";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | null = null;
let host: HTMLDivElement | null = null;

function selectWithOption(value: string) {
  const select = [...(host?.querySelectorAll("select") ?? [])]
    .find((item) => [...item.options].some((option) => option.value === value));
  if (!select) throw new Error(`Selectorul cu opțiunea ${value} lipsește.`);
  return select;
}

async function renderDialog() {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root!.render(<NewContractDialog open onOpenChange={() => undefined} />));
}

beforeEach(() => {
  mock.mutationFn = null;
  mock.runCreate.mockReset();
  mock.toastError.mockReset();
});

afterEach(async () => {
  if (root) await act(async () => root!.unmount());
  root = null;
  host?.remove();
  host = null;
});


import { DUPLICATE_CNP } from "@/lib/contracts/co-parties";
import { cnp } from "@/lib/contracts/dp1-fixture";

const click = async (text: string) => {
  const button = [...host!.querySelectorAll("button")].find((item) => item.textContent?.trim() === text);
  if (!button) throw new Error(`Butonul „${text}” lipsește.`);
  await act(async () => button.dispatchEvent(new MouseEvent("click", { bubbles: true })));
};
const buttons = () => [...host!.querySelectorAll("button")].map((item) => item.textContent?.trim() ?? "");
const section = (title: string) => [...host!.querySelectorAll("section")].find((item) => item.querySelector("h3")?.textContent === title) ?? null;
const labels = (title: string) => [...section(title)!.querySelectorAll("label")].map((item) => item.textContent);
async function type(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  await act(async () => { setter.call(input, value); input.dispatchEvent(new Event("input", { bubbles: true })); });
}
/** Câmpurile unei părți, în ordinea din fereastră: 0 = nume, 1 = CNP. */
const fill = async (title: string, name: string, personalCode = "") => {
  const inputs = section(title)!.querySelectorAll("input");
  await type(inputs[0]!, name);
  if (personalCode) await type(inputs[1]!, personalCode);
};
async function chooseKind(kind: string) {
  const select = selectWithOption("exclusive_representation");
  await act(async () => { select.value = kind; select.dispatchEvent(new Event("change", { bubbles: true })); });
}
type Sent = { parties: { role: string; fullName: string; cnp?: string; contactId?: string }[]; requestId?: string; kind: string };
async function create(): Promise<Sent> {
  mock.runCreate.mockReset();
  mock.runCreate.mockResolvedValue({ id: "contract-1", identityWarning: null });
  await mock.mutationFn!();
  expect(mock.runCreate).toHaveBeenCalledTimes(1);
  return (mock.runCreate.mock.calls[0]![0] as { data: Sent }).data;
}
const withoutRequestId = ({ requestId: _ignored, ...rest }: Sent) => rest;
const CNP_A = cnp("900010112345");
const CNP_B = cnp("900020254321");
const CNP_C = cnp("900030398765");

describe("DP1 — a doua persoană în Document nou", () => {
  it("închiriere: al doilea chiriaș se adaugă cu aceleași câmpuri, pleacă în cerere și dispare la renunțare", async () => {
    await renderDialog();
    await type(host!.querySelector<HTMLInputElement>("#manual-property-address")!, "Str. Fictiva nr. 1, Orasul Test");
    await fill("1. Proprietar (locator)", "Ana Exemplu", CNP_A);
    await fill("2. Chiriaș (locatar)", "Ion Fictiv", CNP_B);
    expect(buttons()).toContain("Adaugă al doilea proprietar");
    expect(buttons()).toContain("Adaugă al doilea chiriaș");
    expect(buttons()).not.toContain("Renunță la a doua persoană");
    const before = await create();
    expect(before.parties.map((party) => party.role)).toEqual(["landlord", "tenant"]);

    await click("Adaugă al doilea chiriaș");
    expect(section("Al doilea chiriaș (locatar)")).not.toBeNull();
    expect(section("Al doilea proprietar (locator)")).toBeNull();
    expect(labels("Al doilea chiriaș (locatar)")).toEqual(labels("2. Chiriaș (locatar)"));
    expect(buttons()).not.toContain("Adaugă al doilea chiriaș");
    expect(buttons().filter((text) => text === "Renunță la a doua persoană")).toHaveLength(1);
    // Chiriașul se poate lega de un contact, deci și al doilea; proprietarul nu.
    const second = host!.querySelector('[data-second-person="tenant"]')!;
    expect(second.querySelector("select")).not.toBeNull();

    // Numele lipsă oprește crearea, ca la prima persoană.
    await expect(mock.mutationFn!()).rejects.toThrow("Completează numele tuturor părților.");
    await fill("Al doilea chiriaș (locatar)", "Dan Imaginar", CNP_C);
    const withSecond = await create();
    expect(withSecond.parties.map((party) => [party.role, party.fullName, party.cnp])).toEqual([
      ["landlord", "Ana Exemplu", CNP_A], ["tenant", "Ion Fictiv", CNP_B], ["tenant", "Dan Imaginar", CNP_C],
    ]);

    await click("Adaugă al doilea proprietar");
    expect(host!.querySelector('[data-second-person="landlord"]')!.querySelector("select")).toBeNull();
    await fill("Al doilea proprietar (locator)", "Mara Nascocita");
    expect((await create()).parties.map((party) => party.role)).toEqual(["landlord", "landlord", "tenant", "tenant"]);

    for (const _person of [1, 2]) await click("Renunță la a doua persoană");
    expect(section("Al doilea chiriaș (locatar)")).toBeNull();
    expect(section("Al doilea proprietar (locator)")).toBeNull();
    expect(buttons()).toContain("Adaugă al doilea chiriaș");
    // După renunțare, cererea este exact cea de dinainte.
    expect(withoutRequestId(await create())).toEqual(withoutRequestId(before));

    // Readăugată, a doua persoană pornește goală.
    await click("Adaugă al doilea chiriaș");
    expect(section("Al doilea chiriaș (locatar)")!.querySelector("input")!.value).toBe("");
  });

  it("același CNP la două persoane oprește crearea, fără CNP în mesaj", async () => {
    await renderDialog();
    await type(host!.querySelector<HTMLInputElement>("#manual-property-address")!, "Str. Fictiva nr. 1, Orasul Test");
    await fill("1. Proprietar (locator)", "Ana Exemplu", CNP_A);
    await fill("2. Chiriaș (locatar)", "Ion Fictiv", CNP_B);
    await click("Adaugă al doilea chiriaș");
    await fill("Al doilea chiriaș (locatar)", "Dan Imaginar", CNP_B);
    const refused = await mock.mutationFn!().catch((error: Error) => error);
    expect((refused as Error).message).toBe(DUPLICATE_CNP);
    expect((refused as Error).message).not.toContain(CNP_B);
    expect(mock.runCreate).not.toHaveBeenCalled();
  });

  it("fiecare tip oferă a doua persoană doar pentru părțile lui", async () => {
    await renderDialog();
    const offered = () => buttons().filter((text) => text.startsWith("Adaugă al doilea"));
    expect(offered()).toEqual(["Adaugă al doilea proprietar", "Adaugă al doilea chiriaș"]);
    await chooseKind("exclusive_representation");
    expect(offered()).toEqual(["Adaugă al doilea beneficiar"]);
    await chooseKind("loan_for_use");
    expect(offered()).toEqual(["Adaugă al doilea comodant", "Adaugă al doilea comodatar"]);
    await chooseKind("viewing");
    expect(offered()).toEqual(["Adaugă al doilea client"]);
    await chooseKind("commission");
    expect(offered()).toEqual(["Adaugă al doilea client"]);

    await fill("1. Client", "Ana Exemplu", CNP_A);
    await click("Adaugă al doilea client");
    expect(labels("Al doilea client")).toEqual(labels("1. Client"));
    await fill("Al doilea client", "Mara Nascocita", CNP_B);
    const sent = await create();
    expect(sent.kind).toBe("commission");
    expect(sent.parties.map((party) => [party.role, party.fullName])).toEqual([
      ["agent", "Agent Test"], ["client", "Ana Exemplu"], ["client", "Mara Nascocita"],
    ]);

    await chooseKind("exclusive_representation");
    await fill("Beneficiar", "Ion Fictiv");
    await click("Adaugă al doilea beneficiar");
    await fill("Al doilea beneficiar", "Dan Imaginar");
    expect((await create()).parties.map((party) => [party.role, party.fullName])).toEqual([
      ["agent", "Agent Test"], ["seller", "Ion Fictiv"], ["seller", "Dan Imaginar"],
    ]);
  });
});
