// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
const enabled = { value: true };
const response = { value: { ok: true, valid: true, warnings: [], content: { title: "Titlu nou", description: "Descriere nouă", visuals: [] } } };
const generate = vi.fn(async (..._args: unknown[]) => response.value);
vi.mock("@/hooks/use-ai-features", () => ({ useAiFeatures: () => ({ isLoading: false, isEnabled: (key: string) => key === "ai_description" && enabled.value }) }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/ai/description/description.functions", () => ({ generateListingDescription: (...args: unknown[]) => generate(...args) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/lib/storage", () => ({ MEDIA_BUCKET: "media", signedUrls: vi.fn(), compressImage: async () => ({ blob: new Blob(["jpeg"]) }) }));
import { DescriptionAiButton } from "./DescriptionAiButton";
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const cleanup of cleanups.splice(0)) await cleanup(); vi.clearAllMocks(); });
async function render(props: Partial<Parameters<typeof DescriptionAiButton>[0]> = {}) {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const el = document.createElement("div"); document.body.appendChild(el);
  const root = createRoot(el); const client = new QueryClient();
  const onApply = vi.fn();
  await act(async () => root.render(<QueryClientProvider client={client}><DescriptionAiButton title="Titlu vechi" description="Descriere veche" getValues={() => ({ property_type: "house", rooms: 2, sale_price: 80000, address: "Strada Privată 8" })} onApply={onApply} {...props} /></QueryClientProvider>));
  cleanups.push(async () => { await act(async () => root.unmount()); el.remove(); });
  return { el, onApply };
}
async function click(name: string) {
  const button = [...document.querySelectorAll("button")].find(b => b.textContent?.trim() === name);
  if (!button) throw new Error(`Missing ${name}`);
  await act(async () => button.dispatchEvent(new MouseEvent("click", { bubbles: true })));
}
describe("dialogul descrierii AI", () => {
  it("funcția oprită ascunde butonul", async () => {
    enabled.value = false;
    const { el } = await render();
    expect(el.querySelector("button")).toBeNull();
  });
  it("nu trimite preț/adresă debifate și nu aplică rezultatul fără aprobare", async () => {
    enabled.value = true;
    const { onApply } = await render();
    await click("Generează descriere cu AI"); await click("Generează");
    expect(onApply).not.toHaveBeenCalled();
    expect(generate).toHaveBeenCalledWith({ data: expect.objectContaining({ fields: { property_type: "house", rooms: 2 }, selected: ["property_type", "rooms"], images: [] }) });
    await click("Înlocuiește");
    expect(onApply).toHaveBeenCalledExactlyOnceWith({ title: "Titlu nou", description: "Descriere nouă" });
  });
  it("Adaugă la final schimbă numai ciorna din formular", async () => {
    enabled.value = true;
    const { onApply } = await render();
    await click("Generează descriere cu AI"); await click("Generează"); await click("Adaugă la final");
    expect(onApply).toHaveBeenCalledExactlyOnceWith({ title: "Titlu vechi", description: "Descriere veche\n\nDescriere nouă" });
  });
  it("Bifează tot include explicit prețul; Debifează tot elimină faptele", async () => {
    enabled.value = true;
    await render(); await click("Generează descriere cu AI"); await click("Bifează tot"); await click("Generează");
    expect(generate).toHaveBeenLastCalledWith({ data: expect.objectContaining({ fields: expect.objectContaining({ sale_price: 80000, address: "Strada Privată 8" }) }) });
  });
});