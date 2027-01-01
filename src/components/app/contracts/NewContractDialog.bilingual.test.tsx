// @vitest-environment jsdom
// BI4: câmpul „A doua limbă” din „Document nou”. Date fictive; nimic nu pleacă la server sau la AI.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";

const PROPERTY_ID = "00000000-0000-4000-8000-000000000003";
const TEMPLATE_ID = "00000000-0000-4000-8000-000000000001";
const mock = vi.hoisted(() => ({
  mutationFn: null as null | (() => Promise<unknown>),
  onError: null as null | ((error: Error) => void),
  onOpenChange: null as unknown as (value: boolean) => void,
  runCreate: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock("@tanstack/react-router", () => ({ useNavigate: () => vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: () => mock.runCreate }));
vi.mock("@tanstack/react-query", () => ({
  useMutation: (options: { mutationFn: () => Promise<unknown>; onError: (error: Error) => void }) => {
    mock.mutationFn = options.mutationFn;
    mock.onError = options.onError;
    return { mutate: vi.fn(), isPending: false, isError: false };
  },
  useQuery: ({ queryKey }: { queryKey: string[] }) => {
    const key = queryKey[0];
    if (key === "contract-templates") {
      return { data: [
        { id: TEMPLATE_ID, kind: "rent_agreement", name: "Închiriere", isPlatform: true },
        { id: "exclusive-template", kind: "exclusive_representation", name: "Exclusiv", isPlatform: true },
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
  mock.onOpenChange = vi.fn();
  await act(async () => root!.render(<NewContractDialog open onOpenChange={mock.onOpenChange} />));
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


class ResizeObserverStub { observe() {} unobserve() {} disconnect() {} }
(globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = ResizeObserverStub;
Element.prototype.scrollIntoView = () => undefined;

const HINT = "Contractul va fi în română și în engleză. Durează mai mult, pentru că se traduce tot textul.";
const setInput = async (input: HTMLInputElement, value: string) => {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
};
const languageButton = () => host!.querySelector<HTMLButtonElement>('button[role="combobox"]')!;
const nameInputs = () => [...host!.querySelectorAll("label")].filter((label) => label.textContent === "Nume complet")
  .map((label) => label.parentElement!.parentElement!.querySelector("input")!);

async function fillRental() {
  await setInput(host!.querySelector<HTMLInputElement>("#manual-property-address")!, "Str. Inventata nr. 5, Orasul Test");
  const [landlord, tenant] = nameInputs();
  await setInput(landlord!, "Ana Exemplu");
  await setInput(tenant!, "Ion Fictiv");
}
async function chooseLanguage(name: string) {
  await act(async () => languageButton().click());
  const option = [...document.querySelectorAll("[cmdk-item]")].find((item) => item.textContent?.startsWith(name));
  if (!option) throw new Error(`Limba ${name} lipsește din listă.`);
  await act(async () => (option as HTMLElement).click());
}

describe("BI4 — „A doua limbă” în Document nou", () => {
  it("implicit „Fără (doar în română)”: fără text ajutător, iar cererea nu are a doua limbă", async () => {
    await renderDialog();
    expect([...host!.querySelectorAll("label")].some((label) => label.textContent === "A doua limbă")).toBe(true);
    expect(languageButton().textContent).toBe("Fără (doar în română)");
    expect(host!.textContent).not.toContain("Durează mai mult");
    await fillRental();
    mock.runCreate.mockResolvedValue({ id: "contract-1", identityWarning: null });
    await mock.mutationFn!();
    expect(mock.runCreate).toHaveBeenCalledTimes(1);
    const sent = mock.runCreate.mock.calls[0]![0].data as Record<string, unknown>;
    expect("secondLanguage" in sent).toBe(false);
    expect(sent["kind"]).toBe("rent_agreement");
  });

  it("lista are toate limbile, cu engleza prima, și arată textul despre durată", async () => {
    await renderDialog();
    await act(async () => languageButton().click());
    const items = [...document.querySelectorAll("[cmdk-item]")].map((item) => item.textContent ?? "");
    expect(items).toHaveLength(33);
    expect(items[0]).toBe("Fără (doar în română)");
    expect(items[1]).toContain("Engleză");
    expect(document.querySelector("[cmdk-input]")).not.toBeNull();
    const english = [...document.querySelectorAll("[cmdk-item]")][1] as HTMLElement;
    await act(async () => english.click());
    expect(languageButton().textContent).toContain("Engleză");
    expect(host!.textContent).toContain(HINT);
  });

  it("traducere eșuată: fereastra rămâne deschisă cu datele completate, iar reîncercarea păstrează aceeași cerere", async () => {
    await renderDialog();
    await fillRental();
    await chooseLanguage("Engleză");
    const failure = new Error("Serviciul de traducere nu este disponibil acum. Contractul nu a fost tradus; încearcă din nou.");
    mock.runCreate.mockRejectedValueOnce(failure);
    await expect(mock.mutationFn!()).rejects.toThrow("Serviciul de traducere nu este disponibil acum.");
    await act(async () => mock.onError!(failure));
    expect(mock.toastError).toHaveBeenCalledWith(failure);
    expect(mock.onOpenChange).not.toHaveBeenCalled();
    expect(host!.querySelector<HTMLInputElement>("#manual-property-address")!.value).toBe("Str. Inventata nr. 5, Orasul Test");
    expect(nameInputs().map((input) => input.value)).toEqual(["Ana Exemplu", "Ion Fictiv"]);
    expect(languageButton().textContent).toContain("Engleză");

    mock.runCreate.mockResolvedValue({ id: "contract-1", identityWarning: null });
    await mock.mutationFn!();
    const [first, second] = mock.runCreate.mock.calls.map((call) => call[0].data as Record<string, unknown>);
    expect(first!["secondLanguage"]).toBe("en");
    expect(first!["requestId"]).toMatch(/^[0-9a-f-]{36}$/);
    // Aceeași cerere retrimisă = același identificator, deci serverul nu creează două contracte.
    expect(second).toEqual(first);

    await setInput(nameInputs()[1]!, "Ion Nascocit");
    await mock.mutationFn!();
    const third = mock.runCreate.mock.calls[2]![0].data as Record<string, unknown>;
    expect(third["requestId"]).not.toBe(first!["requestId"]);
  });
});
