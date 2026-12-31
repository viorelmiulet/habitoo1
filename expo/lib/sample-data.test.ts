import { describe, expect, it, mock } from "bun:test";
import { existsSync, statSync } from "node:fs";
import { isAbsolute, resolve } from "node:path";

// The bundler hands each picture to expo-asset; here the picture's own file path stands in for it.
mock.module("expo-asset", () => ({ Asset: { fromModule: (file: { default: string }) => ({ uri: file.default }) } }));

// Metro bundles a required picture; under `bun test` a required picture resolves to its file path.
Bun.plugin({
  name: "picture-paths",
  setup(build) {
    build.onLoad({ filter: /\.(jpe?g|png)$/ }, ({ path }) => ({ exports: { default: path }, loader: "object" }));
  },
});

const { sampleProperties } = await import("./sample-data");

const ASSETS = resolve(import.meta.dir, "../assets");

describe("proprietățile demonstrative", () => {
  it("au fiecare o poză de copertă dintr-un fișier local existent", () => {
    const properties = sampleProperties();
    expect(properties.length).toBeGreaterThanOrEqual(4);
    for (const property of properties) {
      const url = property.photoUrl;
      expect(typeof url, property.title).toBe("string");
      expect(/^https?:/i.test(url!), property.title).toBe(false);
      const file = isAbsolute(url!) ? url! : resolve(import.meta.dir, url!);
      expect(file.startsWith(ASSETS), property.title).toBe(true);
      expect(existsSync(file), property.title).toBe(true);
      expect(statSync(file).size, property.title).toBeGreaterThan(10_000);
    }
  });

  it("nu împart aceeași poză", () => {
    const urls = sampleProperties().map((p) => p.photoUrl);
    expect(new Set(urls).size).toBe(urls.length);
  });
});

// IP3 — capturile din App Store se fac numai din aceste date inventate.
describe("capturile pentru App Store", () => {
  it("sunt 6, de 1290 × 2796, în locul celor vechi", () => {
    const { readdirSync, readFileSync } = require("node:fs") as typeof import("node:fs");
    const { join } = require("node:path") as typeof import("node:path");
    const folder = join(import.meta.dir, "..", "assets", "app-store");
    const files = readdirSync(folder).filter((name) => /^screenshot-\d+\.png$/.test(name)).sort();
    expect(files).toEqual([1, 2, 3, 4, 5, 6].map((n) => `screenshot-${n}.png`));
    for (const name of files) {
      const png = readFileSync(join(folder, name));
      expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1290, 2796]);
      expect(png.length).toBeLessThan(8 * 1024 * 1024);
    }
  });

  it("fișa anunțului și calendarul au date inventate, fără niciun portal numit", async () => {
    const { sampleActivities, samplePropertyDetail, sampleProperties } = await import("./sample-data");
    const detail = samplePropertyDetail(sampleProperties()[0]!.id)!;
    expect(detail.portals).toEqual([]);
    expect(detail.description.length).toBeGreaterThan(40);
    expect(detail.owner?.phone).toMatch(/^0755 550 /);
    expect(samplePropertyDetail("00000000-0000-4000-8000-000000009999")).toBeNull();
    const now = new Date(2026, 11, 31, 10, 0);
    const day = sampleActivities({ from: new Date(2026, 11, 31).toISOString(), to: new Date(2026, 11, 31, 23, 59).toISOString() }, now).activities;
    expect(day.length).toBeGreaterThanOrEqual(4);
    expect(day.map((a) => a.at)).toEqual([...day.map((a) => a.at)].sort());
    expect(sampleActivities({ status: "done" }, now).activities.every((a) => a.status === "done")).toBe(true);
    expect(JSON.stringify(day)).not.toMatch(/whatsapp|storia|olx|imobiliare/i);
  });
});
