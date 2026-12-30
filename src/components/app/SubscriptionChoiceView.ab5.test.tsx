// @vitest-environment jsdom
// AB5 — pagina „Abonament”: cardul Solo are același preț la „Lunar” și la „Anual”, iar cererea Solo pleacă anuală
// din ambele poziții ale comutatorului. Numai date inventate.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { SubscriptionChoiceView } from "./SubscriptionChoiceView";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Props = Parameters<typeof SubscriptionChoiceView>[0];
const data = { organizationId: "o", organizationName: "Agenția Inventată", plan: "basic", activeAgents: 0, activeAccounts: 1, status: "active", requests: [] } as unknown as Props["data"];

let root: ReturnType<typeof createRoot> | null = null;
let host: HTMLElement;
let onSubmit: ReturnType<typeof vi.fn<Props["onSubmit"]>>;

beforeEach(() => {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  onSubmit = vi.fn<Props["onSubmit"]>();
  act(() => root!.render(<SubscriptionChoiceView data={data} saving={false} onSubmit={onSubmit} onCancel={() => {}} />));
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
});

const text = (el: Element) => (el.textContent ?? "").replace(/\s+/g, " ").trim();
const card = (plan: string) => [...host.querySelectorAll("article")].find((a) => a.querySelector("h2")?.textContent === plan)!;
const button = (label: string, within: ParentNode = document.body) => [...within.querySelectorAll("button")].find((b) => text(b) === label)!;
const click = (el: Element) => act(() => { (el as HTMLElement).click(); });
/** Prețul cardului: suma cu unitatea și rândul de sub ea. */
const price = (plan: string) => [...card(plan).querySelectorAll("p")].slice(1, 3).map(text);

describe("AB5: cardul Solo pe pagina „Abonament”", () => {
  it("arată același preț la „Lunar” și la „Anual”, fără „Numai plată anuală”, reducere sau preț tăiat", () => {
    const monthly = price("Solo");
    expect(monthly).toEqual(["5 € + TVA pe lună", "Facturat anual: 60 € + TVA pe an"]);
    expect(button("Alege", card("Solo")).disabled).toBe(false);
    click(button("Anual"));
    expect(price("Solo")).toEqual(monthly);
    expect(button("Alege", card("Solo")).disabled).toBe(false);
    click(button("Lunar"));
    expect(price("Solo")).toEqual(monthly);
    for (const forbidden of ["Numai plată anuală", "−50%", "reducere", "total anual", "30 de zile"]) expect(text(card("Solo"))).not.toContain(forbidden);
    expect(card("Solo").querySelector("s, del, .line-through")).toBeNull();
  });

  it("celelalte planuri se schimbă cu comutatorul, ca până acum", () => {
    expect(price("Basic")).toEqual(["30 € + TVA pe lună", "Facturat la fiecare 30 de zile"]);
    click(button("Anual"));
    expect(price("Basic")).toEqual(["15 € + TVA pe lună", "Facturat anual: 180 € + TVA pe an · −50% față de plata lunară"]);
    expect(price("Unlimited")).toEqual(["100 € + TVA pe lună", "Facturat anual: 1.200 € + TVA pe an · −50% față de plata lunară"]);
  });

  it.each(["Lunar", "Anual"])("cu comutatorul pe „%s”, cererea Solo pleacă anuală", (position) => {
    click(button(position));
    click(button("Alege", card("Solo")));
    expect(text(document.body)).toContain("Solo · anual · 5 € + TVA pe lună, facturat anual: 60 € + TVA pe an");
    click(button("Trimite cererea"));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0]?.[0]).toMatchObject({ plan: "solo", term: "12m" });
  });

  it("cererea Basic pleacă cu termenul ales", () => {
    click(button("Alege", card("Basic")));
    click(button("Trimite cererea"));
    expect(onSubmit.mock.calls[0]?.[0]).toMatchObject({ plan: "basic", term: "30d" });
  });
});
