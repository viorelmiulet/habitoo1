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
