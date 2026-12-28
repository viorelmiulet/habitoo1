import { expect, test } from "bun:test";

import { MORE_GROUPS, moreBadge } from "./more";
import {
  activeOwnerFilters,
  approachLabel,
  clearOwnerFilters,
  commentTime,
  commentToSend,
  importDone,
  importLabel,
  mergeOwnerPage,
  NO_OWNER_FILTERS,
  OWNER_CATEGORIES,
  OWNER_DAYS,
  OWNER_SORTS,
  OWNER_TRANSACTIONS,
  ownerAge,
  ownerContact,
  ownerDetailRows,
  ownerFacts,
  ownerFilterInput,
  ownerFilterProblem,
  type OwnerFilters,
  type OwnerListing,
  type OwnerListingDetail,
  ownerNewToday,
  ownerPrice,
  ownerProblem,
  ownerProblemKind,
  ownerTotal,
  placesSummary,
  sameOwnerFilters,
  togglePlace,
  toggleRoom,
  typedNumber,
} from "./owner-listings";

const NOW = new Date(2026, 11, 28, 10, 0);
const filters = (over: Partial<OwnerFilters> = {}): OwnerFilters => ({ ...NO_OWNER_FILTERS, ...over });
const listing = (over: Partial<OwnerListing> = {}): OwnerListing => ({
  id: "a", title: "Apartament fictiv", price: 95000, currency: "EUR", priceSuffix: "", transactionLabel: "Vânzare", propertyType: "Apartament", rooms: 2, surface: 50, floor: "3",
  place: "Titan, Sector 3, București", source: "olx", sourceLabel: "OLX", firstSeenAt: new Date(2026, 11, 28, 8, 0).toISOString(), isNewToday: true, photoUrl: null, photoCount: 0, hasPhone: false, ...over,
});
const detail = (over: Partial<OwnerListingDetail> = {}): OwnerListingDetail => ({
  ...listing(), description: null, images: [], pricePerM2: 1900, yearBuilt: 1985, phone: null, originalUrl: "https://example.com/anunt", importedPropertyId: null, approachEnabled: true, approachCost: 1, ...over,
});

test("„Mai mult”: grupurile site-ului, cu Anunțuri particulari la „Piață și marketing”", () => {
  expect(MORE_GROUPS.map((g) => g.title)).toEqual([null, "Proprietăți", "Organizare", "Piață și marketing", "Cont"]);
  expect(MORE_GROUPS.flatMap((g) => g.rows.map((r) => r.label))).toEqual(["WhatsApp", "Habi – asistentul AI", "Notificări", "Ansambluri", "Clipurile mele", "Calendar și activități", "Contracte", "Colaborare", "Anunțuri particulari", "ACP", "Studio AI", "Floor Planner", "Comisioane", "Rapoarte", "Obiective", "Setări agenție", "Agenți", "Tichetele mele", "Cont", "Setări notificări"]);
  expect(MORE_GROUPS[3]?.rows.map((r) => r.pathname)).toEqual(["/collaboration", "/owner-listings", "/acp", "/studio", "/floor-planner"]);
  const keys = MORE_GROUPS.flatMap((g) => g.rows.map((r) => r.key));
  expect(new Set(keys).size).toBe(keys.length);
  for (const row of MORE_GROUPS.flatMap((g) => g.rows)) expect(row.detail.length).toBeGreaterThan(0);
  expect([moreBadge(0), moreBadge(null), moreBadge(3), moreBadge(250)]).toEqual([null, null, "3", "99+"]);
});

test("alegerile filtrelor poartă numele de pe site", () => {
  expect(OWNER_TRANSACTIONS.map((t) => t.label)).toEqual(["Vânzare", "Închiriere", "Regim hotelier"]);
  expect(OWNER_TRANSACTIONS.map((t) => t.value)).toEqual(["sale", "rent", "rent_day"]);
  expect(OWNER_CATEGORIES.map((c) => c.label)).toEqual(["Apartamente", "Case/Vile", "Comerciale", "Terenuri"]);
  expect(OWNER_DAYS.map((d) => [d.value, d.label])).toEqual([[0, "De azi"], [2, "Ultimele 2 zile"], [3, "Ultimele 3 zile"], [7, "Ultimele 7 zile"]]);
  expect(OWNER_SORTS.map((s) => s.label)).toEqual(["Cele mai noi", "Preț crescător", "Preț descrescător", "Suprafață descrescătoare"]);
});

test("filtre active: fiecare grup se numără o dată; căutarea și sortarea nu sunt filtre", () => {
  expect(activeOwnerFilters(NO_OWNER_FILTERS)).toBe(0);
  expect(activeOwnerFilters(filters({ q: "centrală", sort: "price_asc" }))).toBe(0);
  expect(activeOwnerFilters(filters({ priceMin: "50000", priceMax: "90000" }))).toBe(1);
  expect(activeOwnerFilters(filters({ rooms: [2, 3], places: [{ token: "a", label: "Titan" }, { token: "b", label: "Militari" }] }))).toBe(2);
  expect(activeOwnerFilters(filters({ days: 0 }))).toBe(1);
  expect(activeOwnerFilters(filters({ yearUnknown: false }))).toBe(0);
  expect(activeOwnerFilters(filters({ transaction: "rent_day", category: "case", places: [{ token: "a", label: "Cluj" }], rooms: [1], priceMax: "500", surfaceMin: "30", floorMin: "0", yearMin: "1990", source: "olx", days: 7 }))).toBe(10);
  expect(activeOwnerFilters(filters({ priceMin: "abc" }))).toBe(0);
});

test("„Șterge filtrele” lasă căutarea și sortarea", () => {
  const cleared = clearOwnerFilters(filters({ q: "parcare", sort: "price_desc", transaction: "sale", rooms: [2], priceMin: "1", yearUnknown: false, source: "olx" }));
  expect(cleared).toEqual({ ...NO_OWNER_FILTERS, q: "parcare", sort: "price_desc" });
  expect(activeOwnerFilters(cleared)).toBe(0);
});

test("serverul primește doar ce e ales", () => {
  expect(ownerFilterInput(NO_OWNER_FILTERS, 0)).toEqual({});
  expect(ownerFilterInput(filters({ q: "  centrală  ", transaction: "rent", category: "apartamente", places: [{ token: "T", label: "Titan" }], rooms: [3, 2], priceMin: "50.000", priceMax: "90 000",
    surfaceMin: "40", floorMin: "-1", floorMax: "4", yearMin: "1980", yearUnknown: false, source: "anuntul", days: 0, sort: "surface_desc" }), 2)).toEqual({
    q: "centrală", transaction: "rent", category: "apartamente", places: ["T"], rooms: [2, 3], priceMin: 50000, priceMax: 90000, surfaceMin: 40, floorMin: -1, floorMax: 4, yearMin: 1980,
    yearUnknown: false, source: "anuntul", days: 0, sort: "surface_desc", page: 2 });
  // „Include anunțurile fără an” contează doar cu un interval de ani.
  expect(ownerFilterInput(filters({ yearUnknown: false }), 0)).toEqual({});
  expect(sameOwnerFilters(filters({ priceMin: "50000" }), filters({ priceMin: "50.000" }))).toBe(true);
  expect(sameOwnerFilters(filters({ priceMin: "50000" }), filters({ priceMin: "60000" }))).toBe(false);
});

test("numere tastate și intervale greșite", () => {
  expect([typedNumber("95.000 €"), typedNumber("-1"), typedNumber(""), typedNumber("abc"), typedNumber("1-2")]).toEqual([95000, -1, null, null, null]);
  expect(ownerFilterProblem(NO_OWNER_FILTERS)).toBeNull();
  expect(ownerFilterProblem(filters({ priceMin: "90000", priceMax: "50000" }))).toBe("Prețul: „de la” e mai mare decât „până la”.");
  expect(ownerFilterProblem(filters({ yearMin: "1700" }))).toBe("Anul construcției trebuie să fie între 1800 și 2100.");
  expect(ownerFilterProblem(filters({ floorMax: "parter" }))).toBe("Etajul trebuie scris cu cifre.");
  expect(ownerFilterProblem(filters({ floorMin: "-1", floorMax: "0" }))).toBeNull();
});

test("camere și locuri: a doua atingere scoate alegerea", () => {
  expect(toggleRoom([2], 1)).toEqual([1, 2]);
  expect(toggleRoom([1, 2], 2)).toEqual([1]);
  const titan = { token: "t", path: "Titan — Sector 3 — București" };
  expect(togglePlace([], titan)).toEqual([{ token: "t", label: "Titan — Sector 3 — București" }]);
  expect(togglePlace([{ token: "t", label: "x" }], titan)).toEqual([]);
  expect([placesSummary([]), placesSummary([{ token: "t", label: "Titan — Sector 3 — București" }]), placesSummary([{ token: "a", label: "A" }, { token: "b", label: "B" }])]).toEqual([
    "Toată țara", "Titan — Sector 3 — București", "2 locuri alese"]);
});

test("texte pe card: preț, date, vechime, total, noi azi", () => {
  expect(ownerPrice(listing())).toBe("95.000 €");
  expect(ownerPrice(listing({ price: 450, priceSuffix: " / lună" }))).toBe("450 € / lună");
  expect(ownerPrice(listing({ price: 1200000, currency: "RON" }))).toBe("1.200.000 lei");
  expect(ownerPrice(listing({ price: null }))).toBe("Preț nedisponibil");
  expect(ownerFacts(listing())).toBe("Apartament · 2 camere · 50 m² · etaj 3");
  expect(ownerFacts(listing({ rooms: 1, surface: 32.5, floor: null }))).toBe("Apartament · o cameră · 32,5 m²");
  expect(ownerFacts(listing({ propertyType: null, rooms: null, surface: null, floor: null }))).toBe("");
  expect(ownerAge(new Date(2026, 11, 28, 1, 0).toISOString(), NOW)).toBe("azi");
  expect(ownerAge(new Date(2026, 11, 27, 23, 0).toISOString(), NOW)).toBe("ieri");
  expect(ownerAge(new Date(2026, 11, 25, 12, 0).toISOString(), NOW)).toBe("acum 3 zile");
  expect(ownerAge(new Date(2026, 11, 5, 12, 0).toISOString(), NOW)).toBe("acum 23 de zile");
  expect(ownerAge(new Date(2026, 9, 5, 12, 0).toISOString(), NOW)).toBe("5 oct.");
  expect(ownerAge(new Date(2025, 9, 5, 12, 0).toISOString(), NOW)).toBe("5 oct. 2025");
  expect([ownerAge(null, NOW), ownerAge("nu e dată", NOW)]).toEqual([null, null]);
  expect([ownerTotal(0), ownerTotal(1), ownerTotal(15), ownerTotal(20), ownerTotal(1234), ownerTotal(2100)]).toEqual(["Niciun anunț", "Un anunț", "15 anunțuri", "20 de anunțuri", "1.234 de anunțuri", "2.100 de anunțuri"]);
  expect([ownerNewToday(0), ownerNewToday(1), ownerNewToday(12)]).toEqual([null, "unul nou azi", "12 noi azi"]);
});

test("paginile se adaugă fără dubluri", () => {
  const merged = mergeOwnerPage([listing({ id: "a" }), listing({ id: "b" })], [listing({ id: "b" }), listing({ id: "c" })]);
  expect(merged.map((l) => l.id)).toEqual(["a", "b", "c"]);
});

test("telefon lipsă: se spune clar și se trimite la anunțul original", () => {
  expect(ownerContact(detail({ phone: " 0700 000 001 " }))).toEqual({ kind: "phone", phone: "0700 000 001" });
  expect(ownerContact(detail({ phone: null }))).toEqual({ kind: "missing", canOpenOriginal: true, message: "Anunțul nu are telefon în Habitoo. Îl găsești în anunțul original de pe OLX." });
  expect(ownerContact(detail({ phone: "  ", originalUrl: null }))).toEqual({ kind: "missing", canOpenOriginal: false, message: "Anunțul nu are telefon în Habitoo și nici link către anunțul original." });
});

test("fișa: rândurile site-ului, fără cele goale", () => {
  const rows = ownerDetailRows(detail(), NOW);
  expect(rows.map((r) => r.label)).toEqual(["Tip proprietate", "Camere", "Suprafață", "Etaj", "An construcție", "Preț pe m²", "Tip anunț", "Zonă", "Sursă", "Adăugat"]);
  expect(rows.find((r) => r.label === "Preț pe m²")?.value).toBe("1.900 €");
  expect(rows.find((r) => r.label === "Adăugat")?.value).toBe("28 dec. (azi)");
  const bare = ownerDetailRows(detail({ propertyType: null, rooms: null, surface: null, floor: null, yearBuilt: null, pricePerM2: null, transactionLabel: null, place: "", firstSeenAt: null }), NOW);
  expect(bare).toEqual([{ label: "Sursă", value: "OLX" }]);
});

test("comentarii: ce se trimite și ora lor", () => {
  expect(commentToSend("  Răspunde după 18.  ")).toBe("Răspunde după 18.");
  expect([commentToSend("   "), commentToSend("a".repeat(1001))]).toEqual([null, null]);
  expect(commentToSend("a".repeat(1000))).toHaveLength(1000);
  expect(commentTime(new Date(2026, 11, 28, 9, 5).toISOString(), NOW)).toBe("azi, 09:05");
  expect(commentTime(new Date(2026, 11, 27, 21, 10).toISOString(), NOW)).toBe("ieri, 21:10");
  expect(commentTime(new Date(2026, 10, 3, 8, 0).toISOString(), NOW)).toBe("3 nov., 08:00");
});

test("import și mesaj de abordare: textele butoanelor", () => {
  expect(importLabel(detail(), false)).toBe("Importă în portofoliu");
  expect(importLabel(detail({ importedPropertyId: "p" }), false)).toBe("Importat · deschide ciorna");
  expect(importLabel(detail(), true)).toBe("Se importă…");
  expect(importDone({ created: true, skippedPhotos: 0 })).toBe("Importat ca ciornă.");
  expect(importDone({ created: true, skippedPhotos: 1 })).toBe("Importat ca ciornă. O fotografie nu a putut fi copiată.");
  expect(importDone({ created: true, skippedPhotos: 22 })).toBe("Importat ca ciornă. 22 de fotografii nu au putut fi copiate.");
  expect(importDone({ created: false, skippedPhotos: 0 })).toBe("Anunțul era deja importat. Am deschis ciorna.");
  expect(approachLabel(1, false, false)).toBe("Mesaj de abordare · 1 credit");
  expect(approachLabel(2, false, true)).toBe("Regenerează mesajul · 2 credite");
  expect(approachLabel(1, true, false)).toBe("Se pregătește…");
});

test("stări: fără internet, fără acces, sesiune, anunț dispărut, eroare", () => {
  expect([ownerProblemKind(null), ownerProblemKind(403), ownerProblemKind(401), ownerProblemKind(404), ownerProblemKind(500), ownerProblemKind(null, true)]).toEqual(["offline", "access", "session", "gone", "server", "preview"]);
  expect(ownerProblem("offline", "list")).toEqual({ kind: "offline", title: "Fără internet", message: "Verifică conexiunea și încearcă din nou.", retry: true });
  expect(ownerProblem("access", "list", "Contul agenției este suspendat.")).toEqual({ kind: "access", title: "Nu ai acces", message: "Contul agenției este suspendat.", retry: false });
  expect(ownerProblem("access", "list").message).toBe("Contul agenției nu are acces la Anunțuri particulari.");
  expect(ownerProblem("gone", "listing")).toMatchObject({ title: "Anunțul nu mai există", retry: false });
  expect(ownerProblem("server", "list")).toMatchObject({ title: "Anunțurile nu au putut fi încărcate", retry: true });
  expect(ownerProblem("server", "listing")).toMatchObject({ title: "Anunțul nu a putut fi încărcat", retry: true });
});

test("MB2 — căutarea după ID-ul anunțului este un filtru, ajunge la server și se șterge cu filtrele", () => {
  const withId = { ...NO_OWNER_FILTERS, externalId: "  12345  " };
  expect(activeOwnerFilters(withId)).toBe(1);
  expect(ownerFilterInput(withId, 0)).toEqual({ externalId: "12345" });
  expect(clearOwnerFilters(withId).externalId).toBe("");
  expect(ownerFilterInput({ ...NO_OWNER_FILTERS, externalId: "   " }, 0)).toEqual({});
});
