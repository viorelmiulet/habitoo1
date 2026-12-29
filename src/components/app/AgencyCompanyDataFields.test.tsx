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
type Extra = { company_vat_payer?: boolean | null; registered_seat?: string | null; registered_address?: string | null; material_address?: string | null; city?: string | null; county?: string | null };
function render(org: (typeof ORG | (Omit<typeof ORG, "company_verified_at"> & { company_verified_at: null })) & Extra, canEdit = true) {
  document.body.innerHTML = "";
  host = document.createElement("div");
  document.body.appendChild(host);
  act(() => createRoot(host).render(<QueryClientProvider client={new QueryClient()}><AgencyCompanyDataFields org={org} canEdit={canEdit} /></QueryClientProvider>));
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

// TV2: starea de plătitor de TVA, codul de TVA și sediul social complet, pe ecran.
describe("Plătitor de TVA și sediul social, pe ecran", () => {
  beforeEach(() => { vi.clearAllMocks(); });
  const vat = () => [...host.querySelectorAll('[data-testid="company-vat"]')].map((row) => `${row.children[0]?.textContent}: ${row.children[1]?.textContent}`);
  const seat = () => host.querySelector('[data-testid="company-seat"]')?.textContent ?? null;
  const DIGITS = { ...ORG, cui: "99000174" };

  // TV3: un singur câmp „CIF”, în locul lui „CUI” și „Cod TVA”.
  it("plătitor: „CIF” cu „RO” și „Plătitor de TVA: Da”; fără „CUI” și fără „Cod TVA”", () => {
    render({ ...DIGITS, company_vat_payer: true });
    expect(vat()).toEqual(["Plătitor de TVA: Da"]);
    expect(host.textContent).toContain("CIFRO99000174");
    expect(host.textContent).not.toMatch(/CUI|Cod TVA/);
  });

  it("CUI salvat deja cu „RO”: plătitorul nu îl dublează, neplătitorul îl arată fără „RO”", () => {
    render({ ...ORG, company_vat_payer: true });
    expect(host.textContent).toContain("CIFRO99000174");
    expect(host.textContent).not.toContain("RORO");
    render({ ...ORG, company_vat_payer: false });
    expect(host.textContent).toContain("CIF99000174");
    expect(host.textContent).not.toContain("RO99000174");
  });

  it("neplătitor: „Nu” și CIF fără „RO”; neverificat: „Neverificat” și CIF-ul cum este salvat", () => {
    render({ ...DIGITS, company_vat_payer: false });
    expect(vat()).toEqual(["Plătitor de TVA: Nu"]);
    expect(host.textContent).toContain("CIF99000174");
    render({ ...DIGITS, company_vat_payer: null });
    expect(vat()).toEqual(["Plătitor de TVA: Neverificat"]);
    expect(host.textContent).toContain("CIF99000174");
    render(ORG);
    expect(vat()).toEqual(["Plătitor de TVA: Neverificat"]);
    expect(host.textContent).toContain(`CIF${ORG.cui}`);
  });

  it("le vede și agentul, care nu poate reîncărca datele", () => {
    render({ ...DIGITS, company_vat_payer: true, registered_address: "Str. Plăsmuită, nr. 8", city: "Cluj-Napoca", county: "Cluj" }, false);
    expect(vat()).toEqual(["Plătitor de TVA: Da"]);
    expect(seat()).toContain("Str. Plăsmuită, nr. 8, Cluj-Napoca, jud. Cluj");
    expect([...host.querySelectorAll("button")]).toHaveLength(0);
  });

  it.each([
    ["sat cu comună", { registered_address: "Str. Rezervelor, nr. 56", city: "Dudu, com. Chiajna", county: "Ilfov" }, "Str. Rezervelor, nr. 56, Dudu, com. Chiajna, jud. Ilfov"],
    ["oraș", { registered_address: "Str. Plăsmuită, nr. 8", city: "Cluj-Napoca", county: "Cluj" }, "Str. Plăsmuită, nr. 8, Cluj-Napoca, jud. Cluj"],
    ["București", { registered_address: "Sector 3, Str. Sediului, nr. 10, Bl. A1", city: "București", county: "București" }, "București, Sector 3, Str. Sediului, nr. 10, Bl. A1"],
  ])("fără sediu complet încă, „Sediul social” arată o singură dată valoarea veche: %s", (_label, place, full) => {
    render({ ...DIGITS, ...place });
    expect(seat()).toBe(`Sediul social${full}`);
  });

  it("TV3: „Sediul social” apare o singură dată, complet, cum a venit de la ANAF, chiar dacă orașul biroului este altul", () => {
    const full = "Str. Născocită, nr. 35BIS, camera 1, sat Valea Fictivă, com. Poiana Demo, jud. Ilfov";
    render({ ...DIGITS, registered_seat: full, registered_address: "Str. Născocită, nr. 35BIS, camera 1", material_address: "Bd. Inventat nr. 3", city: "Bucuresti", county: "Ilfov" });
    expect(seat()).toBe(`Sediul social${full}`);
    expect(host.textContent).not.toContain("Sediul complet, cum apare în contracte");
    expect(host.textContent?.split("Sediul social")).toHaveLength(2);
    expect(host.textContent).not.toContain("Bucuresti");
  });

  it("fără sediu social salvat, rândul lipsește", () => {
    render({ ...DIGITS, city: "Cluj-Napoca", county: "Cluj" });
    expect(seat()).toBeNull();
  });

  it("Reîncarcă: schimbarea stării de TVA apare între diferențe, lângă celelalte", async () => {
    mocks.preview.mockResolvedValue({ ok: true, diffs: [NAME], notices: ["Firma a devenit plătitoare de TVA"], status: "activa", version: "v1", verifiedAt: "2027-07-01T09:05:00.000Z" });
    render(DIGITS);
    await click("Reîncarcă datele din ANAF");
    expect(diffText()).toContain("Firma a devenit plătitoare de TVA");
    expect(diffText()).toContain("Denumire legală: FIRMA FICTIVA SRL → FIRMA FICTIVA GRUP SRL");
    expect(button("Aplică modificările")).toBeTruthy();
  });

  it("Reîncarcă: numai starea de TVA s-a schimbat — este arătată, fără nimic de aplicat", async () => {
    mocks.preview.mockResolvedValue({ ok: true, diffs: [], notices: ["Firma nu mai este plătitoare de TVA"], status: "activa", version: "v1", verifiedAt: "2027-07-01T09:05:00.000Z" });
    render(DIGITS);
    await click("Reîncarcă datele din ANAF");
    expect(diffText()).toContain("Firma nu mai este plătitoare de TVA");
    expect(button("Aplică modificările")).toBeUndefined();
    expect(mocks.toast.success).not.toHaveBeenCalled();
    await click("Închide");
    expect(diffText()).toBeNull();
  });
});
