// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { CollaborationImportResult, CollaborationImportState, PropertyCollaborationImport } from "@/lib/collaboration-import";
import type { CollaborationOffer } from "@/lib/collaboration.functions";

const server = vi.hoisted(() => ({
  states: {} as Record<string, unknown>,
  property: { imported: false, note: null } as unknown,
  importResult: null as unknown,
  importError: null as string | null,
  importCalls: [] as string[],
}));
vi.mock("@/lib/collaboration-import.functions", () => ({
  getCollaborationImportStates: async () => server.states,
  getPropertyCollaborationImport: async () => server.property,
  importCollaborationOffer: async ({ data }: { data: { offerId: string } }) => {
    server.importCalls.push(data.offerId);
    if (server.importError) throw new Error(server.importError);
    return server.importResult;
  },
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, params, children, ...props }: { to: string; params: { id: string }; children: ReactNode }) =>
    <a href={to.replace("$id", params.id)} {...props}>{children}</a>,
}));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import { CollaborationImportAction, PropertyCollaborationGate, PropertyCollaborationImportNote, useCollaborationImportStates } from "./CollaborationImport";
import { PartnerOfferItem } from "@/components/app/PartnerOfferItem";

const OFFER = "11111111-1111-4111-8111-111111111111";
const state = (over: Partial<CollaborationImportState> = {}): CollaborationImportState => ({
  propertyId: "new-property", reference: "HB-2001", importedByName: "Ana Pop", importedByMe: false,
  importedAt: "2026-12-10T09:00:00Z", canOpen: true, ...over,
});
const result = (over: Partial<CollaborationImportResult> = {}): CollaborationImportResult => ({
  created: true, propertyId: "new-property", reference: "HB-2001", importedByName: "Tu", importedByMe: true,
  importedAt: "2026-12-11T09:00:00Z", photos: 3, ...over,
});

let root: Root | undefined;
let element: HTMLDivElement;
beforeEach(() => {
  server.states = {}; server.property = { imported: false, note: null }; server.importResult = result(); server.importError = null; server.importCalls = [];
  element = document.createElement("div"); document.body.appendChild(element);
});
afterEach(async () => { await act(async () => root?.unmount()); root = undefined; element.remove(); });

const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 30)); });
async function render(node: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } } });
  root = createRoot(element);
  await act(async () => root?.render(<QueryClientProvider client={client}>{node}</QueryClientProvider>));
  await settle();
}
const button = (text: string) => [...document.body.querySelectorAll("button")].find((b) => b.textContent?.trim() === text);
const openLink = () => [...element.querySelectorAll("a")].find((a) => a.textContent?.includes("Deschide anunțul"));
async function click(text: string) {
  const target = button(text);
  expect(target, `butonul „${text}”`).toBeTruthy();
  await act(async () => { target?.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
  await settle();
}

it("oferta neimportată are butonul, iar importul pornește doar după confirmare", async () => {
  await render(<CollaborationImportAction offerId={OFFER} />);
  expect(button("Importă în portofoliu")).toBeTruthy();
  await click("Importă în portofoliu");
  expect(server.importCalls).toEqual([]);
  const text = document.body.textContent ?? "";
  expect(text).toContain("anunț nou, activ și nepublicat");
  expect(text).toContain("Pozele apar treptat");
  expect(text).toContain("Agenția care deține anunțul este anunțată");
  expect(text).toContain("pui tu poziția pe hartă înainte de publicare");
  await click("Importă");
  expect(server.importCalls).toEqual([OFFER]);
});

it("renunțarea la confirmare nu importă nimic", async () => {
  await render(<CollaborationImportAction offerId={OFFER} />);
  await click("Importă în portofoliu");
  await click("Renunță");
  expect(server.importCalls).toEqual([]);
  expect(button("Importă în portofoliu")).toBeTruthy();
});

it("după import apar referința noului anunț și „Deschide anunțul”", async () => {
  await render(<CollaborationImportAction offerId={OFFER} />);
  await click("Importă în portofoliu");
  await click("Importă");
  expect(element.textContent).toContain("HB-2001");
  expect(openLink()?.getAttribute("href")).toBe("/app/properties/new-property");
  expect(button("Importă în portofoliu")).toBeUndefined();
});

it("oferta importată de un coleg arată cine și când, fără buton de import", async () => {
  server.states = { [OFFER]: state() };
  await render(<CollaborationImportAction offerId={OFFER} />);
  expect(element.textContent).toContain("Importat de Ana Pop, 10 dec. 2026");
  expect(openLink()?.getAttribute("href")).toBe("/app/properties/new-property");
  expect(button("Importă în portofoliu")).toBeUndefined();
});

it("importul unui coleg pe care nu îl pot deschide nu primește legătură", async () => {
  server.states = { [OFFER]: state({ canOpen: false }) };
  await render(<CollaborationImportAction offerId={OFFER} />);
  expect(element.textContent).toContain("Importat de Ana Pop");
  expect(openLink()).toBeUndefined();
  expect(button("Importă în portofoliu")).toBeUndefined();
});

it("motorul întoarce importul existent: apare cine l-a făcut, nu confirmarea de import nou", async () => {
  server.importResult = result({ created: false, importedByName: "Dan Radu", importedByMe: false, importedAt: "2026-12-09T09:00:00Z" });
  await render(<CollaborationImportAction offerId={OFFER} />);
  await click("Importă în portofoliu");
  await click("Importă");
  expect(element.textContent).toContain("Importat de Dan Radu, 9 dec. 2026");
  expect(element.textContent).not.toContain("a fost importată în portofoliul tău");
});

it("refuzul explicat de motor apare cu textul lui și butonul rămâne", async () => {
  server.importError = "Oferta nu mai este disponibilă în Colaborare.";
  await render(<CollaborationImportAction offerId={OFFER} />);
  await click("Importă în portofoliu");
  await click("Importă");
  expect(element.querySelector('[role="alert"]')?.textContent).toBe("Oferta nu mai este disponibilă în Colaborare.");
  expect(button("Importă în portofoliu")).toBeTruthy();
});

it("lista marchează doar ofertele importate de agenția mea", async () => {
  const offer = (id: string, title: string) => ({
    id, title, price: 100000, currency: "EUR", propertyType: "apartment", transactionKind: "sale", rooms: 2, surface: 50,
    district: null, city: "Cluj-Napoca", county: "Cluj", agencyName: "Agenția Nord", agencyLogoUrl: null, coverUrl: null,
    collabCommissionPercent: 2, myProposalCount: 0,
  }) as unknown as CollaborationOffer;
  const offers = [offer(OFFER, "Importată"), offer("22222222-2222-4222-8222-222222222222", "Neimportată")];
  server.states = { [OFFER]: state() };
  function List() {
    const states = useCollaborationImportStates();
    return <ul>{offers.map((o) => <PartnerOfferItem key={o.id} offer={o} view="cards" onDetails={() => {}} onPropose={() => {}} imported={Boolean(states.data?.[o.id])} />)}</ul>;
  }
  await render(<List />);
  const items = [...element.querySelectorAll("li")];
  expect(items).toHaveLength(2);
  expect(items[0].textContent).toContain("Importat");
  expect(items[1].textContent).not.toContain("Importat");
});

it("pagina anunțului importat arată nota de import și nu permite oferirea în Colaborare", async () => {
  const info: PropertyCollaborationImport = { imported: true, note: { agencyName: "Agenția Nord", importedAt: "2026-12-10T09:00:00Z", commissionPercent: 1.5, terms: "Vizionări doar cu agentul proprietății" } };
  server.property = info;
  await render(<>
    <PropertyCollaborationImportNote propertyId="p1" />
    <PropertyCollaborationGate locked={info.imported}><input type="checkbox" aria-label="Colaborare Habitoo" /></PropertyCollaborationGate>
  </>);
  const note = element.querySelector("aside")?.textContent ?? "";
  expect(note).toContain("Importat din Colaborare de la Agenția Nord, 10 dec. 2026");
  expect(note).toContain("1,5%");
  expect(note).toContain("Vizionări doar cu agentul proprietății");
  expect(element.querySelector('input[type="checkbox"]')).toBeNull();
  expect(element.textContent).toContain("Un anunț importat din Colaborare nu poate fi oferit mai departe.");
});

it("anunțul obișnuit nu are notă și păstrează opțiunea de Colaborare", async () => {
  await render(<>
    <PropertyCollaborationImportNote propertyId="p2" />
    <PropertyCollaborationGate locked={false}><input type="checkbox" aria-label="Colaborare Habitoo" /></PropertyCollaborationGate>
  </>);
  expect(element.querySelector("aside")).toBeNull();
  expect(element.querySelector('input[type="checkbox"]')).not.toBeNull();
});
