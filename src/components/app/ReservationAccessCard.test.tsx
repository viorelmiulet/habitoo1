// @vitest-environment jsdom
// RZ5 — cardul din Setări → Agenție: trei opțiuni, lista agenților la „Agenții aleși de mine”, bifele păstrate, rezumatul.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({
  saved: { mode: "admins", agents: [] as { id: string; name: string; selected: boolean }[] } as unknown,
  rpc: vi.fn(),
  mutationFn: null as null | (() => Promise<unknown>),
  onSuccess: null as null | ((value: unknown) => void),
}));
vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ setQueryData: vi.fn(), invalidateQueries: vi.fn() }),
  useQuery: () => ({ data: mock.saved, isPending: false, isError: false, refetch: vi.fn() }),
  useMutation: (options: { mutationFn: () => Promise<unknown>; onSuccess: (value: unknown) => void }) => {
    mock.mutationFn = options.mutationFn; mock.onSuccess = options.onSuccess;
    return { isPending: false, mutate: () => void options.mutationFn().then(options.onSuccess) };
  },
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: (...args: unknown[]) => mock.rpc(...args) } }));
vi.mock("@/components/ui/sonner", () => ({ toast: { success: vi.fn() } }));
vi.mock("@/lib/errors", () => ({ toastError: vi.fn() }));

import { ReservationAccessCard } from "./ReservationAccessCard";
import { readReservationAccess } from "@/lib/contracts/reservation-access";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
class ResizeObserverStub { observe() {} unobserve() {} disconnect() {} }
(globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = ResizeObserverStub;

const AGENTS = [{ id: "a1", name: "Ana Exemplu", selected: false }, { id: "a2", name: "Bogdan Fictiv", selected: false }, { id: "a3", name: "Carmen Născocită", selected: false }];
let root: Root | null = null;
let host: HTMLDivElement | null = null;
async function render(saved: unknown) {
  mock.saved = readReservationAccess(saved);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root!.render(<ReservationAccessCard organizationId="org-1" />));
}
beforeEach(() => { mock.rpc.mockReset(); mock.rpc.mockImplementation(async (_name: string, args: { _mode: string; _agents: string[] }) => ({ data: { mode: args._mode, agents: AGENTS.map((agent) => ({ ...agent, selected: args._agents.includes(agent.id) })) }, error: null })); });
afterEach(async () => { if (root) await act(async () => root!.unmount()); root = null; host?.remove(); host = null; });

const radios = () => [...host!.querySelectorAll<HTMLButtonElement>("[role='radio']")];
const boxes = () => [...host!.querySelectorAll<HTMLButtonElement>("[role='checkbox']")];
const summary = () => host!.querySelector("[data-reservation-access-summary]")!.textContent;
const saveButton = () => [...host!.querySelectorAll("button")].find((button) => button.textContent === "Salvează alegerea")!;
const click = (node: HTMLElement) => act(async () => { node.click(); });
const pick = (label: string) => click(radios().find((radio) => radio.textContent === label)!);

describe("RZ5 cardul „Cine poate folosi contractul de rezervare”", () => {
  it("o agenție fără nicio alegere: „Doar administratorii” este activă, fără listă, cu rezumatul „Niciun agent nu are acces.”", async () => {
    await render({ agents: AGENTS });
    expect(host!.querySelector("h2")!.textContent).toBe("Cine poate folosi contractul de rezervare");
    expect(host!.textContent).toContain("Administratorii îl pot folosi mereu. Contractele deja create rămân la agenții lor.");
    expect(radios().map((radio) => [radio.textContent, radio.getAttribute("aria-checked")])).toEqual([["Doar administratorii", "true"], ["Agenții aleși de mine", "false"], ["Toți agenții", "false"]]);
    expect(boxes()).toHaveLength(0);
    expect(summary()).toBe("Niciun agent nu are acces.");
    expect(saveButton().disabled).toBe(true);
  });
  it("„Agenții aleși de mine” arată agenții cu bifă; bifele rămân când administratorul trece la altă opțiune și revine", async () => {
    await render({ agents: AGENTS });
    await pick("Agenții aleși de mine");
    expect(boxes().map((box) => box.textContent)).toEqual(["Ana Exemplu", "Bogdan Fictiv", "Carmen Născocită"]);
    expect(summary()).toBe("Niciun agent nu are acces.");
    await click(boxes()[0]!);
    expect(summary()).toBe("1 agent are acces.");
    await click(boxes()[2]!);
    expect(summary()).toBe("2 agenți au acces.");
    await pick("Toți agenții");
    expect(boxes()).toHaveLength(0);
    expect(summary()).toBe("Toți agenții au acces, inclusiv cei adăugați de acum înainte.");
    await pick("Doar administratorii");
    expect(summary()).toBe("Niciun agent nu are acces.");
    await pick("Agenții aleși de mine");
    expect(boxes().map((box) => box.getAttribute("aria-checked"))).toEqual(["true", "false", "true"]);
    expect(summary()).toBe("2 agenți au acces.");
  });
  it("nimic nu se schimbă până la „Salvează alegerea”, care trimite opțiunea și lista bifată", async () => {
    await render({ mode: "selected", agents: AGENTS.map((agent, index) => ({ ...agent, selected: index === 1 })) });
    expect(summary()).toBe("1 agent are acces.");
    await click(boxes()[0]!);
    expect(mock.rpc).not.toHaveBeenCalled();
    await click(saveButton());
    expect(mock.rpc).toHaveBeenCalledTimes(1);
    expect(mock.rpc.mock.calls[0]![0]).toBe("reservation_access_set");
    const sent = mock.rpc.mock.calls[0]![1] as { _mode: string; _agents: string[] };
    expect([sent._mode, [...sent._agents].sort()]).toEqual(["selected", ["a1", "a2"]]);
  });
});
