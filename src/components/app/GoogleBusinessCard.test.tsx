// @vitest-environment jsdom
// GB1 — cardul „Profilul Google al agenției”: absent cât funcția e oprită, stările din modelul aprobat, butonul după regulile Google.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({ overview: vi.fn(), start: vi.fn(), list: vi.fn(), choose: vi.fn(), disconnect: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/google-business/google-business.functions", () => ({
  getGoogleBusinessOverview: () => mocks.overview(),
  startGoogleBusinessConnect: () => mocks.start(),
  listGoogleBusinessProfileChoices: () => mocks.list(),
  chooseGoogleBusinessProfileFn: (input: unknown) => mocks.choose(input),
  disconnectGoogleBusinessFn: () => mocks.disconnect(),
}));

import { GoogleBusinessCard } from "./GoogleBusinessCard";

const PROFILES = [
  { accountId: "1", locationId: "501", name: "Agenția Exemplu", address: "Strada Exemplului 10, București" },
  { accountId: "1", locationId: "502", name: "Agenția Exemplu – Vest", address: "Bulevardul Model 25, Ilfov" },
];

let root: ReturnType<typeof createRoot> | null = null;
let host: HTMLDivElement;
const flush = async () => {
  for (let i = 0; i < 6; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
};
async function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  root = createRoot(host);
  act(() => root!.render(<QueryClientProvider client={client}><GoogleBusinessCard /></QueryClientProvider>));
  await flush();
}
const card = () => host.querySelector('[data-testid="google-business-card"]');
const button = (label: string, scope: ParentNode = document.body) => [...scope.querySelectorAll("button")].find((b) => b.textContent?.trim() === label);
const click = async (el: Element | undefined) => {
  expect(el).toBeTruthy();
  act(() => { el!.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
  await flush();
};

beforeEach(() => {
  host = document.createElement("div");
  document.body.appendChild(host);
  Object.values(mocks).forEach((m) => m.mockReset());
  window.history.replaceState(null, "", "/app/settings?tab=promotion");
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
});

describe("GB1: cardul „Profilul Google al agenției”", () => {
  it("funcția oprită sau citire eșuată: cardul nu apare și nu se cere nimic altceva", async () => {
    mocks.overview.mockResolvedValue({ available: false });
    await mount();
    expect(card()).toBeNull();
    expect(host.textContent).toBe("");
    act(() => root?.unmount());
    mocks.overview.mockRejectedValue(new Error("Acces refuzat"));
    await mount();
    expect(card()).toBeNull();
    expect(mocks.list).not.toHaveBeenCalled();
  });

  it("neconectat: textele din model și butonul după regulile Google", async () => {
    mocks.overview.mockResolvedValue({ available: true, status: "none", profile: null, locationId: null });
    mocks.start.mockReturnValue(new Promise(() => {}));
    await mount();
    const text = card()!.textContent!;
    expect(text).toContain("Profilul Google al agenției");
    expect(text).toContain("Postezi proprietățile direct pe Google Search și Maps.");
    expect(text).toContain("Te conectezi cu contul Google care administrează profilul agenției.");
    expect(text).toContain("Habitoo nu postează nimic fără aprobarea ta. Te poți deconecta oricând.");
    const connect = host.querySelector<HTMLButtonElement>('[data-testid="google-connect"]')!;
    expect(connect.textContent).toBe("Conectează Google");
    // Sigla „G” în patru culori, decorativă; fără culoarea aplicației pe buton.
    const fills = [...connect.querySelectorAll("svg[aria-hidden='true'] path")].map((p) => p.getAttribute("fill"));
    expect(fills).toEqual(["#4285F4", "#34A853", "#FBBC05", "#EA4335"]);
    expect(connect.className).toContain("bg-[#FFFFFF]");
    expect(connect.className).toContain("dark:bg-[#131314]");
    expect(connect.className).not.toMatch(/bg-(gold|primary)/);
    await click(connect);
    expect(mocks.start).toHaveBeenCalledOnce();
  });

  it("alegerea profilului: listă, confirmare și „Renunță” care retrage accesul abia primit", async () => {
    mocks.overview.mockResolvedValue({ available: true, status: "pending", profile: null, locationId: null });
    mocks.list.mockResolvedValue({ profiles: PROFILES });
    mocks.choose.mockResolvedValue({ ok: true });
    mocks.disconnect.mockResolvedValue({ ok: true });
    await mount();
    expect(card()!.textContent).toContain("Alege profilul pe care postezi");
    expect(host.querySelector('[data-testid="google-connect"]')).toBeNull();
    const radios = [...host.querySelectorAll<HTMLInputElement>('input[type="radio"]')];
    expect(radios.map((r) => r.checked)).toEqual([true, false]);
    expect(card()!.textContent).toContain("Bulevardul Model 25, Ilfov");
    await click(radios[1]);
    await click(button("Folosește profilul"));
    expect(mocks.choose).toHaveBeenCalledWith({ data: { accountId: "1", locationId: "502" } });
    await click(button("Renunță"));
    expect(mocks.disconnect).toHaveBeenCalledOnce();
  });

  it("un singur profil: nu se alege singur, se cere confirmarea", async () => {
    mocks.overview.mockResolvedValue({ available: true, status: "pending", profile: null, locationId: null });
    mocks.list.mockResolvedValue({ profiles: [PROFILES[0]] });
    await mount();
    expect(host.querySelectorAll('input[type="radio"]')).toHaveLength(1);
    expect(mocks.choose).not.toHaveBeenCalled();
    expect(button("Folosește profilul")).toBeTruthy();
  });

  it("niciun profil la alegere: mesajul cerut", async () => {
    mocks.overview.mockResolvedValue({ available: true, status: "pending", profile: null, locationId: null });
    mocks.list.mockResolvedValue({ profiles: [] });
    await mount();
    expect(card()!.textContent).toContain("Contul acesta nu administrează niciun profil Google. Conectează-te cu contul care administrează profilul agenției.");
    expect(button("Folosește profilul")?.disabled).toBe(true);
  });

  it("conectat: profilul, „Schimbă profilul” și „Deconectează” numai după confirmare", async () => {
    mocks.overview.mockResolvedValue({ available: true, status: "connected", profile: { name: "Agenția Exemplu", address: "Strada Exemplului 10, București" }, locationId: "501" });
    mocks.list.mockResolvedValue({ profiles: PROFILES });
    mocks.disconnect.mockResolvedValue({ ok: true });
    await mount();
    const text = card()!.textContent!;
    expect(host.querySelector('[data-testid="google-connected"]')?.textContent?.trim()).toBe("Conectat");
    expect(text).toContain("Agenția Exemplu");
    expect(text).toContain("Strada Exemplului 10, București");
    expect(text).toContain("Toți agenții pot posta de acum, din fila „Promovare” a fiecărei proprietăți.");
    expect(mocks.list).not.toHaveBeenCalled();

    await click(button("Deconectează", host));
    expect(mocks.disconnect).not.toHaveBeenCalled();
    const dialog = document.body.querySelector('[role="alertdialog"]')!;
    expect(dialog.textContent).toContain("Deconectezi profilul Google?");
    await click(button("Deconectează", dialog));
    expect(mocks.disconnect).toHaveBeenCalledOnce();

    await click(button("Schimbă profilul", host));
    expect(card()!.textContent).toContain("Alege profilul pe care postezi");
    expect([...host.querySelectorAll<HTMLInputElement>('input[type="radio"]')].map((r) => r.checked)).toEqual([true, false]);
    await click(button("Renunță"));
    expect(mocks.disconnect).toHaveBeenCalledOnce();
    expect(card()!.textContent).not.toContain("Alege profilul pe care postezi");
  });

  it("conexiune expirată: mesajul cerut și butonul de conectare", async () => {
    mocks.overview.mockResolvedValue({ available: true, status: "expired", profile: null, locationId: null });
    await mount();
    expect(card()!.textContent).toContain("Conexiunea a expirat. Conectează din nou.");
    expect(host.querySelector('[data-testid="google-connect"]')).toBeTruthy();
  });

  it("întoarcerea de la Google fără profiluri: mesajul rămâne în card, adresa se curăță", async () => {
    window.history.replaceState(null, "", "/app/settings?tab=promotion&gbp_error=no_profiles");
    mocks.overview.mockResolvedValue({ available: true, status: "none", profile: null, locationId: null });
    await mount();
    expect(host.querySelector('[role="alert"]')?.textContent).toBe("Contul acesta nu administrează niciun profil Google. Conectează-te cu contul care administrează profilul agenției.");
    expect(window.location.search).toBe("?tab=promotion");
  });

  it("stă deasupra cardului „Facebook și Instagram”, numai în fila administratorului; comutatorul e în SuperAdmin", () => {
    const settings = readFileSync(resolve(__dirname, "../../routes/_authenticated/app.settings.tsx"), "utf8");
    const tab = settings.slice(settings.indexOf('value="promotion" className'));
    expect(tab.indexOf("<GoogleBusinessCard />")).toBeGreaterThan(0);
    expect(tab.indexOf("<GoogleBusinessCard />")).toBeLessThan(tab.indexOf("<MetaConnectionCard />"));
    expect(settings.split("<GoogleBusinessCard />")).toHaveLength(2);
    expect(readFileSync(resolve(__dirname, "../../routes/_authenticated/superadmin.setari-portaluri.tsx"), "utf8")).toContain("<GooglePostsSettingCard />");
    const toggle = readFileSync(resolve(__dirname, "../superadmin/GooglePostsSettingCard.tsx"), "utf8");
    expect(toggle).toContain("Postări pe Google");
  });
});
