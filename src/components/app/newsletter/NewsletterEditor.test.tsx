// @vitest-environment jsdom
/** NW2 — editorul de newsletter, fără rețea și fără niciun e-mail: totul trece prin `api`, înlocuit aici. */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }));
vi.mock("@/components/ui/sonner", () => ({ toast }));

import { NewsletterEditor, type NewsletterApi } from "./NewsletterEditor";
import type { NewsletterDraft, NewsletterRow } from "@/lib/announcements/templates";

const ID = "11111111-1111-4111-8111-111111111111";
const row = (over: Partial<NewsletterRow> = {}): NewsletterRow => ({
  id: ID, category: "features", subject: "", body: "", button_label: null, button_url: null, cover_path: null, cover_alt: null,
  materials: [], sections: [], audience: "admins", organization_ids: null, in_app: true, scheduled_at: null, ...over,
});
const filled = [
  { type: "titlu", label: "Funcții noi", title: "Exemplu de versiune", subtitle: "", habi: true },
  { type: "text", text: "Primul text." },
  { type: "text", text: "Al doilea text." },
  { type: "buton", label: "Deschide Habitoo", url: "https://crm.habitoo.ro/app" },
];
let host: HTMLDivElement, root: Root, api: { [K in keyof NewsletterApi]: NewsletterApi[K] } & { save: ReturnType<typeof vi.fn>; sendTest: ReturnType<typeof vi.fn>; send: ReturnType<typeof vi.fn>; schedule: ReturnType<typeof vi.fn>; recipients: ReturnType<typeof vi.fn>; habi: ReturnType<typeof vi.fn> };
const saves = () => api.save.mock.calls.map((c) => c[0] as NewsletterDraft);
beforeEach(() => {
  vi.clearAllMocks(); vi.useFakeTimers({ shouldAdvanceTime: true });
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
  api = {
    save: vi.fn(async () => undefined), recipients: vi.fn(async () => ({ recipients: 13, unsubscribed: 0, agencies: 13 })), agencies: async () => [],
    upload: async () => { throw new Error("fără fișiere în test"); }, cleanup: async () => undefined,
    sendTest: vi.fn(async () => "superadmin@exemplu.test"), schedule: vi.fn(async () => undefined), send: vi.fn(async () => 13), remove: async () => undefined, habi: vi.fn(async () => ({ ok: false as const, kind: "error" as const, message: "x" })),
  };
});
afterEach(() => { act(() => root.unmount()); host.remove(); document.body.innerHTML = ""; vi.useRealTimers(); });

const tick = (ms = 0) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
async function show(r: NewsletterRow) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => { root.render(<QueryClientProvider client={client}><NewsletterEditor row={r} api={api} onChanged={() => undefined} onDeleted={() => undefined} /></QueryClientProvider>); });
  await tick(20);
}
const button = (name: string | RegExp, within: ParentNode = document.body) => {
  const found = [...within.querySelectorAll("button")].find((b) => { const n = b.getAttribute("aria-label") ?? b.textContent ?? ""; return typeof name === "string" ? n.trim() === name : name.test(n); });
  if (!found) throw new Error(`Butonul „${name}” lipsește: ${[...within.querySelectorAll("button")].map((b) => b.getAttribute("aria-label") ?? b.textContent).join(" | ")}`);
  return found;
};
const click = (el: Element) => act(async () => { el.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
async function type(el: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  await act(async () => { Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, value); el.dispatchEvent(new Event("input", { bubbles: true })); });
}
const order = () => [...host.querySelectorAll("ol > li")].map((li) => `${li.getAttribute("data-section")}:${li.querySelector("[data-summary]")?.textContent?.trim()}`);
const status = () => host.querySelector('[data-testid="save-status"]')!.textContent;

it("arată cardurile în ordinea din model, numărul de destinatari și felul mesajului", async () => {
  await show(row());
  expect([...host.querySelectorAll("section h2")].map((h) => h.textContent)).toEqual(["Alege modelul", "Spune-i lui Habi ce vrei să anunți", "Conținut", "Cui trimiți"]);
  expect(host.querySelector('[data-testid="recipient-count"]')!.textContent).toContain("13 destinatari din 13 agenții.");
  expect(button("Trimite la 13 agenții")).toBeTruthy();
  expect(host.querySelector('[data-testid="unsubscribe-note"]')!.textContent).toContain("are link de dezabonare");
  expect(status()).toBe("Ciornă · salvată");
});

it("un model pune secțiunile de pornire, schimbă categoria și spune dacă mesajul are dezabonare; peste conținut cere confirmare", async () => {
  await show(row());
  await click(button(/^Anunț important/));
  expect(order().map((x) => x.split(":")[0])).toEqual(["titlu", "text"]);
  expect(host.querySelector('[data-testid="unsubscribe-note"]')!.textContent).toContain("nu are link de dezabonare");
  expect(host.querySelector('[data-testid="placeholder-note"]')!.textContent).toContain("2 secțiuni au încă texte de completat.");
  // Mentenanța rămâne disponibilă și schimbă eticheta din zona de titlu.
  await click(button("Mentenanță"));
  await tick(900);
  expect(saves().at(-1)!.category).toBe("maintenance");
  expect(saves().at(-1)!.sections[0]).toMatchObject({ type: "titlu", label: "Mentenanță" });
  // Al doilea model nu înlocuiește nimic fără confirmare.
  await click(button(/^Portal nou/));
  expect(document.body.textContent).toContain("Înlocuiești conținutul cu modelul?");
  expect(order()).toHaveLength(2);
  await click(button("Păstrează conținutul"));
  expect(order()).toHaveLength(2);
  await click(button(/^Portal nou/));
  await click(button("Înlocuiește"));
  expect(order().map((x) => x.split(":")[0])).toEqual(["titlu", "text", "lista", "buton"]);
  await tick(900);
  expect(saves().at(-1)!.category).toBe("portals");
});

it("secțiunile se adaugă, se modifică pe loc, se mută cu butoane și cu tastatura și se șterg", async () => {
  await show(row({ subject: "Exemplu", sections: filled }));
  expect(order()).toEqual(["titlu:Exemplu de versiune", "text:Primul text.", "text:Al doilea text.", "buton:Deschide Habitoo"]);
  // Titlul rămâne primul: nimic nu poate urca peste el.
  expect(button("Mută mai sus: Text").disabled).toBe(true);
  await click([...host.querySelectorAll('button[aria-label="Mută mai jos: Text"]')][0]!);
  expect(order()[2]).toBe("text:Primul text.");
  // Cu tastatura, pe mânerul secțiunii; focusul rămâne pe secțiunea mutată.
  const handle = host.querySelectorAll("ol > li")[2]!.querySelector("button")!;
  await act(async () => { handle.focus(); handle.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })); });
  expect(order()).toEqual(["titlu:Exemplu de versiune", "text:Al doilea text.", "buton:Deschide Habitoo", "text:Primul text."]);
  expect(document.activeElement).toBe(host.querySelectorAll("ol > li")[3]!.querySelector("button"));
  expect(host.querySelector('p[aria-live="polite"].sr-only')!.textContent).toBe("Text: acum pe locul 4 din 4.");
  // Adăugare: secțiunea nouă se deschide pe loc, cu text de completat.
  await click(button("Text"));
  expect(order()).toHaveLength(5);
  const area = host.querySelector("ol textarea") as HTMLTextAreaElement;
  expect(area.value).toBe("Scrie aici textul.");
  await type(area, "Text scris pe loc.");
  expect(order()[4]).toBe("text:Text scris pe loc.");
  // Ștergere, cu „Anulează”.
  await click(button("Șterge: Buton"));
  expect(order()).toHaveLength(4);
  expect(toast).toHaveBeenCalledWith("Secțiunea „Buton” a fost ștearsă.", expect.objectContaining({ action: expect.objectContaining({ label: "Anulează" }) }));
  await tick(900);
  expect(saves().at(-1)!.sections.map((s) => s.type)).toEqual(["titlu", "text", "text", "text"]);
});

it("ciorna se salvează singură, spune când nu s-a salvat și nu trimite testul cu o versiune nesalvată", async () => {
  await show(row({ subject: "Exemplu", sections: filled }));
  await type(host.querySelector("#nw-subject") as HTMLInputElement, "Exemplu nou");
  expect(status()).toBe("Ciornă · se salvează…");
  await tick(900);
  expect(saves().at(-1)!.subject).toBe("Exemplu nou");
  expect(status()).toBe("Ciornă · salvată");
  // Eșec: starea rămâne vizibilă, cu motivul și cu „Reîncearcă”.
  api.save.mockRejectedValue(new Error("Verifică legătura la internet și încearcă din nou."));
  await type(host.querySelector("#nw-subject") as HTMLInputElement, "Exemplu și mai nou");
  await tick(900);
  expect(status()).toBe("Ciornă · nu s-a salvat");
  expect(host.textContent).toContain("Verifică legătura la internet și încearcă din nou.");
  await click(button("Trimite-mi un test"));
  await tick(20);
  expect(api.sendTest).not.toHaveBeenCalled();
  expect(toast.error).toHaveBeenCalledWith(expect.stringContaining("Ciorna nu s-a salvat"));
  // După reîncercare, testul pleacă exact cu versiunea salvată.
  api.save.mockResolvedValue(undefined);
  await click(button("Reîncearcă"));
  await tick(20);
  expect(status()).toBe("Ciornă · salvată");
  await click(button("Trimite-mi un test"));
  await tick(20);
  expect(api.sendTest).toHaveBeenCalledTimes(1);
  expect(api.sendTest.mock.calls[0]![0]).toMatchObject({ subject: saves().at(-1)!.subject, sections: saves().at(-1)!.sections });
  expect(toast.success).toHaveBeenCalledWith("Testul a fost trimis la superadmin@exemplu.test.");
});

it("un mesaj cu texte de completat nu se poate trimite; după completare cere confirmare cu numărul de destinatari", async () => {
  await show(row({ subject: "Exemplu" }));
  await click(button(/^Anunț important/));
  await tick(20);
  await click(button("Trimite la 13 agenții"));
  await tick(20);
  expect(host.querySelector('ul[role="alert"]')!.textContent).toContain("Secțiunea 1 (Titlu) are încă un text de completat.");
  expect(document.body.textContent).not.toContain("Trimiți către");
  expect(api.send).not.toHaveBeenCalled();
  // Completăm cele două secțiuni.
  await click(host.querySelectorAll("ol > li button[aria-expanded]")[0]!);
  const inputs = [...host.querySelectorAll("ol input")] as HTMLInputElement[];
  await type(inputs[1]!, "Lucrări programate");
  await type(host.querySelector("ol textarea") as HTMLTextAreaElement, "Joi seara, timp de o oră.");
  await click(host.querySelectorAll("ol > li button[aria-expanded]")[1]!);
  await type(host.querySelector("ol textarea") as HTMLTextAreaElement, "Bună, {prenume},\n\nPlatforma se oprește o oră.");
  expect(host.querySelector('[data-testid="placeholder-note"]')).toBeNull();
  await click(button("Trimite la 13 agenții"));
  await tick(20);
  expect(document.body.textContent).toContain("Trimiți către 13 destinatari din 13 agenții?");
  expect(api.send).not.toHaveBeenCalled();
  // Trimiterea a așteptat salvarea ultimei versiuni.
  expect(saves().at(-1)!.sections[0]).toMatchObject({ title: "Lucrări programate" });
  await click(button("Trimite", document.querySelector('[role="alertdialog"]')!));
  await tick(20);
  expect(api.send).toHaveBeenCalledTimes(1);
});

it("o comunicare veche se deschide cu textul ei și trece la secțiuni fără pierderi", async () => {
  await show(row({ subject: "Mesaj vechi", body: "## Titlu vechi\n\nUn paragraf vechi.", button_label: "Vezi", button_url: "https://www.habitoo.ro" }));
  expect(host.querySelector('[data-testid="legacy-content"]')).toBeTruthy();
  expect((host.querySelector("#nw-body") as HTMLTextAreaElement).value).toBe("## Titlu vechi\n\nUn paragraf vechi.");
  await click(button("Treci la secțiuni"));
  expect(order()).toEqual(["titlu:Mesaj vechi", "text:## Titlu vechi Un paragraf vechi.", "buton:Vezi"]);
  await tick(900);
  const last = saves().at(-1)!;
  expect(last.sections).toEqual([
    { type: "titlu", label: "", title: "Mesaj vechi", subtitle: "", habi: false },
    { type: "text", text: "## Titlu vechi\n\nUn paragraf vechi." },
    { type: "buton", label: "Vezi", url: "https://www.habitoo.ro" },
  ]);
  expect(last.buttonLabel).toBe("");
});

/* ---- NW3: „Scrie cu Habi” ---- */
const proposal = {
  subject: "Agenda nouă de vizionări",
  sections: [
    { type: "titlu", label: "Funcții noi", title: "Agenda nouă de vizionări", subtitle: "Vezi vizionările zilei într-un singur loc.", habi: true },
    { type: "text", text: "Bună, {prenume},\n\nAm adăugat o agendă a vizionărilor." },
  ],
};
const ideasField = () => host.querySelector("#nw-ideas") as HTMLTextAreaElement;

it("propunerea lui Habi apare lângă textul actual; „Renunță” nu schimbă nimic, „Folosește” o pune în ciornă, „Anulează” aduce versiunea dinainte", async () => {
  await show(row({ subject: "Exemplu", sections: filled }));
  expect(button("Scrie cu Habi").disabled).toBe(true);
  api.habi.mockResolvedValue({ ok: true, proposal });
  await type(ideasField(), "Am adăugat o agendă a vizionărilor.");
  await tick(900);
  const before = api.save.mock.calls.length;
  await click(button("Scrie cu Habi"));
  await tick(20);
  expect(api.habi).toHaveBeenCalledWith(expect.objectContaining({ mode: "write", ideas: "Am adăugat o agendă a vizionărilor.", template: "version", subject: "Exemplu" }));
  const panel = host.querySelector('[data-testid="habi-proposal"]')!;
  expect(panel.textContent).toContain("Textul actual");
  expect(panel.textContent).toContain("Primul text.");
  expect(panel.textContent).toContain("Agenda nouă de vizionări");
  // Până la „Folosește”, ciorna și salvarea rămân neatinse.
  await tick(900);
  expect(order()[0]).toBe("titlu:Exemplu de versiune");
  expect(api.save.mock.calls.length).toBe(before);
  await click(button("Renunță"));
  expect(host.querySelector('[data-testid="habi-proposal"]')).toBeNull();
  expect(order()).toHaveLength(4);
  // A doua oară o folosim.
  await click(button("Scrie cu Habi"));
  await tick(20);
  await click(button("Folosește"));
  expect((host.querySelector("#nw-subject") as HTMLInputElement).value).toBe("Agenda nouă de vizionări");
  expect(order()).toEqual(["titlu:Agenda nouă de vizionări", "text:Bună, {prenume}, Am adăugat o agendă a vizi…"]);
  await tick(900);
  expect(saves().at(-1)!.subject).toBe("Agenda nouă de vizionări");
  // „Anulează” readuce exact versiunea dinainte.
  await click(button("Anulează", host.querySelector('[data-testid="habi-undo"]')!));
  expect((host.querySelector("#nw-subject") as HTMLInputElement).value).toBe("Exemplu");
  expect(order()).toEqual(["titlu:Exemplu de versiune", "text:Primul text.", "text:Al doilea text.", "buton:Deschide Habitoo"]);
  await tick(900);
  expect(saves().at(-1)!.sections).toEqual(filled);
  // Habi nu a trimis și nu a programat nimic.
  expect(api.send).not.toHaveBeenCalled();
  expect(api.schedule).not.toHaveBeenCalled();
  expect(api.sendTest).not.toHaveBeenCalled();
});

it("la eroare, la limită sau când lipsesc idei apare mesajul, iar ciorna rămâne neatinsă", async () => {
  await show(row({ subject: "Exemplu", sections: filled }));
  await type(ideasField(), "Câteva idei de exemplu.");
  await tick(900);
  const before = api.save.mock.calls.length;
  api.habi.mockResolvedValueOnce({ ok: false, kind: "error", message: "Habi nu a răspuns la timp. Ciorna a rămas neschimbată; încearcă din nou." });
  await click(button("Scrie cu Habi"));
  await tick(20);
  expect(host.querySelector('[data-testid="habi-note"]')!.textContent).toBe("Habi nu a răspuns la timp. Ciorna a rămas neschimbată; încearcă din nou.");
  api.habi.mockResolvedValueOnce({ ok: false, kind: "missing", message: "Spune ce s-a schimbat." });
  await click(button("Mai scurt"));
  await tick(20);
  expect(host.querySelector('[data-testid="habi-note"]')!.textContent).toBe("Habi are nevoie de mai multe idei. Spune ce s-a schimbat.");
  // Și o cădere a legăturii se vede ca mesaj, nu ca ecran stricat.
  api.habi.mockRejectedValueOnce(new Error("rețea"));
  await click(button("Mai prietenos"));
  await tick(20);
  expect(host.querySelector('[data-testid="habi-note"]')!.textContent).toContain("Ciorna a rămas neschimbată");
  await tick(900);
  expect(host.querySelector('[data-testid="habi-proposal"]')).toBeNull();
  expect(order()).toEqual(["titlu:Exemplu de versiune", "text:Primul text.", "text:Al doilea text.", "buton:Deschide Habitoo"]);
  expect(api.save.mock.calls.length).toBe(before);
});
