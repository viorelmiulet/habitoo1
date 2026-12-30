import { existsSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { shareImageStamp } from "@/lib/marketing/share-images";
import { OG_IMAGE_URL, PUBLIC_COVER_PATHS, SITE_URL, publicCoverFile, publicHead } from "./public-head";

const content = (head: ReturnType<typeof publicHead>, key: string) =>
  head.meta.filter((m) => (m["property"] ?? m["name"]) === key).map((m) => m["content"]);

describe("SEA2 — imaginea de distribuire a paginilor publice", () => {
  it("fiecare cale din lista de coperți are fișierul în public/assets/page-og", () => {
    const missing = [...PUBLIC_COVER_PATHS].filter((path) => {
      const file = `public/assets/page-og/${publicCoverFile(path)}`;
      return !existsSync(file) || statSync(file).size < 10_000;
    });
    expect(missing).toEqual([]);
  });

  it("lista conține paginile noi, inclusiv /dictionar-imobiliar", () => {
    for (const path of ["/comparatie", "/comparatie/cost-crm-pe-agentie-vs-pe-agent", "/alternative", "/integrari/vand-ro", "/integrari/cauta-ro", "/integrari/propri-ro", "/dictionar-imobiliar"]) {
      expect(PUBLIC_COVER_PATHS.has(path)).toBe(true);
      expect(content(publicHead({ path, title: "T", description: "D" }), "og:image")).toEqual([`${SITE_URL}/assets/page-og/${publicCoverFile(path)}?v=${shareImageStamp(`page-og/${publicCoverFile(path)}`)}`]);
    }
    expect(existsSync("public/assets/page-og/dictionar-imobiliar.jpg")).toBe(true);
  });

  it("fără copertă și fără ogImage folosește OG_IMAGE_URL, cu toate cele patru etichete", () => {
    for (const path of ["/agentii/o-agentie", "/integrari/portal-adaugat-ulterior"]) {
      const head = publicHead({ path, title: "Titlu", description: "D" });
      expect(content(head, "og:image")).toEqual([OG_IMAGE_URL]);
      expect(content(head, "twitter:image")).toEqual([OG_IMAGE_URL]);
      expect(content(head, "og:image:alt")).toEqual(["Titlu — Habitoo CRM"]);
      expect(content(head, "twitter:image:alt")).toEqual(["Titlu — Habitoo CRM"]);
      expect(content(head, "og:image:width")).toEqual(["1200"]);
      expect(content(head, "og:image:height")).toEqual(["630"]);
      expect(head.scripts[0]?.children).toContain(`"primaryImageOfPage":{"@type":"ImageObject","url":"${OG_IMAGE_URL}"}`);
    }
  });

  it("coperta proprie are prioritate față de ogImage", () => {
    expect(content(publicHead({ path: "/alternative", title: "T", description: "D", ogImage: OG_IMAGE_URL }), "og:image")).toEqual([`${SITE_URL}/assets/page-og/alternative.jpg?v=${shareImageStamp("page-og/alternative.jpg")}`]);
  });
});
