// @vitest-environment jsdom
// CR2: mesajele despre datele agenției și starea firmei, de la deschiderea ferestrei „Document nou”. Date fictive.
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
  readiness: { blocked: null, warning: null, templates: {} } as { blocked: string | null; warning: string | null; templates: Record<string, string> },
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
    if (key === "contract-readiness") return { data: mock.readiness };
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

const GAP = "Contractul nu poate fi creat: din datele agenției lipsește reprezentantul legal. Cere administratorului să completeze în Setări → Agenție.";
const STRUCK = "Firma agenției apare radiată la ANAF, de aceea nu se pot crea contracte noi.";
const INACTIVE = "Firma agenției apare inactivă fiscal la ANAF. Poți continua, dar verifică situația firmei înainte de semnare.";
const createButton = () => [...host!.querySelectorAll("button")].find((button) => button.textContent?.includes("Creează contractul"))!;
const alerts = () => [...host!.querySelectorAll('[role="alert"]')].map((node) => node.textContent);

describe("CR2 — datele agenției și starea firmei în Document nou", () => {
  beforeEach(() => { mock.readiness = { blocked: null, warning: null, templates: {} }; });

  it("agenție cu toate datele: niciun mesaj, butonul de creare este activ", async () => {
    await renderDialog();
    expect(alerts()).toEqual([]);
    expect(host!.querySelector('[role="status"]')).toBeNull();
    expect(createButton().disabled).toBe(false);
  });

  it("date lipsă pentru tipul ales: mesajul apare de la deschidere și crearea este oprită", async () => {
    mock.readiness = { blocked: null, warning: null, templates: { [TEMPLATE_ID]: GAP } };
    await renderDialog();
    expect(alerts()).toEqual([GAP]);
    expect(createButton().disabled).toBe(true);
  });

  it("date lipsă doar pentru alt tip: tipul ales nu este blocat", async () => {
    mock.readiness = { blocked: null, warning: null, templates: { "exclusive-template": GAP } };
    await renderDialog();
    expect(alerts()).toEqual([]);
    expect(createButton().disabled).toBe(false);
  });

  it("firmă radiată: motivul apare și crearea este oprită, la orice tip", async () => {
    mock.readiness = { blocked: STRUCK, warning: null, templates: {} };
    await renderDialog();
    expect(alerts()).toEqual([STRUCK]);
    expect(createButton().disabled).toBe(true);
  });

  it("firmă inactivă fiscal: avertisment vizibil, crearea rămâne posibilă", async () => {
    mock.readiness = { blocked: null, warning: INACTIVE, templates: {} };
    await renderDialog();
    expect(alerts()).toEqual([]);
    expect(host!.querySelector('[role="status"]')?.textContent).toBe(INACTIVE);
    expect(createButton().disabled).toBe(false);
  });
});
