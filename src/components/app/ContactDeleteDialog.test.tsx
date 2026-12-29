// @vitest-environment jsdom
// CT1: fereastra dinaintea ștergerii contactelor — numărătorile, contractele care opresc ștergerea, numărul scris la
// peste 10 contacte și ce pleacă spre baza de date. Baza de date este simulată; contactele sunt inventate.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const mocks = vi.hoisted(() => ({ rpc: vi.fn(), toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: mocks.rpc } }));
vi.mock("@/components/ui/sonner", () => ({ toast: mocks.toast }));
vi.mock("@tanstack/react-router", () => ({ Link: ({ children, params }: { children: ReactNode; params: { id: string } }) => <a href={`/app/contracts/${params.id}`}>{children}</a> }));

import { ContactDeleteDialog } from "./ContactDeleteDialog";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const K = id(81);
const links = (contact: string, over: Record<string, unknown> = {}) => ({ contact_id: contact, leads: 0, properties: 0, requests: 0, contracts: 0, activities: 0, blocking_contract_id: null, blocking_contract_title: null, blocking_contract_status: null, ...over });
const BLOCK = { contracts: 1, blocking_contract_id: K, blocking_contract_title: "Fișă de vizionare trimisă", blocking_contract_status: "pending_signature" };

let client: QueryClient;
let done = vi.fn<(result: unknown) => void>();
let closed = vi.fn<(open: boolean) => void>();
async function open(ids: string[], preview: unknown[], result: unknown = { deleted: ids, skipped: [], missing: 0 }) {
  mocks.rpc.mockImplementation(async (name: string) => (name === "contact_delete_preview" ? { data: preview, error: null } : { data: result, error: null }));
  document.body.innerHTML = "";
  const host = document.createElement("div");
  document.body.appendChild(host);
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  done = vi.fn<(result: unknown) => void>(); closed = vi.fn<(open: boolean) => void>();
  const names = Object.fromEntries(ids.map((contact, n) => [contact, `Contact Inventat ${n + 1}`]));
  await act(async () => {
    createRoot(host).render(<QueryClientProvider client={client}><ContactDeleteDialog ids={ids} names={names} open onOpenChange={closed} onDone={done} /></QueryClientProvider>);
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
  await settled();
}
/** Așteaptă până când fereastra a terminat de citit legăturile. */
async function settled() {
  for (let turn = 0; turn < 100 && (dialog()?.textContent ?? "Se numără").includes("Se numără"); turn += 1) {
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 10)); });
  }
}
const dialog = () => document.querySelector('[data-testid="contact-delete-dialog"]') as HTMLElement;
const button = (text: string) => [...dialog().querySelectorAll("button")].find((b) => b.textContent?.startsWith(text)) as HTMLButtonElement | undefined;
const counts = () => [...dialog().querySelectorAll('[data-testid="contact-delete-links"] dt')].map((dt) => `${dt.textContent}: ${dt.nextElementSibling?.textContent}`);
const click = async (text: string) => { await act(async () => { button(text)!.click(); await new Promise((resolve) => setTimeout(resolve, 20)); }); };
const type = async (value: string) => {
  const input = dialog().querySelector("#contact-delete-count") as HTMLInputElement;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
};
const deleteCalls = () => mocks.rpc.mock.calls.filter(([name]) => name === "delete_contacts");

describe("Fereastra de ștergere a contactelor", () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it("un contact: arată cele cinci numărători și că ștergerea este definitivă, apoi șterge", async () => {
    await open([id(60)], [links(id(60), { leads: 2, properties: 1, requests: 1, contracts: 1, activities: 4 })]);
    expect(dialog().textContent).toContain("Ștergi contactul?");
    expect(dialog().textContent).toContain("Ștergerea este definitivă: contactul și datele lui de identitate nu mai pot fi recuperate.");
    expect(counts()).toEqual(["Lead-uri: 2", "Proprietăți (ca proprietar): 1", "Cereri: 1", "Contracte: 1", "Activități: 4"]);
    expect(dialog().querySelector("#contact-delete-count")).toBeNull();
    await click("Șterge definitiv");
    expect(deleteCalls()).toEqual([["delete_contacts", { _ids: [id(60)] }]]);
    expect(mocks.toast.success).toHaveBeenCalledWith("Contactul a fost șters.");
    expect(closed).toHaveBeenCalledWith(false);
    expect(done).toHaveBeenCalledWith({ deleted: [id(60)], skipped: [], missing: 0 });
  });

  it("după ștergere, lista, numărătorile și fișa sunt citite din nou", async () => {
    await open([id(60)], [links(id(60))]);
    const invalidate = vi.spyOn(client, "invalidateQueries");
    await click("Șterge definitiv");
    expect(invalidate.mock.calls.map(([filter]) => (filter as { queryKey: string[] }).queryKey)).toEqual([["contacts"], ["contacts-meta"], ["contacts-lead-counts"], ["contact"]]);
  });

  it("un contact dintr-un contract trimis la semnat: motivul și contractul apar, iar ștergerea nu se poate porni", async () => {
    await open([id(61)], [links(id(61), BLOCK)]);
    const blocked = dialog().querySelector('[data-testid="contact-delete-blocked"]')!;
    expect(blocked.textContent).toContain("Contactul nu poate fi șters acum.");
    expect(blocked.textContent).toContain("Contactul este parte în contractul „Fișă de vizionare trimisă”, trimis la semnat și nefinalizat.");
    expect(blocked.querySelector("a")?.getAttribute("href")).toBe(`/app/contracts/${K}`);
    expect(button("Șterge definitiv")).toBeUndefined();
    expect(button("Închide")).toBeTruthy();
    expect(deleteCalls()).toEqual([]);
  });

  it("mai multe contacte: cele oprite sunt numite și sărite, restul se șterg", async () => {
    const ids = [id(60), id(61), id(62)];
    await open(ids, [links(ids[0]!, { leads: 1 }), links(ids[1]!, BLOCK), links(ids[2]!, { activities: 2 })], { deleted: [ids[0], ids[2]], skipped: [{ id: ids[1], contractId: K, contractTitle: BLOCK.blocking_contract_title, contractStatus: BLOCK.blocking_contract_status }], missing: 0 });
    expect(dialog().textContent).toContain("Ștergi 3 contacte?");
    expect(dialog().querySelector('[data-testid="contact-delete-blocked"]')!.textContent).toContain("1 contact nu se șterge; restul se șterg.");
    expect(dialog().querySelector('[data-testid="contact-delete-blocked"]')!.textContent).toContain("Contact Inventat 2: Contactul este parte în contractul");
    await click("Șterge definitiv 2 contacte");
    expect(deleteCalls()).toEqual([["delete_contacts", { _ids: ids }]]);
    expect(mocks.toast.info).toHaveBeenCalledWith("Au fost șterse 2 contacte. 1 contact a fost sărit: este parte într-un contract nefinalizat.");
  });

  it("10 contacte: fără număr de scris", async () => {
    const ids = Array.from({ length: 10 }, (_, n) => id(100 + n));
    await open(ids, ids.map((contact) => links(contact)));
    expect(dialog().querySelector("#contact-delete-count")).toBeNull();
    expect(button("Șterge definitiv")!.disabled).toBe(false);
  });

  it("11 contacte: butonul rămâne oprit până când este scris exact numărul lor, care pleacă și spre server", async () => {
    const ids = Array.from({ length: 11 }, (_, n) => id(100 + n));
    await open(ids, ids.map((contact) => links(contact)));
    expect(dialog().textContent).toContain("Scrie numărul contactelor alese (11) ca să confirmi ștergerea.");
    expect(button("Șterge definitiv")!.disabled).toBe(true);
    await type("10");
    expect(button("Șterge definitiv")!.disabled).toBe(true);
    await type("11");
    expect(button("Șterge definitiv")!.disabled).toBe(false);
    await click("Șterge definitiv");
    expect(deleteCalls()).toEqual([["delete_contacts", { _ids: ids, _confirm_count: 11 }]]);
  });

  it("serverul refuză (de exemplu un agent): mesajul apare și nimic nu este arătat ca șters", async () => {
    await open([id(60)], [links(id(60))]);
    mocks.rpc.mockResolvedValue({ data: null, error: Object.assign(new Error("Doar administratorul agenției poate șterge contacte."), { code: "42501" }) });
    await click("Șterge definitiv");
    expect(mocks.toast.success).not.toHaveBeenCalled();
    expect(done).not.toHaveBeenCalled();
    expect(closed).not.toHaveBeenCalled();
  });

  it("legăturile nu pot fi citite: ștergerea nu se poate porni", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: new Error("nu merge") });
    document.body.innerHTML = "";
    const host = document.createElement("div");
    document.body.appendChild(host);
    await act(async () => {
      createRoot(host).render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><ContactDeleteDialog ids={[id(60)]} names={{}} open onOpenChange={() => undefined} /></QueryClientProvider>);
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    await settled();
    expect(dialog().textContent).toContain("Legăturile nu au putut fi citite.");
    expect(button("Șterge definitiv")!.disabled).toBe(true);
  });
});
