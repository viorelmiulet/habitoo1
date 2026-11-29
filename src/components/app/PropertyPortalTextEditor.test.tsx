// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";

const { generated, saved } = vi.hoisted(() => ({ generated: vi.fn(), saved: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/hooks/use-ai-features", () => ({ useAiFeatures: () => ({ isLoading: false, isEnabled: () => true }) }));
vi.mock("@/lib/ai/description/description.functions", () => ({ generateListingDescription: generated }));
vi.mock("@/lib/property-portal-texts.functions", () => ({
  getPropertyPortalTexts: async () => ({
    general: { title: "General", description: "Descriere generală" },
    fields: { property_type: "apartment", rooms: 2, utilities: ["curent electric"], features: ["balcon"] },
    locationPrecise: false,
    development: { name: "Ansamblu Test", amenities: ["loc de joacă"] },
    texts: [{ portalKey: "storia", title: "Text Storia", description: "Descriere Storia", enabled: true }],
  }),
  savePropertyPortalTexts: (args: unknown) => saved(args),
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/lib/storage", () => ({ MEDIA_BUCKET: "media", signedUrls: vi.fn(), compressImage: vi.fn() }));
vi.mock("@/lib/portals/properstar-cache", () => ({ notifyProperstarFeedChanged: vi.fn() }));
saved.mockImplementation(async () => ({ ok: true, queued: [] }));
import { PropertyPortalTextEditor } from "./PropertyPortalTextEditor";

const roots: { unmount: () => void }[] = [];
afterEach(async () => { for (const root of roots.splice(0)) await act(async () => root.unmount()); document.body.innerHTML = ""; vi.clearAllMocks(); });
async function render(portalId: string) {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const element = document.createElement("div"); document.body.appendChild(element);
  const root = createRoot(element); roots.push(root);
  await act(async () => root.render(<QueryClientProvider client={new QueryClient()}><PropertyPortalTextEditor propertyId="00000000-0000-4000-8000-000000000001" portal={{ portalId, portalName: portalId === "storia" ? "Storia" : "HomeZZ" }} disabled={false} /></QueryClientProvider>));
  for (let attempt = 0; attempt < 10 && !document.querySelector('button[role="checkbox"]'); attempt++) {
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 10)); });
  }
  return element;
}
async function clickCheckbox() {
  const checkbox = document.querySelector('button[role="checkbox"]');
  if (!checkbox) throw new Error(`Bifa pentru text propriu lipsește: ${document.body.textContent ?? "gol"}`);
  await act(async () => checkbox.dispatchEvent(new MouseEvent("click", { bubbles: true })));
}
async function click(text: string) {
  const button = [...document.querySelectorAll("button")].find(item => item.textContent?.trim() === text);
  if (!button) throw new Error(`Buton lipsă: ${text}`);
  await act(async () => button.dispatchEvent(new MouseEvent("click", { bubbles: true })));
}
async function type(selector: string, value: string) {
  const input = document.querySelector(selector) as HTMLInputElement | HTMLTextAreaElement | null;
  if (!input) throw new Error(`Câmp lipsă: ${selector}`);
  const prototype = input instanceof HTMLInputElement ? HTMLInputElement.prototype : HTMLTextAreaElement.prototype;
  Object.getOwnPropertyDescriptor(prototype, "value")?.set?.call(input, value);
  await act(async () => input.dispatchEvent(new Event("input", { bubbles: true })));
}

describe("textul propriu în cardul portalului", () => {
  it("pornește debifat pentru un portal nou și salvează textul personalizat numai după bifare", async () => {
    await render("homezz");
    expect(document.querySelector("#portal-text-title-homezz")).toBeNull();
    await clickCheckbox();
    await type("#portal-text-title-homezz", "Titlu HomeZZ");
    await type("#portal-text-description-homezz", "Descriere HomeZZ");
    expect(saved).not.toHaveBeenCalled();
    await click("Salvează textul");
    expect(saved).toHaveBeenCalledWith({ data: expect.objectContaining({ texts: [{ portalKey: "homezz", title: "Titlu HomeZZ", description: "Descriere HomeZZ", enabled: true }] }) });
  });

  it("debifarea păstrează textul în payload, dar îl marchează inactiv", async () => {
    await render("storia");
    expect((document.querySelector("#portal-text-title-storia") as HTMLInputElement).value).toBe("Text Storia");
    await clickCheckbox();
    expect(document.querySelector("#portal-text-title-storia")).toBeNull();
    expect(document.body.textContent).toContain("Textul personalizat rămâne salvat");
    await click("Salvează textul");
    expect(saved).toHaveBeenCalledWith({ data: expect.objectContaining({ texts: [{ portalKey: "storia", title: "Text Storia", description: "Descriere Storia", enabled: false }] }) });
  });
});
