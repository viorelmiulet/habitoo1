// @vitest-environment jsdom
// TVA FINAL — butonul comutator „+ TVA” din formularul proprietății: un singur buton, lângă preț, neapăsat implicit,
// cu stare apăsată anunțată și folosit din tastatură. Date inventate.
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
class ResizeObserverStub { observe() {} unobserve() {} disconnect() {} }
(globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = ResizeObserverStub;

import { PropertyTransactionFields, emptyTransaction, transactionPayload, type TransactionValue } from "./PropertyTransactionFields";

let root: Root | null = null;
let host: HTMLDivElement | null = null;
let latest: TransactionValue = emptyTransaction;
afterEach(() => { act(() => root?.unmount()); host?.remove(); root = null; host = null; });

function Form({ initial }: { initial: TransactionValue }) {
  const [value, setValue] = useState(initial);
  latest = value;
  return <PropertyTransactionFields idPrefix="t" value={value} onChange={setValue} />;
}
function show(initial: TransactionValue = emptyTransaction) {
  host = document.createElement("div"); document.body.append(host);
  root = createRoot(host);
  act(() => root!.render(<Form initial={initial} />));
}
const toggles = () => [...document.querySelectorAll<HTMLButtonElement>("button[aria-pressed]")];
const click = (element: HTMLElement) => act(() => { element.click(); });

describe("butonul „+ TVA”", () => {
  it("un singur buton, lângă prețul de vânzare, neapăsat implicit; apăsarea îl comută și salvarea îl trimite", () => {
    show();
    expect(toggles()).toHaveLength(1);
    const button = toggles()[0]!;
    expect(button.textContent).toBe("+ TVA");
    expect(button.getAttribute("type")).toBe("button");
    expect(button.getAttribute("aria-pressed")).toBe("false");
    // Imediat lângă preț: același rând cu câmpul „Preț vânzare”, la înălțimea lui (44 px).
    expect(button.parentElement).toBe(document.getElementById("t-sale-price")!.parentElement);
    expect(button.previousElementSibling).toBe(document.getElementById("t-sale-price"));
    expect(button.className).toContain("h-11");
    expect(button.className).toContain("min-w-[44px]");
    expect(transactionPayload(latest).price_plus_vat).toBe(false);

    click(button);
    expect(toggles()[0]!.getAttribute("aria-pressed")).toBe("true");
    expect(toggles()[0]!.className).toContain("bg-gold");
    expect(toggles()[0]!.querySelector("svg")).not.toBeNull();
    expect(transactionPayload(latest).price_plus_vat).toBe(true);

    click(toggles()[0]!);
    expect(toggles()[0]!.getAttribute("aria-pressed")).toBe("false");
    expect(toggles()[0]!.querySelector("svg")).toBeNull();
    expect(transactionPayload(latest).price_plus_vat).toBe(false);
  });

  it("din tastatură: butonul primește focus și este un buton adevărat, deci Enter și Spațiu îl apasă", () => {
    show();
    const button = toggles()[0]!;
    button.focus();
    expect(document.activeElement).toBe(button);
    expect(button.tagName).toBe("BUTTON");
    expect(button.tabIndex).toBe(0);
    expect(button.disabled).toBe(false);
    expect(button.className).toContain("focus-visible:ring-2");
  });

  it("la o ofertă numai de închiriere stă lângă chirie; la vânzare și închiriere, lângă prețul de vânzare; starea se păstrează", () => {
    show({ ...emptyTransaction, for_sale: false, for_rent: true, rent_price: 2500, price_plus_vat: true });
    expect(toggles()).toHaveLength(1);
    expect(toggles()[0]!.previousElementSibling).toBe(document.getElementById("t-rent-price"));
    expect(toggles()[0]!.getAttribute("aria-pressed")).toBe("true");
    // Se bifează și vânzarea: butonul trece lângă prețul de vânzare, tot apăsat.
    click(document.getElementById("t-for-sale")!);
    expect(toggles()).toHaveLength(1);
    expect(toggles()[0]!.previousElementSibling).toBe(document.getElementById("t-sale-price"));
    expect(toggles()[0]!.getAttribute("aria-pressed")).toBe("true");
    expect(transactionPayload(latest)).toMatchObject({ for_sale: true, for_rent: true, price_plus_vat: true });
  });
});
