// @vitest-environment jsdom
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

describe("CI1 — câmpuri manuale în Document nou", () => {
  it("apar doar la închiriere fără proprietate și dispar la alegerea unei proprietăți", async () => {
    await renderDialog();

    const address = host!.querySelector<HTMLInputElement>("#manual-property-address");
    const rooms = host!.querySelector<HTMLInputElement>("#manual-rooms");
    expect(address).not.toBeNull();
    expect(address!.required).toBe(true);
    expect(address!.maxLength).toBe(300);
    expect(address!.placeholder).toBe("Str. …, nr. …, bl. …, ap. …, localitate, județ");
    expect(rooms).not.toBeNull();
    expect(rooms!.required).toBe(false);
    expect(rooms!.maxLength).toBe(20);

    const property = selectWithOption(PROPERTY_ID);
    await act(async () => {
      property.value = PROPERTY_ID;
      property.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(host!.querySelector("#manual-property-address")).toBeNull();
    expect(host!.querySelector("#manual-rooms")).toBeNull();

    await act(async () => {
      property.value = "none";
      property.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(host!.querySelector("#manual-property-address")).not.toBeNull();

    const kind = selectWithOption("exclusive_representation");
    await act(async () => {
      kind.value = "exclusive_representation";
      kind.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(host!.querySelector("#manual-property-address")).toBeNull();
    expect(host!.querySelector("#manual-rooms")).toBeNull();
  });

  it("oprește crearea din dialog când adresa manuală este goală", async () => {
    await renderDialog();
    expect(mock.mutationFn).not.toBeNull();
    await expect(mock.mutationFn!()).rejects.toThrow("Completează adresa imobilului.");
    expect(mock.runCreate).not.toHaveBeenCalled();
  });
});
