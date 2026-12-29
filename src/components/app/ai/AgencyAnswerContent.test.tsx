// @vitest-environment jsdom
// HA2 — linkurile din răspunsurile lui Habi: anunțul și lead-ul pomenite devin apăsabile oriunde în text, iar orice
// altă adresă scrisă de model rămâne text.
import { afterEach, describe, expect, it } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";

import { OFFER_SITE } from "@/lib/marketing/offer-seo";
import { AgencyAnswerContent } from "./AgencyAnswerContent";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const PROPERTY = "22222222-2222-4222-8222-222222222222";
const LEAD = "33333333-3333-4333-8333-333333333333";
const roots: Root[] = [];
async function render(content: string) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  roots.push(root);
  await act(async () => { root.render(<AgencyAnswerContent content={content} />); });
  return host;
}
const links = (host: HTMLElement) => [...host.querySelectorAll("a")].map((a) => [a.textContent, a.getAttribute("href")]);
afterEach(() => { act(() => { for (const root of roots.splice(0)) root.unmount(); }); document.body.innerHTML = ""; });

describe("HA2: linkurile din răspunsul lui Habi", () => {
  it("anunțul și lead-ul pomenite în frază devin linkuri către paginile lor", async () => {
    const host = await render(`De 2 camere ai [HAB-102](/app/properties/${PROPERTY}), cerut de [Client Inventat](/app/leads?lead=${LEAD}).`);
    expect(links(host)).toEqual([["HAB-102", `/app/properties/${PROPERTY}`], ["Client Inventat", `/app/leads?lead=${LEAD}`]]);
    expect(host.textContent).toBe("De 2 camere ai HAB-102, cerut de Client Inventat.");
  });

  it("contactul, ansamblul, contractul, rapoartele și linkul public al ofertei sunt permise", async () => {
    const host = await render(
      [`[Ion](/app/contacts/${PROPERTY})`, `[Ansamblu](/app/developments/${PROPERTY})`, `[CT-1](/app/contracts/${PROPERTY})`, "[Rapoarte](/app/reports)", `[oferta](${OFFER_SITE}/oferta/apartament-2-camere-militari)`].join(" · "),
    );
    expect(links(host).map(([, href]) => href)).toEqual([
      `/app/contacts/${PROPERTY}`, `/app/developments/${PROPERTY}`, `/app/contracts/${PROPERTY}`, "/app/reports", `${OFFER_SITE}/oferta/apartament-2-camere-militari`,
    ]);
    expect(host.querySelector('a[href^="https://"]')?.getAttribute("rel")).toBe("noopener noreferrer");
  });

  it("orice altă adresă rămâne text: alt site, cod, o pagină neprevăzută sau un identificator greșit", async () => {
    const text = `[a](javascript:alert(1)) [b](https://alt-site.invalid/x) [c](/app/settings) [d](/app/properties/123) [e](${OFFER_SITE}.alt.invalid/oferta/x)`;
    const host = await render(text);
    expect(links(host)).toEqual([]);
    expect(host.textContent).toBe(text);
  });

  it("rândul de listă de până acum rămâne la fel", async () => {
    const host = await render(`Titlu\n- [Anunț](/app/properties/${PROPERTY})\n- [Extern](javascript:alert(1))`);
    expect(links(host)).toEqual([["Anunț", `/app/properties/${PROPERTY}`]]);
    expect([...host.querySelectorAll("p")].map((p) => p.textContent)).toEqual(["Titlu", "Anunț", "- [Extern](javascript:alert(1))"]);
  });
});
