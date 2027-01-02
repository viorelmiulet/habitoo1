// @vitest-environment jsdom
// PI2 — panoul agenției în cele patru stări din modelul aprobat, cu textele exacte. Date inventate.
import { afterEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("@tanstack/react-router", async () => {
  const React = await import("react");
  return {
    Link: ({ to, search, params, children, className }: Record<string, unknown>) => {
      let href = String(to);
      for (const [key, value] of Object.entries((params ?? {}) as Record<string, string>)) href = href.replace(`$${key}`, value);
      const query = new URLSearchParams((search ?? {}) as Record<string, string>).toString();
      return React.createElement("a", { href: query ? `${href}?${query}` : href, className: className as string }, children as React.ReactNode);
    },
  };
});
vi.mock("@tanstack/react-start", async (original) => ({ ...await original<typeof import("@tanstack/react-start")>(), useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/portal-confirmation.functions", () => ({ getPortalConfirmationPanel: async () => null, getPortalConfirmationStats: async () => null, cancelPortalConfirmationRequest: async () => ({}) }));
vi.mock("@/lib/portal-activation.functions", () => ({ requestPortalActivation: async () => ({}) }));
vi.mock("@/lib/agency-portal-setup.functions", () => ({ setAgencyPortalActive: async () => ({}), getAgencyPortalDeactivation: async () => null, withdrawThenDeactivateAgencyPortalFn: async () => ({}) }));

import { PortalConfirmationView, type PortalConfirmationViewProps } from "./PortalConfirmationPanel";
import { confirmationConfig, confirmationConsentText, type PortalConfirmationPanelData, type PortalConfirmationState } from "@/lib/portals/portal-confirmation";

const config = confirmationConfig({
  account_url: "https://imox.ro/autentificare?next=/cont/agentie&mesaj=agentie",
  rule_cost: "Publicarea este gratuită. Promovarea o plătești direct la imox.ro.",
  rule_limit: "60 de anunțuri active, împreună cu agenții tăi.",
  rule_photos: "Fără telefoane, adrese de site sau siglele altora. Pot apărea și pe paginile imox.ro de Facebook și Instagram.",
  rule_bucharest: "Sectorul este obligatoriu la fiecare anunț.",
  listing_limit: 60, sector_required: true,
});
const panel = (state: PortalConfirmationState, over: Partial<PortalConfirmationPanelData> = {}): PortalConfirmationPanelData => ({
  portalId: "imox", name: "imox.ro", state, accountUrl: config.accountUrl, rules: config.rules, consentText: confirmationConsentText("imox.ro"),
  cui: "RO00000000", requestedAt: state === "pending" ? "1 ianuarie 2027, 15:20" : null,
  rejectionReason: state === "rejected" ? "CUI-ul din contul imox.ro nu este același cu cel din Habitoo." : null, listingLimit: 60, portalStep: null, ...over,
});

let root: Root | null = null;
let host: HTMLElement | null = null;
const calls = { request: vi.fn(), cancel: vi.fn(), deactivate: vi.fn() };
function show(props: Partial<PortalConfirmationViewProps> & { data: PortalConfirmationPanelData }) {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root!.render(<PortalConfirmationView onRequest={calls.request} onCancel={calls.cancel} onDeactivate={calls.deactivate} {...props} />));
  return host;
}
const text = (el: Element) => (el.textContent ?? "").replace(/\s+/g, " ").trim();
const button = (el: Element, label: string) => [...el.querySelectorAll("button")].find((b) => text(b) === label) as HTMLButtonElement | undefined;
const link = (el: Element, label: string) => [...el.querySelectorAll("a")].find((a) => text(a).startsWith(label)) as HTMLAnchorElement | undefined;
afterEach(() => { act(() => root?.unmount()); host?.remove(); root = null; host = null; for (const fn of Object.values(calls)) fn.mockClear(); });

describe("PI2 — panoul agenției", () => {
  it("neactivat: textele din model, linkul în filă nouă, bifa cerută", () => {
    const el = show({ data: panel("inactive") });
    const t = text(el);
    for (const piece of [
      "imox.ro", "Neactivat", "Ai nevoie de un cont verificat pe imox.ro",
      "Îți faci contul acolo, accepți Termenii lor și ceri verificarea firmei. Folosește același CUI ca în Habitoo.",
      "Creează cont pe imox.ro", "CUI în Habitoo: RO00000000", "Înainte să ceri activarea",
      "Cost", "Publicarea este gratuită. Promovarea o plătești direct la imox.ro.",
      "Limită", "60 de anunțuri active, împreună cu agenții tăi.",
      "Poze", "Fără telefoane, adrese de site sau siglele altora. Pot apărea și pe paginile imox.ro de Facebook și Instagram.",
      "București", "Sectorul este obligatoriu la fiecare anunț.",
      "Am cont de agenție pe imox.ro, am cerut verificarea firmei și sunt de acord ca Habitoo să trimită acolo anunțurile pe care le aleg.",
      "Cere activarea",
    ]) expect(t).toContain(piece);
    const account = link(el, "Creează cont pe imox.ro")!;
    expect(account.getAttribute("href")).toBe("https://imox.ro/autentificare?next=/cont/agentie&mesaj=agentie");
    expect(account.getAttribute("target")).toBe("_blank");
    expect(account.getAttribute("rel")).toContain("noopener");
    expect([...el.querySelectorAll("dt")].map(text)).toEqual(["Cost", "Limită", "Poze", "București"]);

    const ask = button(el, "Cere activarea")!;
    expect(ask.disabled).toBe(true);
    act(() => ask.click());
    expect(calls.request).not.toHaveBeenCalled();
    act(() => (el.querySelector('[role="checkbox"]') as HTMLElement).click());
    expect(ask.disabled).toBe(false);
    act(() => ask.click());
    expect(calls.request).toHaveBeenCalledTimes(1);
  });
  it("fără CUI: butonul rămâne inactiv și trimite la datele firmei", () => {
    const el = show({ data: panel("inactive", { cui: null }), initial: { consent: true } });
    expect(button(el, "Cere activarea")!.disabled).toBe(true);
    const note = el.querySelector("[data-confirmation-no-cui]")!;
    expect(text(note)).toBe("Agenția nu are CUI în Habitoo. Completează datele firmei, apoi cere activarea.");
    expect(link(note, "Completează datele firmei")!.getAttribute("href")).toBe("/app/settings?tab=agency");
    expect(text(el)).not.toContain("RO00000000");
  });
  it("în așteptare: pașii, data cererii și cele două butoane", () => {
    const el = show({ data: panel("pending") });
    const t = text(el);
    for (const piece of [
      "În așteptare", "Așteptăm confirmarea imox.ro",
      "Verifică firma după CUI și ne confirmă contul. Te anunțăm în Habitoo când portalul este activ. Până atunci nu se trimite niciun anunț.",
      "Cererea trimisă", "1 ianuarie 2027, 15:20", "imox.ro verifică firma", "Confirmarea vine de la ei", "Portalul devine activ", "Apoi alegi ce anunțuri publici",
    ]) expect(t).toContain(piece);
    expect(el.querySelectorAll("ol > li")).toHaveLength(3);
    const open = link(el, "Deschide contul imox.ro")!;
    expect(open.getAttribute("target")).toBe("_blank");
    expect(button(el, "Cere activarea")).toBeUndefined();
    act(() => button(el, "Anulează cererea")!.click());
    expect(calls.cancel).toHaveBeenCalledTimes(1);
  });
  it("activ: publicate din limită, anunțurile fără sector cu „Completează” și dezactivarea", () => {
    const stats = { published: 18, limit: 60, missingSector: { count: 3, items: [{ id: "p1", label: "HB-1 · Apartament" }, { id: "p2", label: "HB-2 · Garsonieră" }, { id: "p3", label: "HB-3 · Casă" }] } };
    const el = show({ data: panel("active"), stats });
    const t = text(el);
    for (const piece of [
      "Activ", "Poți publica pe imox.ro", "Alege anunțurile din fișa fiecărei proprietăți sau mai multe odată, din listă. Nimic nu pleacă singur.",
      "Alege anunțurile", "Publicate", "18 din 60", "Peste limită, imox.ro refuză anunțul, iar motivul apare în fișa proprietății.",
      "3 anunțuri din București nu au sectorul completat și nu pot fi publicate.", "Completează", "Dezactivează și retrage anunțurile",
    ]) expect(t).toContain(piece);
    expect(link(el, "Alege anunțurile")!.getAttribute("href")).toBe("/app/properties");
    expect(el.querySelector('[role="progressbar"]')!.getAttribute("aria-valuenow")).toBe("18");
    expect(link(el, "HB-1")).toBeUndefined();
    act(() => button(el, "Completează")!.click());
    expect([...el.querySelectorAll("[data-confirmation-missing-sector] a")].map((a) => a.getAttribute("href"))).toEqual(["/app/properties/p1", "/app/properties/p2", "/app/properties/p3"]);
    act(() => button(el, "Dezactivează și retrage anunțurile")!.click());
    expect(calls.deactivate).toHaveBeenCalledTimes(1);
  });
  it("activ: fără anunțuri fără sector nu apare avertismentul, iar cifrele necitite sunt „–”", () => {
    const el = show({ data: panel("active"), stats: { published: 0, limit: 60, missingSector: { count: 0, items: [] } } });
    expect(el.querySelector("[data-confirmation-missing-sector]")).toBeNull();
    expect(text(el)).toContain("0 din 60");
    act(() => root?.unmount());
    const failed = show({ data: panel("active"), stats: null });
    expect(text(failed.querySelector("[data-confirmation-published]")!)).toContain("– din 60");
    expect(text(failed)).toContain("Cifrele nu s-au încărcat.");
  });
  it("refuzat: motivul primit, apoi cererea din nou cere iar bifa", () => {
    const el = show({ data: panel("rejected") });
    const t = text(el);
    for (const piece of [
      "Refuzat", "imox.ro nu a confirmat contul", "Motivul primit: CUI-ul din contul imox.ro nu este același cu cel din Habitoo.",
      "Corectează datele, apoi trimite din nou cererea. Nu s-a trimis niciun anunț.", "Cere din nou activarea", "Datele firmei",
    ]) expect(t).toContain(piece);
    expect(link(el, "Datele firmei")!.getAttribute("href")).toBe("/app/settings?tab=agency");
    act(() => button(el, "Cere din nou activarea")!.click());
    expect(calls.request).not.toHaveBeenCalled();
    const ask = button(el, "Cere activarea")!;
    expect(ask.disabled).toBe(true);
    act(() => (el.querySelector('[role="checkbox"]') as HTMLElement).click());
    act(() => ask.click());
    expect(calls.request).toHaveBeenCalledTimes(1);
  });
  it("textele folosesc numele portalului, nu un nume scris în cod", () => {
    const el = show({ data: panel("pending", { name: "Alt Portal", consentText: confirmationConsentText("Alt Portal") }) });
    expect(text(el)).toContain("Așteptăm confirmarea Alt Portal");
    expect(text(el)).toContain("Alt Portal verifică firma");
    expect(text(el)).not.toContain("imox");
  });

  // IM1 — pasul făcut în contul portalului vine din setările lui.
  const STEP = "După verificare, alege „Habitoo” în contul imox.ro, la „Import anunțuri”.";
  const withStep = confirmationConfig({ account_url: "https://imox.ro/cont", activation_steps: ["Agenția își face cont pe imox.ro și cere verificarea firmei.", STEP, "Administratorul activează imox.ro din Setări → Portaluri."], panel_step: 2 });
  it.each(["inactive", "pending", "active"] as const)("IM1: pe starea %s apare pasul din setări, o singură dată", (state) => {
    expect(withStep.panelStep).toBe(STEP);
    const el = show({ data: panel(state, { portalStep: withStep.panelStep }), stats: { published: 0, limit: 60, missingSector: { count: 0, items: [] } } });
    const steps = [...el.querySelectorAll("[data-confirmation-portal-step]")];
    expect(steps.map(text)).toEqual([STEP]);
  });
  it("IM1: fără pas în setări panoul rămâne cel de până acum, iar „Refuzat” nu îl arată", () => {
    for (const state of ["inactive", "pending", "active"] as const) {
      const el = show({ data: panel(state) });
      expect(el.querySelector("[data-confirmation-portal-step]")).toBeNull();
      expect(text(el)).not.toContain("Import anunțuri");
      act(() => root?.unmount()); host?.remove();
    }
    const refused = show({ data: panel("rejected", { portalStep: STEP }) });
    expect(refused.querySelector("[data-confirmation-portal-step]")).toBeNull();
  });
  it("IM1: pasul este al portalului din setări, nu un text scris în cod", () => {
    const other = "După verificare, alege „Habitoo” în contul Alt Portal.";
    const el = show({ data: panel("active", { name: "Alt Portal", portalStep: other }) });
    expect(text(el.querySelector("[data-confirmation-portal-step]")!)).toBe(other);
    expect(text(el)).not.toContain("imox");
  });
});
