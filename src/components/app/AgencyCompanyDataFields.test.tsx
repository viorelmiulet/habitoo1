// @vitest-environment jsdom
// CR5: „Reîncarcă datele din ANAF” pe ecran — data verificării, diferențele și reafișarea lor când răspunsul s-a schimbat.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const mocks = vi.hoisted(() => ({ preview: vi.fn(), apply: vi.fn(), toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (f: unknown) => f, createServerFn: () => ({}) }));
vi.mock("@/lib/company-lookup.functions", () => ({ previewAnafReload: mocks.preview, applyAnafReload: mocks.apply }));
vi.mock("@/lib/agency-public-data.functions", () => ({ completeAgencyCompanyData: vi.fn() }));
vi.mock("@/components/ui/sonner", () => ({ toast: mocks.toast }));
vi.mock("@/hooks/use-session", () => ({ currentUserQueryKey: ["current-user"] }));

import { AgencyCompanyDataFields } from "./AgencyCompanyDataFields";

let host: HTMLDivElement;
const ORG = { legal_name: "FIRMA FICTIVA SRL", cui: "RO99000174", trade_registry_number: "J40/1/2020", company_verified_at: "2027-01-15T22:30:00.000Z" };
function render(org: typeof ORG | (Omit<typeof ORG, "company_verified_at"> & { company_verified_at: null })) {
  document.body.innerHTML = "";
  host = document.createElement("div");
  document.body.appendChild(host);
  act(() => createRoot(host).render(<QueryClientProvider client={new QueryClient()}><AgencyCompanyDataFields org={org} canEdit /></QueryClientProvider>));
}
const button = (text: string) => [...host.querySelectorAll("button")].find((b) => b.textContent === text)!;
const click = async (text: string) => { await act(async () => { button(text).click(); await new Promise((resolve) => setTimeout(resolve, 0)); }); };
const verified = () => host.querySelector('[data-testid="anaf-verified-at"]')?.textContent ?? null;
const diffText = () => host.querySelector('[data-testid="anaf-diff"]')?.textContent ?? null;
const NAME = { field: "legal_name", label: "Denumire legală", current: "FIRMA FICTIVA SRL", next: "FIRMA FICTIVA GRUP SRL" };

describe("Reîncarcă datele din ANAF, pe ecran", () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it("arată data ultimei verificări pe ora României", () => {
    render(ORG);
    expect(verified()).toBe("Verificat la ANAF: 16.01.2027, 00:30");
  });

  it("fără nicio verificare salvată, rândul lipsește", () => {
    render({ ...ORG, company_verified_at: null });
    expect(verified()).toBeNull();
  });

  it("fără diferențe: data verificării se schimbă pe loc", async () => {
    mocks.preview.mockResolvedValue({ ok: true, diffs: [], status: "activa", version: "v1", verifiedAt: "2027-07-01T09:05:00.000Z" });
    render(ORG);
    await click("Reîncarcă datele din ANAF");
    expect(verified()).toBe("Verificat la ANAF: 01.07.2027, 12:05");
    expect(mocks.toast.success).toHaveBeenCalledWith("Datele sunt deja la zi cu ANAF.");
    expect(diffText()).toBeNull();
  });

  it("ANAF nu răspunde: mesajul apare, iar data verificării rămâne cea veche", async () => {
    mocks.preview.mockResolvedValue({ ok: false, message: "Registrul ANAF nu răspunde acum. Încearcă mai târziu." });
    render(ORG);
    await click("Reîncarcă datele din ANAF");
    expect(mocks.toast.error).toHaveBeenCalledWith("Registrul ANAF nu răspunde acum. Încearcă mai târziu.");
    expect(verified()).toBe("Verificat la ANAF: 16.01.2027, 00:30");
  });

  it("„Aplică” trimite răspunsul arătat; dacă s-a schimbat între timp, diferențele noi se arată din nou", async () => {
    mocks.preview.mockResolvedValue({ ok: true, diffs: [NAME], status: "activa", version: "v1", verifiedAt: "2027-07-01T09:05:00.000Z" });
    mocks.apply.mockResolvedValueOnce({ ok: false, stale: true, diffs: [{ ...NAME, next: "FIRMA FICTIVA HOLDING SRL" }], status: "activa", version: "v2", verifiedAt: "2027-07-01T09:12:00.000Z" });
    mocks.apply.mockResolvedValueOnce({ ok: true, changed: ["legal_name"] });
    render(ORG);
    await click("Reîncarcă datele din ANAF");
    expect(diffText()).toContain("FIRMA FICTIVA SRL → FIRMA FICTIVA GRUP SRL");
    await click("Aplică modificările");
    expect(mocks.apply).toHaveBeenLastCalledWith({ data: { fields: ["legal_name"], version: "v1" } });
    expect(mocks.toast.info).toHaveBeenCalledWith("Datele de la ANAF s-au schimbat între timp. Verifică din nou diferențele.");
    expect(diffText()).toContain("FIRMA FICTIVA SRL → FIRMA FICTIVA HOLDING SRL");
    expect(verified()).toBe("Verificat la ANAF: 01.07.2027, 12:12");
    await click("Aplică modificările");
    expect(mocks.apply).toHaveBeenLastCalledWith({ data: { fields: ["legal_name"], version: "v2" } });
    expect(diffText()).toBeNull();
    expect(mocks.toast.success).toHaveBeenCalledWith("Datele firmei au fost actualizate din ANAF.");
  });
});
