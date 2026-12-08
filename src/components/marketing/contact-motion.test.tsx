// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Suspense, act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const send = vi.fn();
vi.mock("@tanstack/react-start", async (orig) => ({ ...(await orig<typeof import("@tanstack/react-start")>()), useServerFn: () => send }));
vi.mock("@tanstack/react-router", async (orig) => {
  const actual = await orig<typeof import("@tanstack/react-router")>();
  const Link = ({ children, to, params: _p, search: _s, activeProps: _a, ...rest }: Record<string, unknown>) => <a href={String(to)} {...rest}>{children as never}</a>;
  return { ...actual, Link, useLocation: () => ({ pathname: "/contact" }) };
});
vi.mock("@/components/marketing/PublicLayout", () => ({ PublicLayout: ({ children }: { children: ReactNode }) => <div>{children}</div> }));
vi.mock("@/components/marketing/CrmLink", () => ({ CrmLink: ({ children, to }: { children: ReactNode; to: string }) => <a href={to}>{children}</a> }));

import { ContactChannels } from "./ContactChannels";
import { WHATSAPP_URL } from "./structured-data";
import { Route as Contact } from "@/routes/contact";

const css = readFileSync("src/styles.css", "utf8");
const publicCss = css.slice(css.indexOf("/* motion-public:start"), css.indexOf("/* motion-public:end */"));
const reducedPublic = publicCss.slice(publicCss.lastIndexOf("@media (prefers-reduced-motion: reduce)"));
const crmCss = css.slice(css.indexOf("/* motion-crm:start"), css.indexOf("/* motion-crm:end */"));
const Page = Contact.options.component as () => ReactNode;

let reduced = false;
let root: ReturnType<typeof createRoot> | null = null;
let host: HTMLElement;

beforeEach(() => {
  reduced = false;
  send.mockReset();
  window.matchMedia = ((query: string) => ({ matches: reduced && query.includes("reduce"), addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  vi.stubGlobal("IntersectionObserver", class { observe() {} disconnect() {} });
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.spyOn(Contact, "useSearch").mockReturnValue({} as never);
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const mount = async () => {
  const mountedRoot = root;
  if (!mountedRoot) throw new Error("Test root is not mounted");
  await act(async () => mountedRoot.render(<Suspense fallback={null}><Page /></Suspense>));
  await vi.waitFor(async () => {
    // Flush the lazy route's suspended render before checking the form.
    await act(async () => {});
    expect(host.querySelector("form")).not.toBeNull();
  }, { timeout: 15000 });
};

function type(name: string, value: string) {
  const el = host.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[name="${name}"]`)!;
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, value);
  act(() => { el.dispatchEvent(new Event("input", { bubbles: true })); });
}

async function fillAndSubmit() {
  type("name", "Ana Exemplu");
  type("email", "ana@exemplu.ro");
  type("agency", "Agenția Exemplu");
  type("message", "Un mesaj fictiv pentru test.");
  await act(async () => { host.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
}

describe("/contact — formularul", () => {
  it("stă într-un Reveal, iar câmpurile nu au clase de animație nici în timp ce scrii", async () => {
    await mount();
    const form = host.querySelector("form")!;
    expect(form.closest("[data-motion]")).not.toBeNull();
    type("name", "Ana");
    expect(form.querySelector(".anim-in, .anim-wait, [data-motion]")).toBeNull();
    expect(host.querySelector("[data-success-check]")).toBeNull();
  });

  it("la succes arată bifa lângă mesajul existent", async () => {
    send.mockResolvedValue({ ok: true });
    await mount();
    await fillAndSubmit();
    await vi.waitFor(() => expect(host.querySelector("[role=status]")).not.toBeNull());
    expect(send).toHaveBeenCalledTimes(1);
    const heading = host.querySelector("[role=status] h2")!;
    expect(heading.textContent!.trim()).toBe("Solicitarea ta a fost trimisă");
    expect(heading.querySelectorAll("[data-success-check]")).toHaveLength(1);
    expect(host.querySelectorAll("[data-success-check]")).toHaveLength(1);
    expect(host.textContent).toContain("revenim în cel mai scurt timp la ana@exemplu.ro");
  });

  it("la eroare nu arată bifa și păstrează formularul", async () => {
    send.mockRejectedValue(new Error("Serviciu indisponibil."));
    await mount();
    await fillAndSubmit();
    await vi.waitFor(() => expect(host.textContent).toContain("Solicitarea nu a putut fi trimisă"));
    expect(host.textContent).toContain("Serviciu indisponibil.");
    expect(host.querySelector("[data-success-check]")).toBeNull();
    expect(host.querySelector("[role=status]")).toBeNull();
    expect(host.querySelector("form")).not.toBeNull();
  });

  it("la mișcare redusă bifa apare direct, fără animație", async () => {
    reduced = true;
    send.mockResolvedValue({ ok: true });
    await mount();
    expect(host.querySelector(".anim-wait, .anim-in")).toBeNull();
    await fillAndSubmit();
    await vi.waitFor(() => expect(host.querySelector("[role=status] [data-success-check] svg path")).not.toBeNull());
    const crmReduced = crmCss.slice(crmCss.indexOf("@media (prefers-reduced-motion: reduce)"));
    expect(crmReduced).toContain(".success-check__path, .success-check__ring { animation: none; }");
    expect(crmReduced).toContain(".success-check__path { stroke-dashoffset: 0; }");
    expect(css).toMatch(/\.success-check__ring \{[^}]*opacity: 0;/);
  });
});

describe("/contact — canalele", () => {
  const html = renderToStaticMarkup(<ContactChannels />);

  it("sunt în HTML-ul de server, cu aceleași linkuri și pictograme care se ridică", () => {
    for (const part of ["Contact direct", "Telefon / WhatsApp:", "Email:", "Scrie-ne pe WhatsApp", "Habitoo pe Facebook"]) expect(html).toContain(part);
    expect(html).toContain(`href="${WHATSAPP_URL.replace(/&/g, "&amp;")}"`);
    expect(html.match(/class="[^"]*\bicon-rise-host\b/g)).toHaveLength(4);
    expect(html.match(/<svg[^>]*class="[^"]*\bicon-rise\b/g)).toHaveLength(4);
    expect(publicCss).toContain(".icon-rise { transition: transform var(--dur-fast) var(--ease-out); }");
    expect(reducedPublic).toContain(".icon-rise { transition: none; }");
  });

  it("doar butonul WhatsApp pulsează, o singură dată, prin opacity și transform", () => {
    expect(html.match(/pulse-once/g)).toHaveLength(1);
    expect(html).toMatch(/class="icon-rise-host pulse-once [^"]*"[^>]*>.*?Scrie-ne pe WhatsApp/);
    expect(publicCss).toMatch(/\.pulse-once::after \{[^}]*animation: pulse-once var\(--dur-slow\) var\(--ease-out\) var\(--dur-slow\) 1; \}/);
    expect(publicCss).toContain("@keyframes pulse-once { from { opacity: .7; transform: none; } to { opacity: 0; transform: scale(1.12, 1.45); } }");
    expect(reducedPublic).toContain(".pulse-once::after { animation: none; }");
  });
});
