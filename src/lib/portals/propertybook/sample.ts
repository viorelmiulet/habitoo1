/**
 * Exemplul public al feedului XML PropertyBook v1.4 (date exclusiv fictive),
 * produs de același generator ca feedul real. Fișierul din
 * `public/dezvoltatori/propertybook-exemplu.xml` și exemplul din OpenAPI se
 * scriu cu `bun scripts/generate-propertybook-docs.ts`.
 */
import { propertybookDocument, propertybookListings, type PropertyBookAgency, type PropertyBookBroker, type PropertyBookProperty } from "./xml";

export const PROPERTYBOOK_SAMPLE_PATH = "/dezvoltatori/propertybook-exemplu.xml";
const AGENCY_ID = "aaaaaaaa-0000-4000-8000-000000000001";
const BROKER_1 = "bbbbbbbb-0000-4000-8000-000000000001";
const BROKER_2 = "bbbbbbbb-0000-4000-8000-000000000002";
const MEDIA = "https://crm.habitoo.ro/api/public/sites/v1/media";

const agency: PropertyBookAgency = {
  id: AGENCY_ID, name: "Agenția Fictivă Imobiliare", address: "Str. Exemplului nr. 1, Cluj-Napoca",
  email: "office@example.org", phone: "0700000001", logo: `${MEDIA}/agency/${AGENCY_ID}`,
};
const brokers: PropertyBookBroker[] = [
  { id: BROKER_1, name: "Ana Exemplu", phone: "0700000011", email: "ana.exemplu@example.org", agency: AGENCY_ID, photo: `${MEDIA}/agent/${BROKER_1}` },
  { id: BROKER_2, name: "Mihai Model", phone: "0700000012", email: "mihai.model@example.org", agency: AGENCY_ID, photo: null },
];

const base: PropertyBookProperty = {
  id: "", reference: null, created_at: "2026-11-15T09:00:00Z", property_type: "apartment",
  transaction_kind: "sale", for_sale: true, for_rent: false, price: null, sale_price: null, rent_price: null,
  currency: null, sale_currency: null, rent_currency: null, county: "Cluj", city: "Cluj-Napoca", district: null,
  title: null, description: null, surface: null, usable_surface: null, built_surface: null, land_surface: null,
  rooms: null, bathrooms: null, kitchens: null, balconies: null, layout: null, floor: null, building_floors: null,
  build_year: null, building_structure: null, furnishing: null, heating: null, heating_systems: null,
  parking: null, parking_spaces: null, garages: null, utilities: null, features: null, cooling_systems: null,
  building_amenities: null, misc_features: null, windows: null, floor_finishes: null, commission: null, is_exclusive: null,
};
const image = (n: number) => `${MEDIA}/cccccccc-0000-4000-8000-00000000000${n}`;

/** Trei anunțuri fictive: apartament de vânzare, apartament vânzare + închiriere, teren. */
export function propertybookSampleXml(): string {
  const listings = [
    propertybookListings({
      property: { ...base, id: "dddddddd-0000-4000-8000-000000000001", reference: "HB-900001", district: "Mărăști",
        sale_price: 125000, sale_currency: "EUR", title: "Apartament 2 camere decomandat, Mărăști",
        description: "Apartament luminos, la etajul 3 din 10, aproape de parc.\nDetalii la 0700 000 011 sau ana.exemplu@example.org.",
        usable_surface: 54.5, rooms: 2, bathrooms: 1, kitchens: 1, balconies: 1, layout: "Decomandat", floor: 3, building_floors: 10,
        build_year: 2019, building_structure: "Beton", furnishing: "Complet", heating_systems: ["Centrală proprie"], parking: "Loc de parcare",
        utilities: ["Curent electric", "Apă", "Gaz", "Fibră optică"], cooling_systems: ["Aer condiționat"], building_amenities: ["Interfon", "Supraveghere video"],
        windows: ["Termopan"], floor_finishes: ["Parchet", "Gresie"], commission: "2%", is_exclusive: true },
      location: { street: "Exemplului", street_number: "7", coords: { lat: 46.7784, lng: 23.6172 } },
      images: [image(1), image(2), image(3)], url: "https://www.habitoo.ro/oferta/apartament-2-camere-marasti-exemplu",
      agencyId: AGENCY_ID, brokerId: BROKER_1,
    }),
    propertybookListings({
      property: { ...base, id: "dddddddd-0000-4000-8000-000000000002", reference: "HB-900002", created_at: "2026-11-20T12:30:00Z", district: "Zorilor",
        for_rent: true, sale_price: 189000, sale_currency: "EUR", rent_price: 4500, rent_currency: "RON",
        title: "Apartament 3 camere, Zorilor", description: "Apartament disponibil atât la vânzare, cât și la închiriere.",
        usable_surface: 72, rooms: 3, bathrooms: 2, kitchens: 1, layout: "Semidecomandat", floor: 1, building_floors: 4,
        build_year: 2008, furnishing: "Parțial", heating_systems: ["Termoficare"], utilities: ["Curent electric", "Apă", "CATV", "Acces internet"] },
      location: { street: null, street_number: null, coords: { lat: 46.7561, lng: 23.5807 } },
      images: [image(4), image(5)], url: "https://www.habitoo.ro/oferta/apartament-3-camere-zorilor-exemplu",
      agencyId: AGENCY_ID, brokerId: BROKER_2,
    }),
    propertybookListings({
      property: { ...base, id: "dddddddd-0000-4000-8000-000000000003", reference: "HB-900003", created_at: "2026-12-01T08:15:00Z",
        property_type: "land", city: "Florești", sale_price: 68000, sale_currency: "EUR", title: "Teren intravilan 800 mp, Florești",
        description: "Teren construibil, front stradal de 20 m.", land_surface: 800, utilities: ["Curent electric", "Apă"] },
      location: { street: null, street_number: null, coords: { lat: 46.7475, lng: 23.4901 } },
      images: [image(6)], url: "https://www.habitoo.ro/oferta/teren-intravilan-floresti-exemplu",
      agencyId: AGENCY_ID, brokerId: BROKER_1,
    }),
  ];
  return propertybookDocument({ generatedAt: "2026-12-09T10:00:00Z", agency, brokers, listings: listings.flatMap(l => l.xml) });
}
