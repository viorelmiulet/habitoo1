// AB1 — pagina „Abonament”: Solo nu poate fi ales lunar, iar agenția cu preț păstrat îl vede numai la planul ei.
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { SubscriptionChoiceView } from "./SubscriptionChoiceView";

type Data = Parameters<typeof SubscriptionChoiceView>[0]["data"];
const base = { organizationId: "o", organizationName: "Agenția Inventată", plan: "basic", activeAgents: 0, activeAccounts: 1, status: "active", requests: [] } as unknown as Data;
const pendingAnnual = [{ id: "r1", status: "pending", plan: "basic", term: "12m", note: null, email: null, requested_at: "2026-12-29T08:00:00Z", rejection_reason: null }];
const render = (data: Data) => renderToStaticMarkup(<SubscriptionChoiceView data={data} saving={false} onSubmit={() => {}} onCancel={() => {}} />);
/** Cardul unui plan: de la titlul lui până la titlul următorului. */
const card = (html: string, plan: string) => {
  const start = html.indexOf(`>${plan}</h2>`);
  const next = html.indexOf("</article>", start);
  return html.slice(start, next);
};

describe("AB1b: Solo are un singur cont cu totul", () => {
  it("cu un agent pe lângă administrator, Solo nu poate fi ales și spune câte conturi are agenția", () => {
    const solo = card(render({ ...base, activeAgents: 1, activeAccounts: 2, initialTerm: "12m" } as Data), "Solo");
    expect(solo).toContain("Planul Solo are un singur cont, dar agenția are 2 conturi active, cu tot cu invitațiile în așteptare.");
    expect(solo).toMatch(/<button[^>]*disabled=""/);
  });
  it("un al doilea administrator, fără niciun agent, tot blochează Solo", () => {
    const solo = card(render({ ...base, activeAgents: 0, activeAccounts: 2, initialTerm: "12m" } as Data), "Solo");
    expect(solo).toMatch(/<button[^>]*disabled=""/);
  });
});

describe("AB1: alegerea abonamentului", () => {
  it("arată cele patru planuri, în ordine, cu conturile lor", () => {
    const html = render(base);
    expect([...html.matchAll(/<h2 class="text-2xl font-semibold">([^<]+)<\/h2>/g)].map((m) => m[1])).toEqual(["Solo", "Basic", "Pro", "Unlimited"]);
    expect(card(html, "Solo")).toContain("un singur cont");
    expect(card(html, "Solo")).not.toContain("1 agent");
    expect(card(html, "Basic")).toContain("5 agenți");
  });
  it("la „Lunar”, Solo arată același preț ca la „Anual” și poate fi ales (AB5); celelalte au prețul lunar nou", () => {
    const html = render(base);
    const solo = card(html, "Solo");
    expect(solo).not.toContain("Numai plată anuală");
    expect(solo).toContain(">5 €<");
    expect(solo).toContain("Facturat anual: 60 € + TVA pe an");
    expect(solo).not.toMatch(/<button[^>]*disabled=""/);
    expect(card(html, "Basic")).toContain(">30 €<");
    expect(card(html, "Basic")).not.toMatch(/<button[^>]*disabled=""[^>]*>Alege/);
    expect(card(html, "Pro")).toContain(">50 €<");
    expect(card(html, "Unlimited")).toContain(">200 €<");
  });
  it("la „Anual”, Solo poate fi ales la 60 € pe an, fără mențiune de reducere; celelalte au −50%", () => {
    const html = render({ ...base, requests: pendingAnnual } as unknown as Data);
    const solo = card(html, "Solo");
    expect(solo).toContain(">5 €<");
    expect(solo).toContain("Facturat anual: 60 € + TVA pe an");
    expect(solo).not.toContain("total anual");
    expect(solo).not.toContain("−50%");
    expect(solo).not.toMatch(/<button[^>]*disabled=""/);
    expect(card(html, "Basic")).toContain("Facturat anual: 180 € + TVA pe an · −50% față de plata lunară");
    expect(card(html, "Pro")).toContain("Facturat anual: 300 € + TVA pe an");
    expect(card(html, "Unlimited")).toContain("Facturat anual: 1.200 € + TVA pe an");
  });
  it("agenția cu preț păstrat îl vede la planul ei, cu mențiunea, iar la celelalte planuri prețurile noi", () => {
    const html = render({ ...base, legacyPricePlan: "basic" } as unknown as Data);
    const basic = card(html, "Basic");
    expect(basic).toContain(">10 €<");
    expect(basic).toContain("Prețul tău actual, păstrat cât rămâi pe acest plan");
    for (const plan of ["Solo", "Pro", "Unlimited"]) expect(card(html, plan)).not.toContain("Prețul tău actual");
    expect(card(html, "Pro")).toContain(">50 €<");
    expect(card(html, "Pro")).toContain("prețul tău actual nu se mai păstrează");
    const annual = render({ ...base, legacyPricePlan: "basic", requests: pendingAnnual } as unknown as Data);
    expect(card(annual, "Basic")).toContain("Facturat anual: 60 € + TVA pe an");
  });
  it("agenția fără preț păstrat nu vede mențiunea nicăieri", () => {
    const html = render(base);
    expect(html).not.toContain("Prețul tău actual");
    expect(html).not.toContain("nu se mai păstrează");
  });
});
