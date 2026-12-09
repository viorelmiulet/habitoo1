/** PB2 — exemplul public și documentația feedului XML PropertyBook v1.4. */
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { XMLParser, XMLValidator } from "fast-xml-parser";
import { PROPERTYBOOK_SAMPLE_PATH, propertybookSampleXml } from "./sample";
import { DeveloperDocs } from "@/components/marketing/DeveloperDocs";

const file = readFileSync(`public${PROPERTYBOOK_SAMPLE_PATH}`, "utf8");
const spec = JSON.parse(readFileSync("public/dezvoltatori/openapi.json", "utf8"));
const PATH = "/api/public/portal/v1/{portal}/propertybook.xml";
const feed = new XMLParser({ parseTagValue: false, isArray: (_n, path) => ["feed.listings.listing", "feed.brokers.broker", "feed.agencies.agency"].includes(path as string) }).parse(file).feed;

describe("exemplul public PropertyBook", () => {
  it("este XML valid și identic cu ce produce generatorul feedului", () => {
    expect(XMLValidator.validate(file)).toBe(true);
    expect(file).toBe(propertybookSampleXml());
    expect(file).not.toMatch(/<[a-z_]+\/>|<([a-z_]+)><\/\1>/);
  });
  it("are 2 agenți și 3 anunțuri: apartament de vânzare, apartament vânzare + închiriere, teren", () => {
    expect(feed.metadata.version).toBe("1.4");
    expect(feed.agencies.agency).toHaveLength(1);
    expect(feed.brokers.broker).toHaveLength(2);
    expect(feed.listings.listing.map((l: Record<string, string>) => `${l["property_subtype"]}:${l["listing_type"]}:${l["id"]!.slice(-2)}`)).toEqual([
      "appartment:sale:01", "appartment:sale:-V", "appartment:rent:-I", "residential:sale:03",
    ]);
    const brokers = feed.brokers.broker.map((b: Record<string, string>) => b["id"]);
    for (const l of feed.listings.listing) { expect(l.agency).toBe(feed.agencies.agency[0].id); expect(brokers).toContain(l.broker); }
  });
  it("conține doar date fictive, fără telefon sau email în descrieri", () => {
    for (const email of file.match(/[\w.+-]+@[\w.-]+/g) ?? []) expect(email).toMatch(/@example\.org$/);
    for (const phone of file.match(/<phone>\d{5,}/g) ?? []) expect(phone).toMatch(/^<phone>07000000\d\d$/);
    for (const l of feed.listings.listing) expect(l.description).not.toMatch(/@|07\d\d/);
  });
});

describe("documentația PropertyBook", () => {
  const operation = spec.paths[PATH]?.get;
  it("OpenAPI descrie endpointul, autentificarea, conținutul și maparea, cu exemplul generat", () => {
    expect(operation.summary).toBe("Inventar XML PropertyBook v1.4");
    expect(operation["x-required-scopes"]).toBe("feed:read");
    expect(operation.security).toEqual(spec.paths["/api/public/portal/v1/bazaruldecase/feed.xml"].get.security);
    expect(Object.keys(operation.responses)).toEqual(["200", "401", "403", "429", "503"]);
    expect(operation.responses["200"].content["application/xml"].example).toBe(propertybookSampleXml().trim());
    expect(operation.description).toContain(PROPERTYBOOK_SAMPLE_PATH);
    const keys = Object.keys(spec.paths);
    expect(keys[keys.indexOf(PATH) - 1]).toBe("/api/public/portal/v1/bazaruldecase/feed.xml");
    expect(spec.components.schemas.IndexAgency.properties.propertybook_xml_url).toBeDefined();
    expect(readFileSync("src/lib/documentation-assets/feed.openapi.json", "utf8")).toBe(readFileSync("public/dezvoltatori/openapi.json", "utf8"));
  });
  it("fiecare element produs de generator este documentat în schema anunțului", () => {
    const documented = spec.components.schemas.PropertyBookListing.properties;
    const produced = new Set(feed.listings.listing.flatMap((l: object) => Object.keys(l)));
    expect(produced.size).toBeGreaterThan(30);
    for (const tag of produced) expect(documented[tag as string], tag as string).toBeDefined();
    for (const tag of ["appartment_type", "air_conditionning", "heatting_system", "wather"]) expect(documented[tag]).toBeDefined();
  });
  it("pagina /dezvoltatori are secțiunea lângă Kyero, cu link spre exemplu și tabelul de mapare", () => {
    const html = renderToStaticMarkup(<DeveloperDocs />);
    expect(html).toContain('href="#xml-propertybook"');
    const kyero = html.indexOf('<section id="xml"'), section = html.indexOf('<section id="xml-propertybook"'), next = html.indexOf('<section id="leaduri"');
    expect(kyero).toBeGreaterThan(-1); expect(section).toBeGreaterThan(kyero); expect(next).toBeGreaterThan(section);
    const body = html.slice(section, next);
    expect(body).toContain("Feed XML PropertyBook v1.4");
    expect(body).toContain(`href="${PROPERTYBOOK_SAMPLE_PATH}"`);
    expect(body).toContain("/api/public/portal/v1/{portal}/propertybook.xml");
    expect(body).toContain("feed:read");
    const table = body.slice(body.indexOf('data-testid="propertybook-schema"'));
    for (const field of Object.keys(spec.components.schemas.PropertyBookListing.properties)) expect(table, field).toContain(`>${field}<`);
    expect(html.slice(kyero, section)).not.toContain("propertybook.xml");
  });
});
