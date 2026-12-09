/**
 * Scrie exemplul public PropertyBook și secțiunea lui din specificația OpenAPI a feedului.
 * Rulare: bun scripts/generate-propertybook-docs.ts (idempotent).
 */
import { readFileSync, writeFileSync } from "node:fs";
import { propertybookSampleXml, PROPERTYBOOK_SAMPLE_PATH } from "../src/lib/portals/propertybook/sample";
import { PROPERTYBOOK_VERSION } from "../src/lib/portals/propertybook/xml";

type S = Record<string, any>;
const SOURCE = "src/lib/documentation-assets/feed.openapi.json";
const PATH = "/api/public/portal/v1/{portal}/propertybook.xml";
const KYERO = "/api/public/portal/v1/bazaruldecase/feed.xml";
const TAG = "XML PropertyBook";
const sample = propertybookSampleXml();
writeFileSync(`public${PROPERTYBOOK_SAMPLE_PATH}`, sample);

// Cheile numerice (codurile de răspuns) sunt mascate, ca JSON.stringify să le păstreze ordinea din fișier.
const spec: S = JSON.parse(readFileSync(SOURCE, "utf8").replace(/^(\s*)"(\d+)":/gm, '$1"~$2":'));
const kyero = spec.paths[KYERO].get;
const str = (description: string, extra: S = {}): S => ({ type: "string", description, ...extra });
const flag = (description: string): S => ({ type: "string", enum: ["1", "0"], description: `${description} 1 = da; 0 = grupul de bife este completat, dar fără această valoare; lipsește când grupul nu este completat.` });

spec.components.schemas.PropertyBookListing = {
  type: "object",
  description: "Un anunț din feedul PropertyBook. Numele elementelor sunt cele din specificația PropertyBook v1.4, inclusiv ortografia lor (appartment, air_conditionning, heatting_system, wather). Un câmp fără valoare lipsește din document; nu apar elemente goale și nimic nu este dedus.",
  required: ["id", "property_type", "property_subtype", "listing_type", "agency", "price"],
  properties: {
    id: str("ID-ul constant al anunțului (UUID). Un anunț simultan de vânzare și de închiriere apare de două ori, cu sufixele -V (vânzare) și -I (închiriere). Același ID, cu sau fără sufix, se trimite ca listing_id la trimiterea unui lead."),
    date_added: str("Data adăugării anunțului, YYYY-MM-DD, ora României.", { format: "date" }),
    property_type: str("Categoria proprietății.", { enum: ["residential", "commercial", "land"] }),
    property_subtype: str("Subcategoria: appartment (apartament, garsonieră, penthouse, duplex) sau house (casă, vilă) la residential; commerce (spațiu comercial), office (birou) sau storage (hală, garaj) la commercial; residential la land.", { enum: ["appartment", "house", "commerce", "office", "storage", "residential"] }),
    listing_type: str("Tranzacția.", { enum: ["sale", "rent"] }),
    agency: str("ID-ul agenției; corespunde unui agencies/agency/id."),
    broker: str("ID-ul agentului responsabil; corespunde unui brokers/broker/id."),
    geo_location: { type: "object", description: "Coordonatele publice ale anunțului; aproximate când agenția nu publică locația exactă.", properties: { lat: str("Latitudine."), lon: str("Longitudine.") } },
    address: { type: "object", description: "Adresa pe subcâmpuri.", properties: {
      county: str("Județul."), city: str("Localitatea."), neighbourhood: str("Zona sau cartierul."),
      street: str("Strada; prezentă numai când agenția publică locația exactă."), street_number: str("Numărul; prezent numai când agenția publică locația exactă.") } },
    price: { type: "object", description: "Prețul tranzacției.", required: ["price", "currency", "price_type"], properties: {
      price: str("Prețul total, în moneda anunțului."), currency: str("Moneda.", { enum: ["EUR", "RON"] }),
      price_type: str("Întotdeauna full: prețul este total, nu pe metru pătrat.", { enum: ["full", "m2"] }),
      price_eur: str("Prețul în euro; prezent numai când moneda anunțului este EUR."),
      rent_period: str("Prezent numai la închiriere.", { const: "month" }) } },
    commission: str("Comisionul, așa cum l-a completat agenția (text liber, de exemplu „2%”); lipsește dacă nu este completat."),
    exclusivity: str("Prezent numai când anunțul este marcat ca exclusivitate.", { const: "1" }),
    area: str("Suprafața utilă în mp; la terenuri, suprafața terenului."),
    land_area: str("Suprafața terenului în mp, pentru case și alte proprietăți cu teren; la terenuri suprafața este în area."),
    title: str("Titlul anunțului (CDATA); titlul propriu portalului, dacă agenția l-a activat."),
    description: str("Descrierea ca text simplu (CDATA), fără HTML. Numerele de telefon și adresele de email sunt eliminate."),
    images: { type: "object", description: "Toate fotografiile publicabile, coperta prima, cu watermarkul agenției dacă este activ.", properties: { image: { type: "array", items: str("URL HTTPS al fotografiei.", { format: "uri" }) } } },
    url: str("Pagina publică a ofertei pe habitoo.ro.", { format: "uri" }),
    rooms: str("Numărul de camere."), bathrooms: str("Numărul de băi."), kitchens: str("Numărul de bucătării."), balconies: str("Numărul de balcoane."),
    appartment_type: str("Compartimentarea apartamentului, ca text: Decomandat, Semidecomandat, Nedecomandat, Circular, Vagon, Open space."),
    floor: str("Etajul; 0 = parter."), building_floors: str("Numărul de etaje ale clădirii."),
    air_conditionning: flag("Aer condiționat."), internet: flag("Acces internet sau fibră optică."), television: flag("Televiziune prin cablu."),
    security: flag("Supraveghere, pază sau alarmă."), phone: flag("Linie telefonică."), wather: flag("Apă."), gas: flag("Gaz."), electricity: flag("Curent electric."),
    termopan: flag("Ferestre termopan."), wood_floors: flag("Parchet sau dușumea."),
    heatting_system: str("individual = centrală proprie, sobă, convectoare sau pompă de căldură; shared = termoficare sau centrală de imobil. Lipsește pentru alte valori.", { enum: ["individual", "shared"] }),
    furnished: str("full = mobilat complet; partial = parțial; no = nemobilat.", { enum: ["full", "partial", "no"] }),
    parking: str("Loc de parcare.", { enum: ["1", "0"] }), garage: str("Garaj.", { enum: ["1", "0"] }),
    build_year: str("Anul construcției."), build_materials: str("Structura clădirii, ca text: Beton, Cărămidă, BCA, Lemn, Metal, Prefabricate, Mixtă."),
  },
};
const person = (extra: S): S => ({ type: "object", properties: { id: str("Identificator constant (UUID)."), name: str("Numele."), ...extra } });
spec.components.schemas.PropertyBookDocument = {
  type: "object",
  description: `Document PropertyBook v${PROPERTYBOOK_VERSION} complet, fără paginare, pentru o singură agenție. Un element listings gol este inventar gol.`,
  properties: { feed: { type: "object", required: ["metadata", "agencies", "brokers", "listings"], properties: {
    metadata: { type: "object", properties: { date: str("Momentul generării, YYYY-MM-DD HH:MM:SS, ora României."), version: str("Versiunea formatului.", { const: PROPERTYBOOK_VERSION }) } },
    client: { type: "object", description: "Datele agenției care furnizează feedul.", properties: { phone: str("Telefonul agenției."), logo: str("URL-ul logo-ului agenției.", { format: "uri" }) } },
    agencies: { type: "object", properties: { agency: { type: "array", items: person({ address: str("Adresa agenției."), email: str("Emailul agenției."), phone: str("Telefonul agenției."), logo: str("URL-ul logo-ului.", { format: "uri" }) }) } } },
    brokers: { type: "object", properties: { broker: { type: "array", description: "Agenții responsabili ai anunțurilor din feed.", items: person({ phone: str("Telefonul agentului pentru acest portal, dacă agenția l-a setat; altfel cel din cont."), email: str("Emailul agentului pentru acest portal, dacă agenția l-a setat; altfel cel din cont."), agency: str("ID-ul agenției."), photo: str("URL-ul fotografiei agentului.", { format: "uri" }) }) } } },
    listings: { type: "object", properties: { listing: { type: "array", items: { $ref: "#/components/schemas/PropertyBookListing" } } } },
  } } },
  required: ["feed"],
};

const responses: S = JSON.parse(JSON.stringify(kyero.responses));
responses["~200"].content["application/xml"] = { schema: { $ref: "#/components/schemas/PropertyBookDocument" }, example: sample.trim() };
const operation: S = {
  summary: `Inventar XML PropertyBook v${PROPERTYBOOK_VERSION}`,
  description: `Disponibil numai pentru portalurile cărora Habitoo le-a activat acest format; altfel 401. Necesită feed:read și tokenul agenției primit în indexul aceluiași portal (câmpul propertybook_xml_url conține URL-ul complet). Un token de site primește 403; tokenurile altor portaluri primesc 401. Document complet, fără paginare, pentru o singură agenție: aceleași anunțuri eligibile și selectate ca în feedul JSON, cu agenția, agenții responsabili și toate fotografiile. Fiecare listing trimite la agenție și la agent prin ID. Vânzarea și închirierea simultane produc două elemente, cu ID-urile {id}-V și {id}-I. Câmpurile fără valoare lipsesc. Numerele de telefon și adresele de email sunt eliminate din descriere. În grace: inventar gol cu 200. Dacă vreo parte a inventarului nu poate fi furnizată sau un anunț nu poate fi reprezentat (tip necunoscut, preț lipsă, monedă diferită de EUR/RON), răspunsul este 503 cu Retry-After: 300, fără XML parțial. Nu retrageți anunțuri după un răspuns care nu e 200 complet. Exemplu complet: https://www.habitoo.ro${PROPERTYBOOK_SAMPLE_PATH}`,
  tags: [TAG], security: kyero.security, "x-required-scopes": "feed:read",
  parameters: [{ name: "portal", in: "path", required: true, description: "Identificatorul portalului, același ca în URL-ul indexului.", schema: { type: "string", example: "exempluportal" } }],
  responses,
};
// Păstrează ordinea: imediat după Kyero.
spec.paths = Object.fromEntries(Object.entries(spec.paths).filter(([p]) => p !== PATH).flatMap(([p, v]) => p === KYERO ? [[p, v], [PATH, { get: operation }]] : [[p, v]]));
if (!spec.tags.some((t: S) => t.name === TAG)) spec.tags.push({ name: TAG });
spec.components.schemas.IndexAgency.properties.propertybook_xml_url = {
  type: "string", format: "uri", description: `Prezent numai pentru portalurile cu formatul PropertyBook v${PROPERTYBOOK_VERSION} activat: URL XML cu token individual în query.`,
  example: "https://www.habitoo.ro/api/public/portal/v1/exempluportal/propertybook.xml?token=hbxx_EXEMPLU_AGENTIE.SEMNATURA_FICTIVA",
};
const VERSION = "1.4.0";
if (!spec["x-developer-guide"].history.some((h: S) => h.version === VERSION)) {
  spec["x-developer-guide"].history.unshift({ version: VERSION, date: "2026-12-09", description: `Feed XML PropertyBook v${PROPERTYBOOK_VERSION}, aditiv: endpoint per agenție, activat per portal, și propertybook_xml_url în index. Restul contractului rămâne neschimbat.` });
  spec.info.version = VERSION;
}
const text = JSON.stringify(spec, null, 2).replace(/^(\s*)"~(\d+)":/gm, '$1"$2":') + "\n";
writeFileSync(SOURCE, text);
writeFileSync("public/dezvoltatori/openapi.json", text);
console.log("ok", sample.length);
