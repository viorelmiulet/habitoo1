// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";

const { generated, saved } = vi.hoisted(() => ({ generated: vi.fn(), saved: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/hooks/use-ai-features", () => ({ useAiFeatures: () => ({ isLoading: false, isEnabled: () => true }) }));
vi.mock("@/lib/ai/description/description.functions", () => ({ generateListingDescription: generated }));
vi.mock("@/lib/property-portal-texts.functions", () => ({
  getPropertyPortalTexts: async () => ({ general: { title: "General", description: "Descriere generală" }, fields: { property_type: "apartment", rooms: 2 }, texts: [{ portalKey: "storia", title: "Text Storia", description: "" }] }),
  savePropertyPortalTexts: (args: unknown) => saved(args),
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/lib/storage", () => ({ MEDIA_BUCKET: "media", signedUrls: vi.fn(), compressImage: vi.fn() }));
vi.mock("@/lib/portals/properstar-cache", () => ({ notifyProperstarFeedChanged: vi.fn() }));
generated.mockImplementation(async ({ data }: { data: { portal: { id: string } } }) => ({ ok: true, valid: true, warnings: [], content: { title: `Titlu ${data.portal.id}`, description: `Descriere ${data.portal.id}`, visuals: [] } }));
saved.mockImplementation(async () => ({ ok: true, queued: [] }));
import { PropertyPortalTextsPanel } from "./PropertyPortalTextsPanel";
import { markPropertyForPortalTextSuggestion, PortalTextSuggestionBanner } from "./PortalTextSuggestionBanner";

const roots: { unmount: () => void }[] = [];
afterEach(async () => { for (const root of roots.splice(0)) await act(async () => root.unmount()); document.body.innerHTML = ""; vi.clearAllMocks(); sessionStorage.clear(); localStorage.clear(); });
async function render(ui: React.ReactNode) {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const element = document.createElement("div"); document.body.appendChild(element);
  const root = createRoot(element); roots.push(root);
  await act(async () => root.render(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>));
  return element;
}
async function click(text: string) {
  const button = [...document.querySelectorAll("button")].find(item => item.textContent?.trim() === text);
  if (!button) throw new Error(`Buton lipsă: ${text}`);
  await act(async () => button.dispatchEvent(new MouseEvent("click", { bubbles: true })));
}
const portals = [{ portalId: "homezz", portalName: "HomeZZ" }, { portalId: "storia", portalName: "Storia" }, { portalId: "imobiliare_ro", portalName: "Imobiliare.ro" }];
function BulkHarness() {
  const [open, setOpen] = useState(false);
  return <PropertyPortalTextsPanel propertyId="00000000-0000-4000-8000-000000000001" portals={portals} canManage bulkOpen={open} onBulkOpenChange={setOpen} />;
}

describe("propunerile pentru toate portalurile", () => {
  it("generează doar pentru portalurile fără text propriu și acceptarea salvează numai la acțiunea agentului", async () => {
    await render(<BulkHarness />);
    await click("Generează pentru toate portalurile selectate");
    await click("Generează 2 propuneri");
    expect(generated).toHaveBeenCalledTimes(2);
    expect(generated.mock.calls.map(call => call[0].data.portal.id)).toEqual(["homezz", "imobiliare_ro"]);
    expect(saved).not.toHaveBeenCalled();
    await click("Acceptă toate în ciornă");
    expect((document.querySelector("#portal-text-title-homezz") as HTMLInputElement).value).toBe("Titlu homezz");
    expect(saved).not.toHaveBeenCalled();
    await click("Salvează textele (2)");
    expect(saved).toHaveBeenCalledOnce();
    expect(JSON.stringify(saved.mock.calls[0])).not.toContain("Text Storia");
  });
});

describe("bannerul după creare sau clonare", () => {
  it("apare cu minimum două portaluri și dispare persistent la Nu acum", async () => {
    markPropertyForPortalTextSuggestion("p1");
    const { rerender } = { rerender: null };
    void rerender;
    await render(<PortalTextSuggestionBanner propertyId="p1" userId="u1" selectedPortalCount={2} onGenerate={() => undefined} />);
    expect(document.body.textContent).toContain("Folosește titluri și descrieri diferite pe portaluri");
    await click("Nu acum");
    expect(document.body.textContent).not.toContain("Folosește titluri și descrieri diferite pe portaluri");
    expect(localStorage.getItem("property-portal-text-dismissed:u1:p1")).toBe("1");
  });
  it("nu apare pentru un singur portal", async () => {
    markPropertyForPortalTextSuggestion("p2");
    await render(<PortalTextSuggestionBanner propertyId="p2" userId="u1" selectedPortalCount={1} onGenerate={() => undefined} />);
    expect(document.body.textContent).not.toContain("Folosește titluri și descrieri diferite pe portaluri");
  });
});
