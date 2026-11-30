// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { AdsDashboardView } from "./AdsDashboardView";
import { adsRates, type AdsDashboard } from "@/lib/ads-dashboard";

const totals = { impressions: 247, clicks: 10, cost: 163.25, conversions: 0, conversionsValue: 0 };
const data: AdsDashboard = {
  account: { id: "1", name: "Habitoo CRM", currency: "RON", timeZone: "Europe/Bucharest" },
  period: { start: "2026-11-24", end: "2026-11-30", days: 7 },
  totals: { ...totals, ...adsRates(totals) },
  daily: [{ date: "2026-11-30", ...totals }],
  campaigns: [{ id: "c1", name: "Probă gratuită", status: "ENABLED", primaryStatus: "ELIGIBLE", channel: "SEARCH", bidding: "MAXIMIZE_CONVERSIONS", dailyBudget: 50, searchImpressionShare: 0.3227, ...totals, ...adsRates(totals) }],
  keywords: [{ text: "crm imobiliare", matchType: "PHRASE", campaign: "Probă gratuită", ...totals, ...adsRates(totals) }],
  conversionActions: [{ name: "Înscriere probă gratuită", category: "SIGNUP", primary: true, status: "ENABLED", conversions: 0 }],
  fetchedAt: "2026-11-30T16:00:00Z",
};

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
(globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
let mounted: Root | null = null;
function render(el: React.ReactElement) {
  const host = document.createElement("div"); document.body.appendChild(host);
  mounted = createRoot(host); act(() => mounted?.render(el));
  return document.body.textContent ?? "";
}
afterEach(() => { if (mounted) act(() => mounted?.unmount()); mounted = null; document.body.innerHTML = ""; });

describe("tabloul reclamelor", () => {
  it("fără conversii nu afișează un cost pe conversie inventat", () => {
    const text = render(<AdsDashboardView data={data} dimmed={false} />);
    expect(text).toContain("Nicio conversie înregistrată în perioadă");
    expect(text).not.toContain("Cost pe conversie");
    expect(text).toContain("Cost mediu pe clic: 16,33 RON");
    expect(text).toContain("4,05% din afișări");
  });

  it("arată campania cu starea, bugetul și cota de afișări", () => {
    render(<AdsDashboardView data={data} dimmed={false} />);
    const row = [...document.querySelectorAll("tr")].find((tr) => tr.textContent?.includes("Probă gratuită") && tr.textContent.includes("Căutare"));
    expect(row?.textContent).toContain("Activă");
    expect(row?.textContent).toContain("50,00 RON");
    expect(row?.textContent).toContain("32,27%");
  });
});
