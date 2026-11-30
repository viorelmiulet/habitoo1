// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ImopediaBoostButton } from "./ImopediaBoostButton";
import { PropertyImobiliarePromotionsCard } from "./PropertyImobiliarePromotionsCard";
import { getImopediaBoostInfo, runImopediaBoost } from "@/lib/portals/imopedia/boost.functions";
import type { ImobiliarePromotionsView } from "@/lib/portals/imobiliare-promotions.functions";

vi.mock("@tanstack/react-start", async (original) => ({
  ...await original<typeof import("@tanstack/react-start")>(),
  useServerFn: (fn: unknown) => fn,
}));
vi.mock("@/components/ui/sonner", () => ({ toast: { success: vi.fn(), warning: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/portals/imopedia/boost.functions", () => ({ getImopediaBoostInfo: vi.fn(), runImopediaBoost: vi.fn() }));
vi.mock("@/lib/portals/imobiliare-promotions.functions", () => ({}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let root: Root | null = null;
afterEach(() => {
  if (root) act(() => root!.unmount());
  root = null;
  document.body.innerHTML = "";
  vi.clearAllMocks();
});
async function mount(node: React.ReactNode) {
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => { root!.render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{node}</QueryClientProvider>); });
  return container;
}
const settle = async (done: () => boolean) => { for (let i = 0; i < 40 && !done(); i++) await act(async () => { await new Promise((r) => setTimeout(r, 10)); }); };
const noDialog = () => expect(document.body.querySelector('[role="dialog"], [role="alertdialog"]')).toBeNull();

const row = (over: Record<string, unknown>) => ({ id: "tl", label: "Top Listă", kind: "boolean", value: false, manageable: true, slotType: null, available: null, total: null, max: null, remaining: null, agencyRemaining: null, error: null, ...over });
const view = (rows: unknown[]) => ({ available: true, reference: "X1", message: null, listingError: null, promotions: rows, syncedAt: null, stateUnreported: false }) as unknown as ImobiliarePromotionsView;

describe("promovări Imobiliare.ro direct din bifă", () => {
  it("bifarea și debifarea cer schimbarea o singură dată, fără nicio confirmare", async () => {
    const onChange = vi.fn();
    const c = await mount(<PropertyImobiliarePromotionsCard view={view([row({}), row({ id: "promo", label: "Promo", value: true })])} drafts={{}} disabled={false} errors={{}} onChange={onChange} onRefresh={() => undefined} loading={false} />);
    await act(async () => { c.querySelector<HTMLButtonElement>("#imobiliare-promotion-tl")!.click(); });
    await act(async () => { c.querySelector<HTMLButtonElement>("#imobiliare-promotion-promo")!.click(); });
    noDialog();
    expect(onChange.mock.calls).toEqual([["tl", true], ["promo", false]]);
  });

  it("cât rulează cererea bifa e dezactivată, cu indicator; refuzul portalului apare sub ea", async () => {
    const c = await mount(<PropertyImobiliarePromotionsCard view={view([row({})])} drafts={{ tl: true }} disabled errors={{ tl: "Nu există sloturi libere Top Listă" }} sendingId="tl" onChange={() => undefined} onRefresh={() => undefined} loading={false} />);
    expect(c.querySelector<HTMLButtonElement>("#imobiliare-promotion-tl")!.disabled).toBe(true);
    expect(c.querySelector('[aria-label="Se trimite"]')).not.toBeNull();
    expect(c.querySelector('[role="alert"]')?.textContent).toBe("Nu există sloturi libere Top Listă");
  });

  it("alocarea Habitoo epuizată blochează bifarea", async () => {
    const onChange = vi.fn();
    const c = await mount(<PropertyImobiliarePromotionsCard view={view([row({ remaining: 0 })])} drafts={{}} disabled={false} errors={{}} onChange={onChange} onRefresh={() => undefined} loading={false} />);
    const box = c.querySelector<HTMLButtonElement>("#imobiliare-promotion-tl")!;
    expect(box.disabled).toBe(true);
    await act(async () => { box.click(); });
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe("boost Imopedia", () => {
  it("pleacă direct la apăsare, cu o singură cerere și fără confirmare; refuzul apare sub buton", async () => {
    vi.mocked(getImopediaBoostInfo).mockResolvedValue({ published: true, available: 3, error: null } as never);
    vi.mocked(runImopediaBoost).mockResolvedValue({ ok: false, message: "Imopedia: oferta nu poate fi ridicată acum." } as never);
    const c = await mount(<ImopediaBoostButton propertyId="11111111-1111-4111-8111-111111111111" />);
    await settle(() => c.querySelector("button") !== null);
    await act(async () => { c.querySelector("button")!.click(); });
    noDialog();
    await settle(() => c.querySelector('[role="alert"]') !== null);
    expect(runImopediaBoost).toHaveBeenCalledTimes(1);
    expect(c.querySelector('[role="alert"]')?.textContent).toBe("Imopedia: oferta nu poate fi ridicată acum.");
  });
});

describe("cardurile de promovare nu mai au ferestre de confirmare", () => {
  it.each(["HomezzPromotionsPanel.tsx", "ImopediaBoostButton.tsx", "PropertyImobiliarePromotionsCard.tsx"])("%s", (file) => {
    const source = readFileSync(`src/components/app/${file}`, "utf8");
    expect(source).not.toMatch(/AlertDialog|DialogContent|window\.confirm/);
  });

  it("bifa „Promovat” pleacă imediat pe anunțurile publicate și revine la eroare", () => {
    const source = readFileSync("src/components/app/PropertyPortalsCard.tsx", "utf8");
    expect(source).toContain('if (cell.selected && cell.state === "published") void togglePromotedNow(cell, next === true);');
    expect(source).toContain("setPromotedChecked((prev) => ({ ...prev, [cell.portalId]: before }));");
    expect(source).toContain("data-portal-promoted-error={cell.portalId}");
    expect(source).toContain('if (typeof next === "boolean" && imobiliarePublished) void toggleImobiliarePromotionNow(id, next);');
  });
});
