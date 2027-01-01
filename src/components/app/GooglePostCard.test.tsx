// @vitest-environment jsdom
// GB2 — cardul „Google” din fila „Promovare” și fereastra de postare: absent cât funcția e oprită, cele trei stări din model,
// „Publicat” numai după confirmarea Google, telefonul în text oprit înainte de trimitere. Numai date inventate.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({ context: vi.fn(), publish: vi.fn(), edit: vi.fn(), remove: vi.fn(), ai: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@tanstack/react-router", () => ({ Link: ({ to, children }: { to: string; children: ReactNode }) => <a href={to}>{children}</a> }));
vi.mock("@/lib/google-business/google-post.functions", () => ({
  getGooglePostingContext: (input: unknown) => mocks.context(input),
  publishGooglePostFn: (input: unknown) => mocks.publish(input),
  editGooglePostFn: (input: unknown) => mocks.edit(input),
  deleteGooglePostFn: (input: unknown) => mocks.remove(input),
}));
vi.mock("@/lib/ai/agents/marketing/marketing.functions", () => ({ generateMarketing: (input: unknown) => mocks.ai(input) }));
vi.mock("@/components/habi/habi-look-context", () => ({ useHabiNamed: () => (text: string) => text.replace("Habi", "Mira") }));

import { GooglePostCard, GooglePostCardView } from "./GooglePostCard";
import type { GooglePostingContext, GooglePostView } from "@/lib/google-business/google-post";

type Ctx = Extract<GooglePostingContext, { available: true }>;
const PROPERTY = "55555555-5555-4555-8555-555555555555";
const PHOTOS = [
  { id: "66666666-6666-4666-8666-666666666666", url: "https://media.example.test/1.jpg" },
  { id: "77777777-7777-4777-8777-777777777777", url: "https://media.example.test/2.jpg" },
];
const TEXT = "Apartament cu 2 camere, mobilat modern.\n\nSuprafață utilă 54 mp, an 2019, preț 98.500 €.";
const NOW = new Date("2027-01-01T15:00:00Z");
const ctx = (over: Partial<Ctx> = {}): Ctx => ({
  available: true, connection: "connected", isAdmin: false, canPost: true, offerLink: "https://www.example.test/oferta/x",
  profile: { name: "Agenția Exemplu", address: "Strada Exemplului 10, București", hasPhone: true }, post: null, ...over,
});
const post = (over: Partial<GooglePostView> = {}): GooglePostView => ({
  status: "live", text: TEXT, cta: "learn_more", imageId: PHOTOS[1]!.id, searchUrl: "https://local.google.example/post/9001", postedAt: "2027-01-01T10:40:00Z", postedByName: "Ana Exemplu", ...over,
});

let root: ReturnType<typeof createRoot> | null = null;
let host: HTMLDivElement;
const flush = async () => {
  for (let i = 0; i < 6; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
};
const render = async (node: ReactNode) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  root = createRoot(host);
  act(() => root!.render(<QueryClientProvider client={client}>{node}</QueryClientProvider>));
  await flush();
};
const view = (c: Ctx) => render(<GooglePostCardView ctx={c} now={NOW} onPost={() => undefined} onEdit={() => undefined} onDelete={() => undefined} />);
const card = () => host.querySelector('[data-testid="google-post-card"]');
const button = (label: string, scope: ParentNode = document.body) => [...scope.querySelectorAll("button")].find((b) => b.textContent?.trim() === label);
const click = async (el: Element | undefined | null) => {
  expect(el).toBeTruthy();
  act(() => { el!.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
  await flush();
};
const type = async (el: HTMLTextAreaElement, value: string) => {
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
  act(() => { setter.call(el, value); el.dispatchEvent(new Event("input", { bubbles: true })); });
  await flush();
};
const full = () => render(<GooglePostCard propertyId={PROPERTY} agencyName="Agenția Exemplu" photos={PHOTOS} defaultText={TEXT} aiEnabled />);

beforeEach(() => {
  host = document.createElement("div");
  document.body.appendChild(host);
  for (const m of Object.values(mocks)) m.mockReset();
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
});

describe("GB2: cardul „Google” în fila „Promovare”", () => {
  it("funcția oprită: cardul nu apare", async () => {
    mocks.context.mockResolvedValue({ available: false });
    await full();
    expect(mocks.context).toHaveBeenCalledWith({ data: { propertyId: PROPERTY } });
    expect(card()).toBeNull();
    expect(host.textContent).toBe("");
  });

  it("o citire eșuată nu arată cardul", async () => {
    mocks.context.mockRejectedValue(new Error("refuzat"));
    await full();
    expect(card()).toBeNull();
  });

  it("nepostat: eticheta „Nou”, textul din model și „Postează pe Google”", async () => {
    await view(ctx());
    expect(card()?.getAttribute("data-state")).toBe("new");
    expect(card()?.textContent).toContain("Nou");
    expect(card()?.textContent).toContain("Apare pe profilul agenției, în Search și Maps.");
    expect(card()?.textContent).toContain("Nepostat încă");
    expect(button("Postează pe Google")?.disabled).toBe(false);
    expect(card()?.textContent).not.toContain("Publicat");
  });

  it("nepostat, dar fără drept sau cu ofertă nepublică: butonul este inactiv, cu explicație", async () => {
    await view(ctx({ canPost: false }));
    expect(button("Postează pe Google")?.disabled).toBe(true);
    expect(card()?.textContent).toContain("Poți posta doar pentru proprietățile tale.");
    act(() => root?.unmount());
    await view(ctx({ offerLink: null }));
    expect(button("Postează pe Google")?.disabled).toBe(true);
    expect(card()?.textContent).toContain("Oferta nu este publică.");
  });

  it("publicat: cine și când, „Vezi pe Google”, „Editează”, „Șterge postarea”, fără „Nou”", async () => {
    await view(ctx({ post: post() }));
    expect(card()?.getAttribute("data-state")).toBe("live");
    expect(card()?.textContent).toContain("Publicat");
    expect(card()?.textContent).toContain("Postat azi, la 12:40, de Ana Exemplu.");
    const link = [...host.querySelectorAll("a")].find((a) => a.textContent === "Vezi pe Google");
    expect(link?.getAttribute("href")).toBe("https://local.google.example/post/9001");
    expect(link?.getAttribute("target")).toBe("_blank");
    expect(button("Editează")).toBeTruthy();
    expect(button("Șterge postarea")).toBeTruthy();
    expect(card()?.textContent).not.toContain("Nou");
  });

  it("în verificare: „Trimis la Google. Apare după verificarea lor.”, fără „Publicat” și fără „Vezi pe Google”", async () => {
    await view(ctx({ post: post({ status: "processing", searchUrl: null }) }));
    expect(card()?.textContent).toContain("Trimis la Google. Apare după verificarea lor.");
    expect(card()?.textContent).not.toContain("Publicat");
    expect(card()?.textContent).not.toContain("Vezi pe Google");
    expect(card()?.textContent).not.toContain("Nou");
    expect(button("Editează")).toBeTruthy();
  });

  it("respinsă: mesaj clar, cu „Editează”", async () => {
    await view(ctx({ post: post({ status: "rejected", searchUrl: null }) }));
    expect(host.querySelector('[role="alert"]')?.textContent).toBe("Google a respins postarea. Editează textul sau fotografia și trimite din nou.");
    expect(card()?.textContent).not.toContain("Publicat");
    expect(button("Editează")).toBeTruthy();
    expect(button("Șterge postarea")).toBeTruthy();
  });

  it("profil neconectat: „Conectează din Setări” este activ doar pentru administrator", async () => {
    await view(ctx({ connection: "none", profile: null }));
    expect(card()?.getAttribute("data-state")).toBe("disconnected");
    expect(card()?.textContent).toContain("Agenția nu și-a conectat încă profilul.");
    expect(card()?.textContent).toContain("Doar administratorul poate conecta");
    expect(button("Conectează din Setări")?.disabled).toBe(true);
    expect(host.querySelector("a")).toBeNull();
    expect(card()?.textContent).not.toContain("Nou");
    act(() => root?.unmount());
    await view(ctx({ connection: "none", profile: null, isAdmin: true }));
    const link = [...host.querySelectorAll("a")].find((a) => a.textContent === "Conectează din Setări");
    expect(link?.getAttribute("href")).toBe("/app/settings");
    act(() => root?.unmount());
    await view(ctx({ connection: "expired", profile: null, post: post() }));
    expect(card()?.textContent).toContain("Conexiunea a expirat. Conectează din nou.");
    expect(card()?.textContent).not.toContain("Publicat");
  });

  it("„Șterge postarea” cere confirmare, iar apoi cardul revine la nepostat", async () => {
    mocks.context.mockResolvedValueOnce(ctx({ post: post() })).mockResolvedValue(ctx());
    mocks.remove.mockResolvedValue({ ok: true, gone: false, post: null });
    await full();
    await click(button("Șterge postarea", host));
    expect(mocks.remove).not.toHaveBeenCalled();
    const dialog = document.querySelector('[role="alertdialog"]');
    expect(dialog?.textContent).toContain("Ștergi postarea de pe Google?");
    await click(button("Șterge postarea", dialog!));
    expect(mocks.remove).toHaveBeenCalledTimes(1);
    expect(mocks.remove).toHaveBeenCalledWith({ data: { propertyId: PROPERTY } });
    expect(card()?.getAttribute("data-state")).toBe("new");
  });
});

describe("GB2: fereastra „Postează pe Google”", () => {
  const open = async (c: Ctx = ctx()) => {
    mocks.context.mockResolvedValue(c);
    await full();
    await click(button(c.post ? "Editează" : "Postează pe Google", host));
    const dialog = document.querySelector('[data-testid="google-post-dialog"]') as HTMLElement;
    expect(dialog).toBeTruthy();
    return dialog;
  };
  const area = (dialog: HTMLElement) => dialog.querySelector("#google-post-text") as HTMLTextAreaElement;

  it("are profilul, fotografiile, textul completat, contorul, butoanele și previzualizarea; nimic nu pleacă la deschidere", async () => {
    const dialog = await open();
    expect(dialog.textContent).toContain("Agenția Exemplu · Strada Exemplului 10, București");
    expect(dialog.querySelectorAll('[role="radio"][aria-label^="Fotografia"]')).toHaveLength(2);
    expect(area(dialog).value).toBe(TEXT);
    expect(dialog.querySelector('[data-testid="google-post-counter"]')?.textContent).toBe(`${TEXT.length} / 1.500`);
    expect(button("Rescrie cu Mira", dialog)).toBeTruthy();
    expect(dialog.textContent).toContain("Google nu acceptă numere de telefon în text.");
    expect(dialog.textContent).toContain("Nimic nu pleacă până nu apeși „Publică pe Google”.");
    const preview = dialog.querySelector('[data-testid="google-post-preview"]');
    expect(preview?.textContent).toContain("Agenția Exemplu");
    expect(preview?.textContent).toContain("Află mai multe");
    expect(preview?.querySelector("img")?.getAttribute("src")).toBe(PHOTOS[0]!.url);
    expect(mocks.publish).not.toHaveBeenCalled();
    expect(mocks.ai).not.toHaveBeenCalled();
  });

  it("trimite o singură fotografie, textul și butonul ales; apăsarea dublă trimite o singură dată", async () => {
    let finish: (v: unknown) => void = () => undefined;
    mocks.publish.mockReturnValue(new Promise((r) => { finish = r; }));
    const dialog = await open();
    await click(dialog.querySelector(`[role="radio"][aria-label="Fotografia 2"]`));
    await click(button("Sună acum", dialog));
    expect(dialog.querySelector('[data-testid="google-post-preview"]')?.textContent).toContain("Sună acum");
    const send = button("Publică pe Google", dialog);
    act(() => { send!.dispatchEvent(new MouseEvent("click", { bubbles: true })); send!.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
    await flush();
    expect(mocks.publish).toHaveBeenCalledTimes(1);
    expect(mocks.publish).toHaveBeenCalledWith({ data: { propertyId: PROPERTY, text: TEXT, cta: "call", imageId: PHOTOS[1]!.id } });
    finish({ ok: true, gone: false, post: post({ status: "processing", searchUrl: null }) });
    await flush();
    expect(document.querySelector('[data-testid="google-post-dialog"]')).toBeNull();
    expect(card()?.textContent).toContain("Trimis la Google. Apare după verificarea lor.");
    expect(card()?.textContent).not.toContain("Publicat");
  });

  it("textul cu telefon oprește trimiterea; suprafața, anul și prețul trec", async () => {
    const dialog = await open();
    await type(area(dialog), "Apartament 54 mp. Sună la 0722 123 456.");
    expect(dialog.querySelector('[role="alert"]')?.textContent).toBe("Google nu acceptă numere de telefon în text.");
    expect(button("Publică pe Google", dialog)?.disabled).toBe(true);
    await click(button("Publică pe Google", dialog));
    expect(mocks.publish).not.toHaveBeenCalled();
    await type(area(dialog), "Apartament 54 mp, an 2019, preț 98.500 €.");
    expect(dialog.querySelector('[role="alert"]')).toBeNull();
    expect(button("Publică pe Google", dialog)?.disabled).toBe(false);
  });

  it("fără telefon în profilul Google, „Sună acum” este dezactivat, cu explicație", async () => {
    const dialog = await open(ctx({ profile: { name: "Agenția Exemplu", address: "Strada Exemplului 10, București", hasPhone: false } }));
    expect(button("Sună acum", dialog)?.disabled).toBe(true);
    expect(dialog.querySelector('[data-testid="google-post-no-phone"]')?.textContent).toContain("nu are număr de telefon");
  });

  it("„Rescrie” doar propune textul; utilizatorul hotărăște", async () => {
    mocks.ai.mockResolvedValue({ status: "ok", run: { results: [{ content: { body: "Text propus, 54 mp.", hashtags: ["#x"] }, validationStatus: "valid" }] } });
    const dialog = await open();
    await click(button("Rescrie cu Mira", dialog));
    expect(area(dialog).value).toBe(TEXT);
    const proposal = dialog.querySelector('[data-testid="google-post-proposal"]');
    expect((proposal?.querySelector("textarea") as HTMLTextAreaElement).value).toBe("Text propus, 54 mp.");
    await click(button("Folosește textul", dialog));
    expect(area(dialog).value).toBe("Text propus, 54 mp.");
    expect(mocks.publish).not.toHaveBeenCalled();
  });

  it("editarea pornește de la postarea existentă și folosește operația de editare", async () => {
    mocks.edit.mockResolvedValue({ ok: true, gone: true, post: null });
    const dialog = await open(ctx({ post: post({ cta: "call" }) }));
    expect(dialog.textContent).toContain("Editează postarea");
    expect(button("Sună acum", dialog)?.getAttribute("aria-checked")).toBe("true");
    expect(dialog.querySelector('[data-testid="google-post-preview"] img')?.getAttribute("src")).toBe(PHOTOS[1]!.url);
    mocks.context.mockResolvedValue(ctx());
    await click(button("Salvează modificările", dialog));
    expect(mocks.edit).toHaveBeenCalledTimes(1);
    expect(mocks.publish).not.toHaveBeenCalled();
    // Postarea nu mai exista la Google: cardul revine la nepostat.
    expect(card()?.getAttribute("data-state")).toBe("new");
  });
});

describe("GB2: locul cardului", () => {
  it("fila „Promovare” pune cardul Google lângă celelalte rețele, fără să le schimbe", () => {
    const tab = readFileSync(resolve(__dirname, "PropertyPromotionTab.tsx"), "utf8");
    const grid = tab.slice(tab.indexOf('data-testid="promotion-cards"'), tab.indexOf("</section>"));
    expect(grid).toContain("<GooglePostCard");
    for (const key of ['key: "poster"', 'key: "video"', 'key: "facebook"', 'key: "instagram"', 'key: "whatsapp"', 'key: "tiktok"']) expect(tab).toContain(key);
    expect(tab).not.toMatch(/key: "google"/);
  });
});
