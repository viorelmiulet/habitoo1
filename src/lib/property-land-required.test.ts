import { beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { LAND_REQUIRED_MESSAGES, landRequiredErrors, landRequiredMessage, streetSurfaceOf, withStreetSurface } from "./property-land-required";
import { landTypeOptions } from "./property-taxonomy";
import { mapPropertyToFeed, type PropertyRow } from "./site-feed/mapper";
import { buildDuplicatedProperty } from "./property-duplicate";
import { houseraTypeFor } from "./portals/housera/mapper";

const complete = { property_type: "land", destination: "Construibil", street_frontage: 18.5, street_arrangement: ["Asfaltate", "Iluminat stradal"] };

describe("terenuri: câmpuri obligatorii în formular", () => {
  it("respinge terenul fără tip, front stradal și amenajarea străzii, cu mesaj pe fiecare câmp", () => {
    const errors = landRequiredErrors({ property_type: "land", destination: null, street_frontage: null, street_arrangement: [] });
    expect(errors).toEqual(LAND_REQUIRED_MESSAGES);
    expect(landRequiredMessage(errors)).toContain("Terenul nu poate fi salvat.");
  });

  it("acceptă terenul completat, inclusiv front stradal 0", () => {
    expect(landRequiredErrors(complete)).toEqual({});
    expect(landRequiredErrors({ ...complete, street_frontage: 0 })).toEqual({});
    expect(landRequiredMessage({})).toBeNull();
  });

  it("tipul terenului trebuie să fie din listă, iar amenajarea una dintre cele patru", () => {
    expect(landTypeOptions).toEqual(["Construibil", "Agricol", "Pădure", "Livadă", "Fâneață", "Pășune", "Iaz"]);
    expect(landRequiredErrors({ ...complete, destination: "Rezidențială" })).toEqual({ destination: LAND_REQUIRED_MESSAGES.destination });
    expect(landRequiredErrors({ ...complete, street_arrangement: ["Iluminat stradal"] })).toEqual({ street_arrangement: LAND_REQUIRED_MESSAGES.street_arrangement });
    expect(landRequiredErrors({ ...complete, street_frontage: -1 })).toEqual({ street_frontage: LAND_REQUIRED_MESSAGES.street_frontage });
  });

  it("alte tipuri de proprietate nu sunt afectate", () => {
    expect(landRequiredErrors({ property_type: "apartment" })).toEqual({});
  });

  it("alegerea amenajării păstrează celelalte bife ale străzii", () => {
    expect(streetSurfaceOf(["Iluminat stradal", "Betonate"])).toBe("Betonate");
    expect(withStreetSurface(["Asfaltate", "Iluminat stradal"], "Pietruite")).toEqual(["Pietruite", "Iluminat stradal"]);
    expect(withStreetSurface(["Asfaltate", "Iluminat stradal"], null)).toEqual(["Iluminat stradal"]);
  });
});

describe("terenuri: regula din baza de date (migrarea 0369)", () => {
  let db: PGlite;
  const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const COLS = "id, property_type, title, destination, street_frontage, street_arrangement";
  async function run(role: "authenticated" | "service_role", sql: string): Promise<string | null> {
    let message: string | null = null;
    await db.exec(`set role ${role}`);
    try { await db.exec(sql); } catch (error) { message = error instanceof Error ? error.message : String(error); }
    await db.exec("reset role; reset app.property_clone");
    return message;
  }

  beforeAll(async () => {
    db = new PGlite();
    await db.exec(`
      create role authenticated; create role service_role;
      create table public.properties(id uuid primary key, property_type text not null default 'apartment', title text, description text,
        destination text, street_arrangement text[] not null default '{}', land_classification text, land_surface numeric,
        status text not null default 'draft', cloned_from_property_id uuid);
      grant all on public.properties to authenticated, service_role;
    `);
    await db.exec(readFileSync("drizzle/migrations/0369_land_required_fields.sql", "utf8"));
    await db.exec(readFileSync("drizzle/migrations/0370_land_required_guard_message.sql", "utf8"));
  });

  it("salvarea din formular a unui teren fără aceste câmpuri este respinsă", async () => {
    const error = await run("authenticated", `insert into properties(id, property_type, title) values('${id(1)}','land','Teren')`);
    expect(error).toContain("Completează la teren: tipul terenului, frontul stradal (m), amenajarea străzii.");
  });

  it("salvarea cu cele trei câmpuri trece", async () => {
    expect(await run("authenticated", `insert into properties(${COLS}) values('${id(2)}','land','Teren','Agricol',25,'{Pietruite}')`)).toBeNull();
    expect(await run("authenticated", `update properties set title='Teren agricol', street_frontage=30 where id='${id(2)}'`)).toBeNull();
    expect(await run("authenticated", `update properties set street_frontage=null where id='${id(2)}'`)).toContain("frontul stradal (m)");
  });

  it("frontul stradal negativ este respins pentru orice sursă", async () => {
    expect(await run("service_role", `insert into properties(${COLS}) values('${id(3)}','land','Teren','Agricol',-1,'{Pietruite}')`)).toContain("properties_street_frontage_nonneg");
  });

  it("importul nu este blocat, iar terenul importat cere completarea la prima editare", async () => {
    expect(await run("service_role", `insert into properties(id, property_type, title, status) values('${id(4)}','land','Teren importat','draft')`)).toBeNull();
    expect(await run("service_role", `update properties set title='Teren importat (actualizat)' where id='${id(4)}'`)).toBeNull();
    // Schimbările care nu țin de conținut (de exemplu statusul) nu sunt oprite.
    expect(await run("authenticated", `update properties set status='archived' where id='${id(4)}'`)).toBeNull();
    expect(await run("authenticated", `update properties set title='Teren editat' where id='${id(4)}'`)).toContain("Completează la teren");
    expect(await run("authenticated", `update properties set title='Teren editat', destination='Iaz', street_frontage=12, street_arrangement='{Neamenajate}' where id='${id(4)}'`)).toBeNull();
  });

  it("clonarea nu este blocată", async () => {
    expect(await run("authenticated", `insert into properties(id, property_type, title, cloned_from_property_id) values('${id(5)}','land','Copie','${id(4)}')`)).toBeNull();
    expect(await run("authenticated", `set app.property_clone='on'; insert into properties(id, property_type, title) values('${id(6)}','land','Copie exactă')`)).toBeNull();
  });

  it("alte tipuri de proprietate se salvează ca până acum", async () => {
    expect(await run("authenticated", `insert into properties(id, property_type, title) values('${id(7)}','apartment','Apartament')`)).toBeNull();
  });
});

describe("terenuri: feed și clonare", () => {
  const land = { id: id(), property_type: "land", category: "Teren intravilan", destination: "Livadă", street_frontage: 22.5, land_surface: 900, utilities: [], features: [], tags: [], status: "active", publish_status: "published" } as unknown as PropertyRow;
  const options = { baseUrl: "https://crm.habitoo.ro", publicSiteUrl: "https://habitoo.ro", images: [], agent: null, portalKeys: [] };
  function id() { return "11111111-1111-4111-8111-111111111111"; }

  it("feedul /sites/v1 trimite frontul stradal și tipul terenului", () => {
    const mapped = mapPropertyToFeed(land, options as never);
    expect(mapped.frontstradal).toBe(22.5);
    expect(mapped.tipteren).toBe("Livadă");
  });

  it("feedul nu inventează valori: fără front rămâne null, iar tipul vechi cade pe categorie", () => {
    const mapped = mapPropertyToFeed({ ...land, street_frontage: null, destination: "Rezidențială" } as PropertyRow, options as never);
    expect(mapped.frontstradal).toBeNull();
    expect(mapped.tipteren).toBe("Teren intravilan");
    expect(mapPropertyToFeed({ ...land, property_type: "apartment" } as PropertyRow, options as never).frontstradal).toBeNull();
  });

  it("clonarea copiază frontul stradal", () => {
    const copy = buildDuplicatedProperty(land as never, { id: "22222222-2222-4222-8222-222222222222", organizationId: "org", actorId: "user", reference: "HB-2", now: "2026-11-29T00:00:00Z" });
    expect(copy.street_frontage).toBe(22.5);
    expect(copy.destination).toBe("Livadă");
  });

  it("Housera primește subtipul din tipul terenului", () => {
    expect(houseraTypeFor({ property_type: "land", destination: "Construibil" } as never)).toMatchObject({ type: "land", subtype: "building" });
    expect(houseraTypeFor({ property_type: "land", destination: "Pădure" } as never)).toMatchObject({ type: "land", subtype: "forest" });
    // Fără echivalent sigur nu se inventează un subtip.
    expect(houseraTypeFor({ property_type: "land", destination: "Iaz" } as never)).toMatchObject({ type: "land", subtype: null });
  });
});
