// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { AutofillProposal } from "@/lib/ai/listing-autofill/schema";

const enabled = { value: false };
const runResult: { value: unknown } = { value: null };
vi.mock("@/hooks/use-ai-features", () => ({ useAiFeatures: () => ({ isLoading: false, isEnabled: () => enabled.value }) }));
const runCalls: unknown[] = [];
vi.mock("@tanstack/react-start", () => ({ useServerFn: () => (arg: unknown) => { runCalls.push(arg); return Promise.resolve(runResult.value); } }));
vi.mock("@/lib/ai/listing-autofill/autofill.functions", () => ({ autofillListing: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/storage", () => ({ MEDIA_BUCKET: "media", compressImage: async () => ({ blob: { arrayBuffer: async () => new ArrayBuffer(1) } }), signedUrls: async () => ({ a: "https://example.test/a", b: "https://example.test/b", c: "https://example.test/c" }) }));
vi.mock("@/lib/property-photo-upload", () => ({ reorderPropertyPhotos: vi.fn(async () => undefined) }));

import { ListingAutofillCard } from "./ListingAutofillCard";
import { reorderPropertyPhotos } from "@/lib/property-photo-upload";
import { rememberManualCover } from "@/lib/ai/listing-autofill/photo-order";

type Props = Parameters<typeof ListingAutofillCard>[0];

function renderTree(props: Partial<Props> = {}) {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const el = document.createElement("div");
  document.body.appendChild(el);
  const root = createRoot(el);
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  if (props.propertyId) client.setQueryData(["property-images", props.propertyId], ["a", "b", "c"].map((id, position) => ({ id, storage_path: id, position })));
  vi.spyOn(client, "invalidateQueries").mockResolvedValue();
  const full: Props = {
    mode: "new",
    photos: [],
    onPhotosChange: () => undefined,
    onProposal: (p) => p,
    marked: [],
    onRemoveField: () => undefined,
    onAcceptAll: () => undefined,
    missing: [],
    ...props,
  };
  const render = async (over: Partial<Props> = {}) => {
    await act(async () => root.render(<QueryClientProvider client={client}>
      <ListingAutofillCard {...full} {...over} />
    </QueryClientProvider>));
  };
  return { el, root, render };
}

async function render(props: Partial<Props> = {}) {
  const tree = renderTree(props);
  await tree.render();
  return tree;
}

async function typeText(el: HTMLElement, value: string) {
  const textarea = el.querySelector("textarea")!;
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
  await act(async () => {
    setter.call(textarea, value);
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

async function clickButton(el: HTMLElement, text: string) {
  const button = [...el.querySelectorAll("button")].find((b) => b.textContent?.includes(text))!;
  await act(async () => {
    button.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
}

const proposalWith = (over: Partial<AutofillProposal>): { ok: true; proposal: AutofillProposal } => ({
  ok: true,
  proposal: { values: {}, confidence: {}, sources: {}, title: null, description: null, photoOrder: null, ignored: [], ...over },
});

describe("ordine propusă, confirmare și anulare", () => {
  function photoMocks() {
    enabled.value = true;
    let nextUrl = 0;
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: vi.fn(() => `blob:photo-${nextUrl++}`), revokeObjectURL: vi.fn() }));
    vi.stubGlobal("fetch", vi.fn(async () => ({ blob: async () => new Blob(["image"], { type: "image/jpeg" }) })));
    vi.mocked(reorderPropertyPhotos).mockClear();
    return ["a", "b", "c"].map((name) => new File([name], `${name}.jpg`, { type: "image/jpeg" }));
  }
  it("photo_order nu se aplică înainte de confirmare; anularea restaurează galeria", async () => {
    const photos = photoMocks();
    runResult.value = proposalWith({ photoOrder: [2, 0, 1] });
    const onPhotosChange = vi.fn();
    const tree = await render({ photos, onPhotosChange });
    await clickButton(tree.el, "Completează cu AI");
    expect(onPhotosChange).not.toHaveBeenCalled();
    await clickButton(tree.el, "Aplică ordinea propusă");
    const ordered = [photos[2], photos[0], photos[1]];
    expect(onPhotosChange).toHaveBeenLastCalledWith(ordered);
    expect([...tree.el.querySelectorAll("button")].some((b) => b.textContent?.includes("Aplică ordinea"))).toBe(false);
    await tree.render({ photos: ordered });
    const undo = tree.el.querySelector("button[aria-label='Anulează ordinea propusă a pozelor']");
    if (!undo) throw new Error("Lipsește anularea ordinii");
    await act(async () => undo.dispatchEvent(new MouseEvent("click", { bubbles: true })));
    expect(onPhotosChange).toHaveBeenLastCalledWith(photos);
    expect(tree.el.querySelector("button[aria-label='Anulează ordinea propusă a pozelor']")).toBeNull();
  });
  it("coperta aleasă manual rămâne prima la creare", async () => {
    const photos = photoMocks();
    runResult.value = proposalWith({ photoOrder: [2, 1, 0] });
    const onPhotosChange = vi.fn();
    const tree = await render({ photos, onPhotosChange });
    const cover = tree.el.querySelector("button[aria-label='Alege poza 2 drept copertă']");
    if (!cover) throw new Error("Lipsește alegerea copertei");
    await act(async () => cover.dispatchEvent(new MouseEvent("click", { bubbles: true })));
    const manual = [photos[1], photos[0], photos[2]];
    await tree.render({ photos: manual });
    await clickButton(tree.el, "Completează cu AI");
    await clickButton(tree.el, "Aplică ordinea propusă");
    expect(onPhotosChange).toHaveBeenLastCalledWith([photos[1], photos[2], photos[0]]);
    expect(tree.el.textContent).toContain("Coperta aleasă de tine a rămas neschimbată.");
  });
  it("ordine invalidă nu schimbă fotografiile", async () => {
    const photos = photoMocks();
    runResult.value = proposalWith({ photoOrder: [2, 2, 0] });
    const onPhotosChange = vi.fn();
    const tree = await render({ photos, onPhotosChange });
    await clickButton(tree.el, "Completează cu AI");
    expect(onPhotosChange).not.toHaveBeenCalled();
    expect(tree.el.querySelector("button[aria-label='Anulează ordinea propusă a pozelor']")).toBeNull();
  });
  it("editarea aplică funcția existentă numai după confirmare și anularea o restaurează", async () => {
    photoMocks();
    runResult.value = proposalWith({ photoOrder: [2, 0, 1] });
    const tree = await render({ mode: "edit", propertyId: "ai18-edit" });
    await clickButton(tree.el, "Corectează cu AI");
    expect(reorderPropertyPhotos).not.toHaveBeenCalled();
    await clickButton(tree.el, "Aplică ordinea propusă");
    expect(reorderPropertyPhotos).toHaveBeenLastCalledWith(["c", "a", "b"]);
    const undo = tree.el.querySelector("button[aria-label='Anulează ordinea propusă a pozelor']");
    if (!undo) throw new Error("Lipsește anularea galeriei");
    await act(async () => undo.dispatchEvent(new MouseEvent("click", { bubbles: true })));
    expect(reorderPropertyPhotos).toHaveBeenLastCalledWith(["a", "b", "c"]);
  });
  it("editarea respectă coperta manuală din galerie", async () => {
    photoMocks();
    rememberManualCover("ai18-manual", "a");
    runResult.value = proposalWith({ photoOrder: [2, 1, 0] });
    const tree = await render({ mode: "edit", propertyId: "ai18-manual" });
    await clickButton(tree.el, "Corectează cu AI");
    await clickButton(tree.el, "Aplică ordinea propusă");
    expect(reorderPropertyPhotos).toHaveBeenLastCalledWith(["a", "c", "b"]);
  });
});

describe("cardul Completează cu AI", () => {
  it("corectura nu se aplică la analiză sau Acceptă tot; Aplică/Ignoră sunt independente", async () => {
    enabled.value = true;
    const correction = { key: "rooms", current: 3, proposed: 2, source: "text" as const, reason: "Descrierea spune 2 camere" };
    runResult.value = proposalWith({ corrections: [correction], values: { bathrooms: 1 }, confidence: { bathrooms: "medium" }, sources: { bathrooms: "photos" } });
    const onCorrection = vi.fn(() => true);
    const onAcceptAll = vi.fn();
    const tree = await render({ mode: "edit", marked: ["bathrooms"], formContext: () => ({ description: "Apartament cu 2 camere", known: { rooms: 3 } }), onCorrection, onAcceptAll });
    await clickButton(tree.el, "Corectează cu AI");
    expect(onCorrection).not.toHaveBeenCalled();
    await clickButton(tree.el, "Acceptă tot");
    expect(onAcceptAll).toHaveBeenCalledOnce();
    expect(onCorrection).not.toHaveBeenCalled();
    await clickButton(tree.el, "Ignoră");
    expect(onCorrection).not.toHaveBeenCalled();
    await clickButton(tree.el, "Corectează cu AI");
    await clickButton(tree.el, "Aplică");
    expect(onCorrection).toHaveBeenCalledExactlyOnceWith(correction);
    await act(async () => tree.root.unmount());
  });
  it("funcția oprită → cardul și butonul sunt ascunse", async () => {
    enabled.value = false;
    const { el } = await render();
    expect(el.querySelector("[data-testid=listing-autofill-card]")).toBeNull();
  });
  it("fără poze și fără text → butonul este dezactivat", async () => {
    enabled.value = true;
    const { el } = await render();
    const button = [...el.querySelectorAll("button")].find((b) => b.textContent?.includes("Completează cu AI"));
    expect(button?.disabled).toBe(true);
  });
  it("zona de poze este o grilă întinsă, cu miniaturi egale și butonul „Adaugă”", async () => {
    enabled.value = true;
    const { el } = await render();
    const drop = el.querySelector('[data-testid="listing-photo-drop"]')!;
    expect(drop.parentElement?.className).toContain("items-stretch");
    expect(drop.className).toContain("flex-col");
    const grid = el.querySelector('[data-testid="listing-photo-grid"]')!;
    const classes = grid.className.split(" ");
    expect(classes).toEqual(expect.arrayContaining(["grid", "grid-cols-3", "flex-1", "auto-rows-fr"]));
    expect(classes).not.toContain("flex-wrap");
    const add = [...grid.querySelectorAll("button")].find((b) => b.textContent?.includes("Adaugă"));
    expect(add).toBeTruthy();
    expect(add!.className).toContain("size-full");
    expect(add!.className).toContain("aspect-square");
    expect(add!.className).not.toContain("size-16");
    expect(drop.lastElementChild?.textContent).toContain("Pozele se adaugă în galeria proprietății la salvare");
  });

  it("cardul nu mai afișează înregistrarea vocală", async () => {
    enabled.value = true;
    const { el } = await render();
    expect(el.textContent).not.toContain("Începe înregistrarea");
    expect(el.textContent).not.toContain("Voce");
  });
});

describe("rezumatul „Completat de AI”", () => {
  it("lista afișează eticheta, valoarea formatată și sursa", async () => {
    enabled.value = true;
    runResult.value = proposalWith({
      values: { rooms: 2, usable_surface: 65 },
      confidence: { rooms: "high", usable_surface: "high" },
      sources: { rooms: "spoken", usable_surface: "spoken" },
    });
    const { el } = await render({ marked: ["rooms", "usable_surface"] });
    await typeText(el, "2 camere, 65 mp");
    await clickButton(el, "Completează cu AI");
    const summary = el.querySelector("[data-testid=autofill-summary]")!;
    expect(summary.textContent).toContain("Completat de AI: 2 câmpuri");
    expect(summary.textContent).toContain("Camere:");
    expect(summary.textContent).toContain("2");
    expect(summary.textContent).toContain("Suprafață utilă:");
    expect(summary.textContent).toContain("65 mp");
    expect(summary.textContent).toContain("din text");
  });

  it("„×” apelează anularea câmpului, iar rândul dispare după demarcare", async () => {
    enabled.value = true;
    runResult.value = proposalWith({
      values: { rooms: 2 },
      confidence: { rooms: "high" },
      sources: { rooms: "spoken" },
    });
    const onRemoveField = vi.fn();
    const tree = renderTree({ marked: ["rooms"], onRemoveField });
    await tree.render();
    await typeText(tree.el, "2 camere");
    await clickButton(tree.el, "Completează cu AI");
    expect(tree.el.querySelector("[data-testid=autofill-summary]")!.textContent).toContain("Camere:");
    const remove = tree.el.querySelector("button[aria-label='Anulează Camere']")!;
    await act(async () => {
      remove.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(onRemoveField).toHaveBeenCalledWith("rooms");
    // Părintele demarcă câmpul; rândul dispare din listă.
    await tree.render({ marked: [] });
    const summary = tree.el.querySelector("[data-testid=autofill-summary]")!;
    expect(summary.textContent).not.toContain("Camere:");
    expect(summary.textContent).toContain("Nu am găsit câmpuri noi de completat.");
  });

  it("zero câmpuri noi → mesajul „Nu am găsit câmpuri noi de completat.”", async () => {
    enabled.value = true;
    runResult.value = proposalWith({});
    const { el } = await render({ marked: [] });
    await typeText(el, "nimic nou");
    await clickButton(el, "Completează cu AI");
    const summary = el.querySelector("[data-testid=autofill-summary]")!;
    expect(summary.textContent).toContain("Completat de AI: 0 de câmpuri");
    expect(summary.textContent).toContain("Nu am găsit câmpuri noi de completat.");
  });
});

describe("HA4 — rezumatul scurt și reluarea unui pas", () => {
  it("arată câte câmpuri s-au completat, ce e de verificat, ce lipsește pentru portaluri și ce nu reiese", async () => {
    enabled.value = true;
    runResult.value = proposalWith({
      values: { rooms: 2, floor_finishes: ["Parchet"] }, confidence: { rooms: "high", floor_finishes: "medium" }, sources: { rooms: "spoken", floor_finishes: "photos" },
      corrections: [{ key: "floor", current: null, proposed: 7, source: "spoken", reason: "Etajul 7 depășește numărul de etaje al clădirii (4)." }],
      portalTargets: [{ portalId: "p", portalName: "Portal", key: "layout", label: "Compartimentare", reason: "Compartimentarea este obligatorie" }],
      unresolved: ["layout", "orientation"],
    });
    const { el } = await render({ marked: ["rooms", "floor_finishes"] });
    await typeText(el, "2 camere");
    await clickButton(el, "Completează cu AI");
    const summary = el.querySelector("[data-testid=autofill-summary]")!;
    expect(summary.textContent).toContain("Completat de AI: 2 câmpuri");
    expect(el.querySelector("[data-testid=autofill-short]")!.textContent).toBe("2 de verificat · 1 lipsă pentru portaluri");
    expect(summary.textContent).toContain("Valoarea actuală: necompletat · Propunere: 7");
    expect(summary.textContent).toContain("Etajul 7 depășește numărul de etaje al clădirii (4).");
    expect(summary.textContent).toContain("Nu reiese din text sau poze (2)");
    await clickButton(el, "Nu reiese din text sau poze");
    expect(summary.textContent).toContain("Compartimentare, Orientare");
  });

  it("un pas nereușit este numit, restul rămâne, iar „Reia” trimite numai acel pas cu cheia primită", async () => {
    enabled.value = true;
    runResult.value = proposalWith({ values: { rooms: 2 }, confidence: { rooms: "high" }, sources: { rooms: "spoken" }, resume: "cheie-semnata", steps: [{ id: "text", status: "ok" }, { id: "photos", status: "failed", message: "Nu am putut analiza pozele." }] });
    const appended: boolean[] = [];
    const { el } = await render({ marked: ["rooms"], onProposal: (p, append) => { appended.push(Boolean(append)); return p; } });
    await typeText(el, "2 camere");
    await clickButton(el, "Completează cu AI");
    const summary = el.querySelector("[data-testid=autofill-summary]")!;
    expect(summary.textContent).toContain("Nu am putut analiza pozele. Restul propunerilor s-au păstrat.");
    runCalls.length = 0;
    runResult.value = proposalWith({ values: { floor_finishes: ["Parchet"] }, confidence: { floor_finishes: "medium" }, sources: { floor_finishes: "photos" }, resume: null, steps: [{ id: "text", status: "ok" }, { id: "photos", status: "ok" }] });
    await clickButton(el, "Reia");
    expect(runCalls).toHaveLength(1);
    expect((runCalls[0] as { data: { retry?: unknown } }).data.retry).toEqual({ token: "cheie-semnata", steps: ["photos"] });
    expect(appended).toEqual([false, true]);
    expect(el.querySelector("[data-testid=autofill-summary]")!.textContent).not.toContain("Nu am putut analiza pozele.");
  });
});
