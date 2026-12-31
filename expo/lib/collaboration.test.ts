import { expect, mock, test } from "bun:test";

import {
  activeCollabFilters,
  clearCollabFilters,
  COLLAB_IMPORT_POINTS,
  collabCommission,
  collabDetailRows,
  collabFacts,
  collabFilterInput,
  collabFilterProblem,
  type CollabFilters,
  collabImportDone,
  collabImportedElsewhere,
  collabImportedLine,
  collabMessageToSend,
  collabNoticeRoute,
  collabNumber,
  type CollabOffer,
  type CollabOfferDetail,
  collabPlacesSummary,
  collabPrice,
  collabProblem,
  collabProposalsSent,
  collabTabs,
  collabTime,
  collabTone,
  collabTotal,
  collabWaiting,
  mergeCollabOffers,
  NO_COLLAB_FILTERS,
  proposalAgency,
  proposalClient,
  proposalMessages,
  proposeProblem,
  searchCollabPlaces,
} from "./collaboration";
import { GRID_GROUPS } from "./home-grid";
// The bundler hands each picture to expo-asset; here the picture's own file path stands in for it.
mock.module("expo-asset", () => ({ Asset: { fromModule: (file: { default: string }) => ({ uri: file.default }) } }));
Bun.plugin({
  name: "picture-paths",
  setup(build) {
    build.onLoad({ filter: /\.(jpe?g|png)$/ }, ({ path }) => ({ exports: { default: path }, loader: "object" }));
  },
});
const { isSampleData, sampleCollabClients, sampleCollabImport, sampleCollabMessage, sampleCollabOffer, sampleCollabOffers, sampleCollabOverview, sampleCollabPropose, sampleCollabProposals, sampleCollabStatus, sampleCollabThread, sampleNotices } = await import("./sample-data");

const NOW = new Date(2026, 11, 28, 10, 0);
const at = (day: number, hour = 9, minute = 5, year = 2026) => new Date(year, 11, day, hour, minute).toISOString();
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const filters = (over: Partial<CollabFilters> = {}): CollabFilters => ({ ...NO_COLLAB_FILTERS, ...over });

test("„Colaborare” stă în grila de pe Acasă, la „Piață și marketing”, ca în meniul site-ului", () => {
  const group = GRID_GROUPS.find((g) => g.title === "Piață și marketing");
  // Pictogramele adăugate ulterior în grup au testele lor; aici contează doar locul „Colaborării”.
  expect(group?.items.map((r) => [r.label, r.pathname])[0]).toEqual(["Colaborare", "/collaboration"]);
});

test("filtrele trimit doar ce s-a ales, cu numele de pe site", () => {
  expect(collabFilterInput(NO_COLLAB_FILTERS, 0)).toEqual({ offset: 0 });
  expect(
    collabFilterInput(filters({ q: "  parc  ", places: [{ value: "loc-1", label: "Centru — Orașul Exemplu" }], propertyType: "house", transaction: "rent", priceMin: "50.000", priceMax: "120 000 €", roomsMin: "2", surfaceMin: "45", agency: { id: id(9), name: "Agenția Model" }, sort: "commission-desc" }), 24),
  ).toEqual({ offset: 24, q: "parc", places: ["loc-1"], propertyType: "house", transaction: "rent", priceMin: 50000, priceMax: 120000, roomsMin: 2, surfaceMin: 45, agencyId: id(9), sort: "commission-desc" });
  // O sortare necunoscută (păstrată dintr-o versiune mai veche) nu ajunge la server.
  expect(collabFilterInput(filters({ sort: "altceva" }), 0)).toEqual({ offset: 0 });
  expect(collabNumber("")).toBeNull();
  expect(collabNumber("abc")).toBeNull();
});

test("filtrele active se numără fără căutare și sortare, iar „Șterge filtrele” le păstrează pe acestea", () => {
  expect(activeCollabFilters(NO_COLLAB_FILTERS)).toBe(0);
  expect(activeCollabFilters(filters({ q: "parc", sort: "price-asc" }))).toBe(0);
  const some = filters({ q: "parc", sort: "price-asc", transaction: "sale", priceMin: "1", priceMax: "2", agency: { id: id(9), name: "A" }, places: [{ value: "x", label: "X" }] });
  expect(activeCollabFilters(some)).toBe(4);
  expect(clearCollabFilters(some)).toEqual(filters({ q: "parc", sort: "price-asc" }));
  expect(collabFilterProblem(filters({ priceMin: "200", priceMax: "100" }))).toBe("Prețul minim este mai mare decât cel maxim.");
  expect(collabFilterProblem(filters({ priceMin: "100", priceMax: "200" }))).toBeNull();
  expect(collabFilterProblem(filters({ roomsMin: "40" }))).toBe("Numărul de camere este prea mare.");
});

test("locurile se caută fără diacritice, cele cu mai multe oferte primele", () => {
  const places = [{ value: "a", label: "Brașov — Brașov", count: 3 }, { value: "b", label: "Tâmpa — Brașov", count: 9 }, { value: "c", label: "Iași — Iași", count: 5 }];
  expect(searchCollabPlaces(places, "brasov").map((p) => p.value)).toEqual(["b", "a"]);
  expect(searchCollabPlaces(places, "IASI").map((p) => p.value)).toEqual(["c"]);
  expect(searchCollabPlaces(places, "").map((p) => p.value)).toEqual(["b", "c", "a"]);
  expect(searchCollabPlaces(places, "", 2)).toHaveLength(2);
  expect(collabPlacesSummary([])).toBe("Toate localitățile");
  expect(collabPlacesSummary([{ value: "a", label: "Brașov — Brașov" }])).toBe("Brașov — Brașov");
  expect(collabPlacesSummary([{ value: "a", label: "A" }, { value: "b", label: "B" }])).toBe("2 locuri alese");
});

test("prețul, comisionul, datele și numărătorile se scriu ca în restul aplicației", () => {
  expect(collabPrice(96000, "EUR")).toBe("96.000 €");
  expect(collabPrice(1500, "ron")).toBe("1.500 lei");
  expect(collabPrice(null, "EUR")).toBe("Preț nedisponibil");
  expect(collabCommission(1.5)).toBe("1,5% comision");
  expect(collabCommission(2)).toBe("2% comision");
  expect(collabCommission(null)).toBeNull();
  expect(collabFacts({ typeLabel: "Apartament", rooms: 2, surface: 54.5 })).toBe("Apartament, 2 camere, 54,5 m²");
  expect(collabFacts({ typeLabel: "Garsonieră", rooms: 1, surface: null })).toBe("Garsonieră, o cameră");
  expect(collabFacts({ typeLabel: "Hotel", rooms: 24, surface: null })).toBe("Hotel, 24 de camere");
  expect([collabTotal(0), collabTotal(1), collabTotal(19), collabTotal(24), collabTotal(1200)]).toEqual(["Nicio ofertă", "O ofertă", "19 oferte", "24 de oferte", "1.200 de oferte"]);
  expect([collabProposalsSent(0), collabProposalsSent(1), collabProposalsSent(3), collabProposalsSent(20)]).toEqual([null, "o propunere trimisă", "3 propuneri trimise", "20 de propuneri trimise"]);
  expect([proposalMessages(0), proposalMessages(1), proposalMessages(2), proposalMessages(21)]).toEqual(["Niciun mesaj", "Un mesaj", "2 mesaje", "21 de mesaje"]);
  expect([collabWaiting(0), collabWaiting(1), collabWaiting(3)]).toEqual([null, "O cerere așteaptă răspuns", "3 cereri așteaptă răspuns"]);
});

test("fișa ofertei are rândurile de pe site și lasă afară ce lipsește", () => {
  const offer = { typeLabel: "Apartament", transactionLabel: "Vânzare", rooms: 2, bathrooms: 1, surface: 54, floor: 0, buildYear: 2016, reference: "HB-12" } as CollabOfferDetail;
  expect(collabDetailRows(offer)).toEqual([
    { label: "Tip", value: "Apartament" }, { label: "Tranzacție", value: "Vânzare" }, { label: "Camere", value: "2" }, { label: "Băi", value: "1" },
    { label: "Suprafață", value: "54 m²" }, { label: "Etaj", value: "Parter" }, { label: "An construcție", value: "2016" }, { label: "Referință", value: "HB-12" },
  ]);
  expect(collabDetailRows({ typeLabel: "Teren", transactionLabel: null, rooms: null, bathrooms: null, surface: null, floor: null, buildYear: null, reference: null } as CollabOfferDetail)).toEqual([{ label: "Tip", value: "Teren" }]);
});

test("ora mesajelor: azi, ieri, apoi ziua, cu anul când e altul", () => {
  expect(collabTime(at(28), NOW)).toBe("azi, 09:05");
  expect(collabTime(at(27, 21, 10), NOW)).toBe("ieri, 21:10");
  expect(collabTime(at(20), NOW)).toBe("20 dec., 09:05");
  expect(collabTime(at(20, 9, 5, 2025), NOW)).toBe("20 dec. 2025, 09:05");
  expect(collabTime("nu e dată", NOW)).toBe("");
});

test("importul: cele patru puncte de pe site, cine a importat și ce spune rezultatul", () => {
  expect(COLLAB_IMPORT_POINTS).toHaveLength(4);
  expect(COLLAB_IMPORT_POINTS[2]).toBe("Agenția care deține anunțul este anunțată.");
  const state = { propertyId: id(1), reference: "HB-7", importedByName: "Radu Coleg", importedByMe: false, importedAt: at(20), canOpen: false };
  expect(collabImportedLine(state, NOW)).toBe("Importat de Radu Coleg, 20 dec.");
  expect(collabImportedLine({ ...state, importedByMe: true }, NOW)).toBe("Importat de tine, 20 dec.");
  expect(collabImportedElsewhere(state)).toBe("Anunțul HB-7 este în portofoliul colegului tău.");
  expect(collabImportedElsewhere({ reference: null })).toBe("Anunțul este în portofoliul colegului tău.");
  expect(collabImportDone({ ...state, created: true, photos: 3, importedByMe: true, canOpen: true })).toBe("Oferta a fost importată. Anunțul nou are referința HB-7.");
  expect(collabImportDone({ ...state, created: false, photos: 0, importedByMe: true })).toBe("Oferta era deja importată de tine.");
  expect(collabImportDone({ ...state, created: false, photos: 0 })).toBe("Oferta era deja importată de Radu Coleg.");
});

test("propunerile: cealaltă agenție și clientul, după direcție", () => {
  const p = { direction: "incoming" as const, ownerAgencyName: "Agenția Mea", requesterAgencyName: "Agenția Model", requesterAgentName: "Mihai Model", clientLabel: "Dan Mostră" };
  expect(proposalAgency(p)).toBe("Agenția Model · Mihai Model");
  expect(proposalAgency({ ...p, requesterAgentName: null })).toBe("Agenția Model");
  expect(proposalAgency({ ...p, direction: "outgoing" })).toBe("Agenția Mea");
  expect(proposalClient(p)).toBe("Client: Dan Mostră");
  expect(proposalClient({ ...p, direction: "outgoing" })).toBe("Client propus: Dan Mostră");
  expect(proposeProblem(null, false)).toBe("Alege clientul pe care îl propui.");
  expect(proposeProblem({ kind: "contact", id: id(1), label: "Ana" }, false)).toBeNull();
  expect(proposeProblem({ kind: "contact", id: id(1), label: "Ana" }, true)).toBe("Se trimite…");
  expect(collabMessageToSend("   ")).toBeNull();
  expect(collabMessageToSend("  Bună  ")).toBe("Bună");
  expect(collabMessageToSend("x".repeat(5000))).toHaveLength(4000);
});

test("cele trei liste; fără participare ofertele lipsesc", () => {
  expect(collabTabs(true, { offers: 128, outgoing: 0, incoming: 3 })).toEqual([{ value: "offers", label: "Oferte", count: "128" }, { value: "outgoing", label: "Trimise", count: null }, { value: "incoming", label: "Primite", count: "3" }]);
  expect(collabTabs(false, { offers: null, outgoing: 2, incoming: null }).map((t) => t.value)).toEqual(["outgoing", "incoming"]);
  expect(collabTabs(true, { offers: 5000, outgoing: null, incoming: null })[0]?.count).toBe("999+");
  // O stare nouă, necunoscută de această versiune, se arată neutru, nu strică ecranul.
  expect(collabTone("__unknown__")).toEqual(collabTone("neutral"));
  expect(collabTone("success")).not.toEqual(collabTone("danger"));
});

test("notificările de colaborare deschid propunerea lor; cele vechi, lista cererilor; celelalte rămân cum erau", () => {
  expect(collabNoticeRoute({ collaboration: { proposalId: id(7) } })).toEqual({ pathname: "/collaboration/proposal/[id]", params: { id: id(7) } });
  expect(collabNoticeRoute({ collaboration: { proposalId: null } })).toEqual({ pathname: "/collaboration", params: { tab: "incoming" } });
  expect(collabNoticeRoute({ collaboration: null })).toBeNull();
  // Un server mai vechi nu trimite câmpul: notificarea se deschide pe site, ca până acum.
  expect(collabNoticeRoute({})).toBeNull();
  expect(sampleNotices().some((n) => collabNoticeRoute(n) !== null)).toBe(true);
});

test("de ce nu s-a încărcat un ecran: propoziția serverului când există, altfel una scurtă", () => {
  expect(collabProblem("offline", "offers")).toMatchObject({ title: "Fără internet", retry: true });
  expect(collabProblem("access", "offers", "Contul agenției este suspendat.")).toMatchObject({ title: "Nu ai acces", message: "Contul agenției este suspendat.", retry: false });
  expect(collabProblem("missing", "proposal", "Propunerea nu există sau nu îți este accesibilă.")).toMatchObject({ title: "Propunerea nu mai există", message: "Propunerea nu există sau nu îți este accesibilă.", retry: false });
  expect(collabProblem("missing", "offer")).toMatchObject({ title: "Oferta nu mai este disponibilă", retry: false });
  expect(collabProblem("conflict", "offers", "Agenția ta nu participă la Colaborare Habitoo.")).toMatchObject({ title: "Colaborare indisponibilă", retry: false });
  expect(collabProblem("server", "proposals")).toMatchObject({ title: "Propunerile nu au putut fi încărcate", retry: true });
  expect(collabProblem("session", "offer").retry).toBe(false);
  for (const kind of ["offline", "access", "missing", "server", "preview", "session", "unknown"] as const) expect(JSON.stringify(collabProblem(kind, "offer"))).not.toMatch(/status|error|undefined|null\b/i);
});

test("pagina următoare se adaugă fără să repete o ofertă", () => {
  const offer = (n: number) => ({ id: id(n) }) as CollabOffer;
  expect(mergeCollabOffers([offer(1), offer(2)], [offer(2), offer(3)]).map((o) => o.id)).toEqual([id(1), id(2), id(3)]);
});

test("datele demonstrative: filtre, import repetat fără al doilea anunț, propunere, mesaj și stare", () => {
  expect(isSampleData()).toBe(false);
  const overview = sampleCollabOverview();
  expect(overview.participating).toBe(true);
  const all = sampleCollabOffers(NO_COLLAB_FILTERS, 0);
  expect(all.total).toBe(4);
  expect(sampleCollabOffers(filters({ transaction: "rent" }), 0).offers.map((o) => o.typeLabel)).toEqual(["Garsonieră"]);
  expect(sampleCollabOffers(filters({ agency: overview.agencies[1]! }), 0).total).toBe(2);
  expect(sampleCollabOffers(filters({ sort: "price-desc" }), 0).offers[0]?.price).toBe(245000);
  expect(sampleCollabOffers(NO_COLLAB_FILTERS, 24).offers).toEqual([]);

  const first = all.offers[0]!;
  expect(sampleCollabOffer(first.id).imported).toBeNull();
  const done = sampleCollabImport(first.id);
  const again = sampleCollabImport(first.id);
  expect([done.created, again.created]).toEqual([true, false]);
  expect(again.propertyId).toBe(done.propertyId);
  expect(sampleCollabOffer(first.id).imported?.propertyId).toBe(done.propertyId);
  // Importat de un coleg: se vede cine, dar anunțul nu se poate deschide.
  expect(sampleCollabOffer(all.offers[3]!.id).imported).toMatchObject({ importedByMe: false, canOpen: false });

  const before = sampleCollabProposals();
  expect([before.outgoing.length, before.incoming.length, before.incomingPending]).toEqual([1, 1, 1]);
  const client = sampleCollabClients("cris")[0]!;
  expect(client).toMatchObject({ kind: "lead", label: "Cristina Mostră" });
  const created = sampleCollabPropose(first.id, client, "  Poate vizita sâmbătă. ");
  expect(sampleCollabThread(created)).toMatchObject({ direction: "outgoing", status: "pending", clientLabel: "Cristina Mostră", message: "Poate vizita sâmbătă." });
  expect(sampleCollabProposals().outgoing).toHaveLength(2);
  expect(sampleCollabMessage(created, "Bună ziua").messages.at(-1)).toMatchObject({ body: "Bună ziua", mine: true });
  const incoming = before.incoming[0]!;
  expect(sampleCollabStatus(incoming.id, "accepted")).toMatchObject({ status: "accepted", statusLabel: "Acceptată", statusTone: "success" });
  expect(sampleCollabStatus(incoming.id, "declined")).toMatchObject({ status: "declined", statusLabel: "Refuzată", statusTone: "danger" });
  expect(sampleCollabProposals().incomingPending).toBe(0);
});

// ---------- IP3: Raportează and Blochează agenția ----------

test("IP5: an agent sees who can block, as a locked row that never opens the block screen", async () => {
  const { collabMenu, collabMenuAllows, COLLAB_BLOCK_ADMIN_ONLY } = await import("./collaboration");
  const moderation = { blocked: false, blockedByMyAgency: false, canBlock: false, canUnblock: false, agencyName: "Agenția Model (demo)", notice: null, blockNote: "Blochează agenția: doar administratorul", reasons: [{ value: "spam", label: "Mesaje nedorite sau spam" }], detailsMax: 1000 };
  expect(collabMenu({ moderation })).toEqual([
    { mode: "report", label: "Raportează", destructive: false },
    { mode: "block", label: "Blochează agenția: doar administratorul", destructive: false, locked: COLLAB_BLOCK_ADMIN_ONLY },
  ]);
  expect(collabMenuAllows({ moderation }, "report")).toBe(true);
  expect(collabMenuAllows({ moderation }, "block")).toBe(false);
  // The administrator gets the real action and no note.
  const admin = { ...moderation, canBlock: true, blockNote: null };
  expect(collabMenu({ moderation: admin }).map((i) => [i.label, i.locked])).toEqual([["Raportează", undefined], ["Blochează agenția", undefined]]);
  expect(collabMenuAllows({ moderation: admin }, "block")).toBe(true);
  // While a block stands, an agent has only reporting: nothing to explain about blocking again.
  expect(collabMenu({ moderation: { ...moderation, blocked: true } }).map((i) => i.label)).toEqual(["Raportează"]);
  // An older server sends no note: the menu is the one from before.
  const { blockNote: _none, ...older } = moderation;
  expect(collabMenu({ moderation: older }).map((i) => i.label)).toEqual(["Raportează"]);
});

test("IP3: the menu shows Raportează to everyone and blocking only where the server allows it", async () => {
  const { collabMenu, collabCanWrite } = await import("./collaboration");
  const moderation = { blocked: false, blockedByMyAgency: false, canBlock: false, canUnblock: false, agencyName: "Agenția Model", notice: null, reasons: [{ value: "spam", label: "Mesaje nedorite sau spam" }], detailsMax: 1000 };
  // An older server sends no `moderation`: no menu, and writing stays as it was.
  expect(collabMenu({})).toEqual([]);
  expect(collabMenu(null)).toEqual([]);
  expect(collabCanWrite({})).toBe(true);
  expect(collabMenu({ moderation }).map((i) => i.label)).toEqual(["Raportează"]);
  expect(collabMenu({ moderation: { ...moderation, canBlock: true } })).toEqual([
    { mode: "report", label: "Raportează", destructive: false },
    { mode: "block", label: "Blochează agenția", destructive: true },
  ]);
  expect(collabMenu({ moderation: { ...moderation, blocked: true, blockedByMyAgency: true, canUnblock: true } }).map((i) => i.label)).toEqual(["Raportează", "Deblochează agenția"]);
  // Blocked by the other agency: only reporting is left, and no new message can be written.
  expect(collabMenu({ moderation: { ...moderation, blocked: true } }).map((i) => i.label)).toEqual(["Raportează"]);
  expect(collabCanWrite({ moderation: { ...moderation, blocked: true } })).toBe(false);
  expect(collabCanWrite({ moderation })).toBe(true);
});

test("IP3: a report needs a reason the server offered; the details are optional and cut to the limit", async () => {
  const { collabReportInput, collabModerationCopy, COLLAB_BLOCK_POINTS } = await import("./collaboration");
  const moderation = { blocked: false, blockedByMyAgency: false, canBlock: true, canUnblock: false, agencyName: "Agenția Model", notice: null, reasons: [{ value: "spam", label: "Mesaje nedorite sau spam" }, { value: "other", label: "Alt motiv" }], detailsMax: 10 };
  expect(collabReportInput(moderation, null, "ceva")).toBeNull();
  expect(collabReportInput(moderation, "inventat", "")).toBeNull();
  expect(collabReportInput(moderation, "spam", "   ")).toEqual({ reason: "spam" });
  expect(collabReportInput(moderation, "other", "  0123456789abc  ")).toEqual({ reason: "other", details: "0123456789" });
  expect(collabModerationCopy("block", "Agenția Model")).toMatchObject({ title: "Blochezi Agenția Model?", action: "Blochează agenția", points: COLLAB_BLOCK_POINTS });
  expect(COLLAB_BLOCK_POINTS.join(" ")).toContain("Istoricul rămâne vizibil.");
  expect(collabModerationCopy("unblock", "Agenția Model").action).toBe("Deblochează agenția");
  expect(collabModerationCopy("report", "Agenția Model").points).toEqual([]);
});

test("IP3: sample data blocks and unblocks, keeps the history and reports without a network", async () => {
  const { sampleCollabBlock, sampleCollabReport, sampleCollabProposals, sampleCollabThread } = await import("./sample-data");
  const proposal = sampleCollabProposals().outgoing[0]!;
  const before = sampleCollabThread(proposal.id);
  expect(before.moderation).toMatchObject({ blocked: false, canBlock: true });
  const blocked = sampleCollabBlock(proposal.id, true);
  expect(blocked.moderation).toMatchObject({ blocked: true, blockedByMyAgency: true, canBlock: false, canUnblock: true });
  expect(blocked.messages).toEqual(before.messages);
  expect(sampleCollabBlock(proposal.id, false).moderation).toMatchObject({ blocked: false, notice: null });
  expect(sampleCollabReport().message).toContain("echipa Habitoo");
});
