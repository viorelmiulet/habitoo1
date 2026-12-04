import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("curățenie Facebook", () => {
  it("șterge 28 anunțuri și 71 cereri, păstrează portofoliul și proveniența și validează sursele", async () => {
    const db = new PGlite();
    try {
      await db.exec(`
        CREATE TABLE listings(id integer PRIMARY KEY, source text);
        CREATE TABLE listing_image_jobs(id integer, listing_id integer REFERENCES listings ON DELETE CASCADE);
        CREATE TABLE listing_comments(id integer, listing_id integer REFERENCES listings ON DELETE CASCADE);
        CREATE TABLE properties(id integer PRIMARY KEY);
        CREATE TABLE private_listing_imports(property_id integer REFERENCES properties, listing_id integer REFERENCES listings ON DELETE SET NULL);
        CREATE TABLE social_requests(id integer PRIMARY KEY);
        CREATE TABLE leads(id integer, source text);
        CREATE TABLE contacts(id integer, source text);
        INSERT INTO listings SELECT n, 'facebook' FROM generate_series(1,28) n;
        INSERT INTO listings VALUES (29, 'storia');
        INSERT INTO listing_image_jobs SELECT n, 1 FROM generate_series(1,5) n;
        INSERT INTO listing_comments VALUES (1,1);
        INSERT INTO properties VALUES (1);
        INSERT INTO private_listing_imports VALUES (1,1);
        INSERT INTO social_requests SELECT n FROM generate_series(1,71) n;
        INSERT INTO leads VALUES (1,'Facebook');
        INSERT INTO contacts VALUES (1,'Facebook');
        ALTER TABLE listings ADD CONSTRAINT listings_source_check CHECK (source IN ('storia','olx')) NOT VALID;
        CREATE FUNCTION social_requests_normalize() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RETURN NEW; END $$;
        CREATE TRIGGER social_requests_normalize BEFORE INSERT ON social_requests FOR EACH ROW EXECUTE FUNCTION social_requests_normalize();
        CREATE FUNCTION search_social_requests_places(jsonb) RETURNS SETOF social_requests LANGUAGE sql AS $$ SELECT * FROM social_requests $$;
        CREATE FUNCTION purge_old_social_requests() RETURNS integer LANGUAGE sql AS $$ SELECT 0 $$;
      `);
      await db.exec(readFileSync("drizzle/migrations/0376_retire_facebook_remaining_data.sql", "utf8"));
      expect((await db.query("SELECT * FROM listings")).rows).toEqual([{ id: 29, source: "storia" }]);
      for (const table of ["listing_image_jobs", "listing_comments", "social_requests"]) {
        expect((await db.query(`SELECT count(*)::integer n FROM ${table}`)).rows).toEqual([{ n: 0 }]);
      }
      expect((await db.query("SELECT * FROM private_listing_imports")).rows).toEqual([{ property_id: 1, listing_id: null }]);
      expect((await db.query("SELECT * FROM properties")).rows).toEqual([{ id: 1 }]);
      for (const table of ["leads", "contacts"]) {
        expect((await db.query(`SELECT * FROM ${table}`)).rows).toEqual([{ id: 1, source: "Facebook" }]);
      }
      expect((await db.query("SELECT convalidated FROM pg_constraint WHERE conname='listings_source_check'")).rows).toEqual([{ convalidated: true }]);
      await expect(db.exec("INSERT INTO listings VALUES (30,'facebook')")).rejects.toThrow();
      await expect(db.exec("INSERT INTO social_requests VALUES (72)")).rejects.toThrow();
      expect((await db.query("SELECT proname FROM pg_proc WHERE proname IN ('social_requests_normalize','purge_old_social_requests','search_social_requests_places')")).rows).toEqual([]);
    } finally {
      await db.close();
    }
  });
});