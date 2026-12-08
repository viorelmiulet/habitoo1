// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { execSync } from "node:child_process";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { STATUS_CONFIRM_MS, StatusButton, SuccessCheck, useSuccessMarks } from "@/components/motion";
import { publishJobCelebrates } from "@/lib/portals/publish-success";
import { WhatsappConversation } from "@/components/app/whatsapp/WhatsappConversation";
import { getWhatsappConversation, sendWhatsappTextMessage } from "@/lib/whatsapp/messaging.functions";

vi.mock("@tanstack/react-start", async (original) => ({
  ...await original<typeof import("@tanstack/react-start")>(),
  useServerFn: (fn: unknown) => fn,
}));
vi.mock("@tanstack/react-router", () => ({ Link: ({ children, to }: { children: unknown; to: string }) => <a href={to}>{children as never}</a> }));
vi.mock("@/components/ui/sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), message: vi.fn() } }));
vi.mock("@/hooks/use-whatsapp-doorbell", () => ({ WHATSAPP_QUERY_ROOT: "whatsapp", useWhatsappDoorbell: vi.fn() }));
vi.mock("@/lib/whatsapp/messaging.functions", () => ({
  getWhatsappConversation: vi.fn(),
  sendWhatsappTextMessage: vi.fn(),
  sendWhatsappTemplateMessage: vi.fn(),
  listWhatsappTemplates: vi.fn(),
}));
vi.mock("@/lib/whatsapp/inbox.functions", () => ({ markWhatsappConversationRead: vi.fn(async () => ({ ok: true })) }));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let root: Root | null = null;
let host: HTMLElement;
const mount = (node: React.ReactNode) => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root!.render(node));
};
afterEach(() => {
  if (root) act(() => root!.unmount());
  root = null;
  document.body.innerHTML = "";
  vi.useRealTimers();
  vi.clearAllMocks();
});

const css = readFileSync("src/styles.css", "utf8");
const crm = css.slice(css.indexOf("/* motion-crm:start"), css.indexOf("/* motion-crm:end */"));
const reducedCss = crm.slice(crm.indexOf("@media (prefers-reduced-motion: reduce)"));
const source = (path: string) => readFileSync(path, "utf8");

describe("<SuccessCheck>", () => {
  it("bifa finală e în HTML de la început și, la mișcare redusă, apare direct, fără animații", () => {
    const html = renderToStaticMarkup(<SuccessCheck className="size-4" />);
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('d="M5 12.5l4.5 4.5L19 7.5"');
    expect(html).toContain("success-check__ring");
    // Nimic nu ascunde bifa în afara animației: oprită, rămâne bifa întreagă, iar cercul e invizibil.
    expect(reducedCss).toContain(".success-check__path, .success-check__ring { animation: none; }");
    expect(reducedCss).toContain(".success-check__path { stroke-dashoffset: 0; }");
    expect(crm).toMatch(/\.success-check__ring \{[^}]*opacity: 0;[^}]*animation: success-ring var\(--dur-slow\) var\(--ease-out\) 1; \}/);
    expect(crm).not.toMatch(/\.success-check__(svg|path) \{[^}]*opacity/);
  });

  it("bifa se desenează pe contur: stroke-dasharray = lungimea traseului, stroke-dashoffset de la lungime la 0", () => {
    const html = renderToStaticMarkup(<SuccessCheck />);
    // Lungimea traseului e declarată 1 pe <path>, deci 1 în CSS înseamnă tot traseul.
    expect(html).toMatch(/<path class="success-check__path" pathLength="1"/);
    expect(html).not.toContain("success-check__mover");
    expect(crm).toContain(".success-check__path { stroke-dasharray: 1; animation: success-draw var(--dur-base) var(--ease-out) both; }");
    expect(crm).toContain("@keyframes success-draw { from { stroke-dashoffset: 1; } to { stroke-dashoffset: 0; } }");
    expect(css).toMatch(/--dur-base:\s*(\.5s|0\.5s|500ms)/);
    expect(crm).not.toMatch(/success-draw-(mover|inner)/);
  });

  it("nicio altă animație din proiect nu folosește alte proprietăți decât transform și opacity", () => {
    // Animații dinaintea bazei comune (cursorul din hero, două puncte care pulsează); lista nu se lungește.
    const older = ["ai-bubble-pulse", "ds-pulse", "hp-blink"];
    const frames = [...css.replace(/\/\*[^]*?\*\//g, "").matchAll(/@keyframes ([\w-]+)\s*\{((?:[^{}]*\{[^{}]*\})+)\s*\}/g)];
    expect(frames).toHaveLength(css.match(/@keyframes /g)!.length);
    const others = frames
      .filter(([, , body]) => [...body!.matchAll(/([\w-]+)\s*:/g)].some((m) => m[1] !== "transform" && m[1] !== "opacity"))
      .map(([, name]) => name!)
      .sort();
    expect(others).toEqual([...older, "success-draw"].sort());
    const afterBase = css.slice(css.indexOf("/* motion:start"));
    for (const name of older) expect(afterBase).not.toContain(`@keyframes ${name} `);
    // Nici în afara foii de stil: niciun fișier de cod nu definește animații proprii și nimic nu face tranziție pe contur.
    const scan = (pattern: string) => execSync(`rg -l '${pattern}' src -g '*.ts' -g '*.tsx' -g '*.css' -g '!*.test.*' || true`, { encoding: "utf8" }).trim();
    expect(scan("@keyframes")).toBe("src/styles.css");
    expect(scan("transition[^;]*stroke-dash")).toBe("");
  });

  it("durează sub o secundă, o singură dată, fără confetti", () => {
    expect(crm).toMatch(/\.success-check__path \{[^}]*animation: success-draw var\(--dur-base\) var\(--ease-out\) both; \}/);
    expect(css).toMatch(/--dur-slow:\s*(\.8s|0\.8s|800ms)/);
    // Cercul rămâne pe transform și opacity; doar bifa are excepția aprobată.
    const ring = /@keyframes success-ring \{(.*)\}/.exec(crm)![1]!;
    expect(ring.replace(/(from|to|\d+%)\s*\{|\}/g, "").replace(/(transform|opacity):[^;]+;/g, "").trim()).toBe("");
    expect(crm).not.toMatch(/confetti/i);
  });

  it("<StatusButton> arată aceeași bifă, o singură confirmare, și nimic la eroare", () => {
    vi.useFakeTimers();
    mount(<StatusButton pending>Salvează</StatusButton>);
    act(() => root!.render(<StatusButton pending={false}>Salvează</StatusButton>));
    expect(host.querySelectorAll("[data-success-check]")).toHaveLength(1);
    expect(host.querySelector(".check-pop")).toBeNull();
    act(() => void vi.advanceTimersByTime(STATUS_CONFIRM_MS));
    expect(host.querySelector("[data-success-check]")).toBeNull();
    act(() => root!.render(<StatusButton pending>Salvează</StatusButton>));
    act(() => root!.render(<StatusButton pending={false} failed>Salvează</StatusButton>));
    expect(host.querySelector("[data-success-check]")).toBeNull();
  });

  it("marcajele de succes apar la `mark`, pe cheia lor, și dispar singure", () => {
    vi.useFakeTimers();
    let marks!: ReturnType<typeof useSuccessMarks>;
    function Probe() {
      marks = useSuccessMarks();
      return <>{["storia", "homezz"].map((id) => (marks.has(id) ? <SuccessCheck key={id} className={id} /> : null))}</>;
    }
    mount(<Probe />);
    expect(host.querySelector("[data-success-check]")).toBeNull();
    act(() => marks.mark("storia"));
    expect(host.querySelector(".storia")).not.toBeNull();
    expect(host.querySelector(".homezz")).toBeNull();
    act(() => void vi.advanceTimersByTime(STATUS_CONFIRM_MS));
    expect(host.querySelector("[data-success-check]")).toBeNull();
  });
});

describe("cele patru locuri", () => {
  it("publicare pe portal: bifa apare pe cardul portalului doar pentru o publicare reușită", () => {
    expect(publishJobCelebrates({ ok: true, action: "published" })).toBe(true);
    expect(publishJobCelebrates({ ok: true, action: "updated" })).toBe(true);
    expect(publishJobCelebrates({ ok: false, action: "published" })).toBe(false);
    expect(publishJobCelebrates({ ok: null, action: "published" })).toBe(false);
    expect(publishJobCelebrates({ ok: true, action: "withdrawn" })).toBe(false);
    const card = source("src/components/app/PropertyPortalsCard.tsx");
    expect(card).toContain("if (publishJobCelebrates(job)) markPublished(job.portalId);");
    expect(card).toContain("{publishedNow.has(cell.portalId) ? <SuccessCheck");
    expect(card.match(/markPublished\(/g)).toHaveLength(1);
    // Toast-ul existent rămâne.
    expect(card).toContain("else if (job.ok) toast.success(");
  });

  it("contract semnat: bifa apare doar după semnarea reușită de acum", () => {
    const page = source("src/routes/semnare.tsx");
    expect(page).toContain("onSuccess: () => setDone(true),");
    expect(page).toContain("onError: (e: Error) => toastError(e),");
    expect(page).toContain("fresh={done}");
    expect(page).toMatch(/tone === "success" && fresh \? \(\s*<SuccessCheck className="size-10 text-success" \/>/);
    expect(page.match(/fresh=\{/g)).toHaveLength(1);
  });

  it("lead nou creat: bifa e marcată doar în ramura de succes, la creare, lângă „Adaugă lead”", () => {
    const leads = source("src/routes/_authenticated/app.leads.tsx");
    const save = leads.slice(leads.indexOf("const save = useMutation({"), leads.indexOf("const moveStage = useMutation({"));
    const success = save.slice(save.indexOf("onSuccess:"), save.indexOf("onError:"));
    expect(success).toContain("if (!editing) leadCreated.mark();");
    expect(success).toContain('toast.success(editing ? "Lead actualizat." : "Lead-ul a fost adăugat.");');
    expect(leads.match(/leadCreated\.mark\(/g)).toHaveLength(1);
    expect(leads).toContain("{leadCreated.has() ? <SuccessCheck");
  });

  describe("mesaj WhatsApp trimis din fișă", () => {
    const at = new Date(Date.now() - 3600_000).toISOString();
    const view = { userId: "u1", provider: "web_gateway", connected: true, phone: "+40722111222", lastInboundAt: at, unread: 0, messages: [] };
    const open = async () => {
      vi.mocked(getWhatsappConversation).mockResolvedValue(view as never);
      const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
      mount(<QueryClientProvider client={client}><WhatsappConversation target={{ contactId: "c1" }} /></QueryClientProvider>);
      for (let i = 0; i < 20 && !host.querySelector("[data-whatsapp-conversation]"); i++) await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
    };
    const sendButton = () => Array.from(host.querySelectorAll("button")).find((b) => b.textContent?.includes("Trimite"))!;
    const typeAndSend = async () => {
      const area = host.querySelector("textarea")!;
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(area, "Bună ziua!");
        area.dispatchEvent(new Event("input", { bubbles: true }));
      });
      await act(async () => { sendButton().click(); });
      await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    };

    it("după trimitere apare bifa pe buton", async () => {
      vi.mocked(sendWhatsappTextMessage).mockResolvedValue({ ok: true, id: "m" } as never);
      await open();
      expect(sendButton().querySelector("[data-success-check]")).toBeNull();
      await typeAndSend();
      expect(sendWhatsappTextMessage).toHaveBeenCalledTimes(1);
      expect(sendButton().querySelectorAll("[data-success-check]")).toHaveLength(1);
    });

    it("la eroare nu apare", async () => {
      vi.mocked(sendWhatsappTextMessage).mockRejectedValue(new Error("refuzat"));
      await open();
      await typeAndSend();
      expect(sendWhatsappTextMessage).toHaveBeenCalledTimes(1);
      expect(host.querySelector("[data-success-check]")).toBeNull();
    });
  });
});
