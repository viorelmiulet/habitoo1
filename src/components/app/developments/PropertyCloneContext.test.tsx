// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { PropertyCloneContext, cloneContextKind, type CloneContextProperty } from "./PropertyCloneContext";

const reads = vi.hoisted(() => ({
  original: null as { id: string; reference: string | null } | null,
  copies: [] as { id: string; cloned_from_property_id: string; development_id: string | null }[],
  error: null as { message: string } | null,
}));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, params, children, ...props }: { to: string; params: { id: string }; children: ReactNode }) =>
    <a href={to.replace("$id", params.id)} {...props}>{children}</a>,
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: () => ({
  select: () => ({ eq: (_column: string, _id: string) => ({
    is: () => ({ not: async () => ({ data: reads.copies, error: null }) }),
    maybeSingle: async () => ({ data: reads.original, error: reads.error }),
  }) }),
}) } }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const copy: CloneContextProperty = { id: "copy", development_id: "development", cloned_from_property_id: "original" };
let root: Root | undefined;
let element: HTMLDivElement;
beforeEach(() => {
  reads.original = null; reads.copies = []; reads.error = null;
  element = document.createElement("div"); document.body.appendChild(element);
});
afterEach(async () => { await act(async () => root?.unmount()); root = undefined; element.remove(); });

async function render(property: CloneContextProperty) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  root = createRoot(element);
  await act(async () => root?.render(<QueryClientProvider client={client}>
    <PropertyCloneContext property={property} names={[{ id: "development", name: "Parcul Verde" }]} />
  </QueryClientProvider>));
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 30)); });
}

it("copia cu original accesibil arată referința și duce la original", async () => {
  reads.original = { id: "original", reference: "HB-1126" };
  await render(copy);
  expect(cloneContextKind(copy, [])).toBe("copy");
  expect(element.querySelector("aside")?.textContent).toContain("originalul HB-1126");
  const link = [...element.querySelectorAll("a")].find((item) => item.textContent?.includes("Deschide originalul"));
  expect(link?.getAttribute("href")).toBe("/app/properties/original");
});

it("copia cu original inaccesibil păstrează nota fără referință sau legătură", async () => {
  await render(copy);
  expect(element.querySelector("aside")).not.toBeNull();
  // SV2: textul cerut de proprietar, plus excepția pozelor, ca nota să nu promită mai mult decât este adevărat.
  expect(element.textContent).toContain("Conținutul, starea, pozele și textele per portal sunt comune cu originalul. Ce modifici aici se salvează și în original, și în celelalte copii ale lui.");
  expect(element.textContent).toContain("Excepție: pozele.");
  expect(element.textContent).not.toContain("se pierde când originalul este modificat");
  expect(element.textContent).not.toContain("oprit");
  expect(element.textContent).not.toContain("HB-");
  expect(element.querySelector("a")).toBeNull();
});

it("o eroare la citirea originalului nu expune referința sau butonul", async () => {
  reads.original = { id: "original", reference: "HB-SECRET" };
  reads.error = { message: "Acces refuzat" };
  await render(copy);
  expect(element.querySelector("aside")).not.toBeNull();
  expect(element.textContent).not.toContain("HB-SECRET");
  expect(element.querySelector("a")).toBeNull();
});

it("un original citibil fără referință are în continuare buton", async () => {
  reads.original = { id: "original", reference: null };
  await render(copy);
  expect([...element.querySelectorAll("a")].find((link) => link.textContent?.includes("Deschide originalul"))?.getAttribute("href"))
    .toBe("/app/properties/original");
});

it("originalul cu copii din ansamblu arată nota scurtă lângă marcaje", async () => {
  reads.copies = [{ id: "copy", cloned_from_property_id: "original", development_id: "development" }];
  await render({ id: "original" });
  expect(element.textContent).toContain("Copiat în: Parcul Verde");
  expect(element.querySelector("aside")?.textContent).toContain("Modificările acestui anunț se preiau automat în copiile lui din ansambluri");
  expect(element.querySelector("aside")?.textContent).toContain("se șterg și copiile");
});

it("originalul fără copii și anunțul fără legătură nu primesc notă", async () => {
  await render({ id: "unrelated" });
  expect(cloneContextKind({ id: "unrelated" }, [])).toBeNull();
  expect(element.querySelector("aside")).toBeNull();
  expect(element.textContent).toBe("");
});

it("clona obișnuită păstrează marcajul dar nu primește notă", async () => {
  reads.original = { id: "original", reference: "HB-1126" };
  await render({ id: "plain-clone", cloned_from_property_id: "original" });
  expect(cloneContextKind({ id: "plain-clone", cloned_from_property_id: "original" }, [])).toBeNull();
  expect(element.querySelector("aside")).toBeNull();
  expect(element.textContent).toContain("Copie a");
});

it("copia ștearsă nu primește notă", async () => {
  await render({ ...copy, deleted_at: "2026-12-11T00:00:00Z" });
  expect(element.querySelector("aside")).toBeNull();
});

it("copia care are la rândul ei copii arată ambele avertizări", async () => {
  reads.original = { id: "original", reference: "HB-1126" };
  reads.copies = [{ id: "nested-copy", cloned_from_property_id: "copy", development_id: "development" }];
  await render(copy);
  expect(element.querySelector("aside")?.textContent).toContain("originalul HB-1126");
  expect(element.querySelector("aside")?.textContent).toContain("Modificările acestui anunț se preiau automat în copiile lui");
});