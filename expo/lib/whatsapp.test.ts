import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { formerChatRoute, whatsappLinks, whatsappNumber } from "./whatsapp";

describe("numărul pentru WhatsApp", () => {
  test("numerele românești primesc prefixul țării, oricum ar fi scrise", () => {
    expect(whatsappNumber("0722 123 456")).toBe("40722123456");
    expect(whatsappNumber("0722.123.456")).toBe("40722123456");
    expect(whatsappNumber("+40 722 123 456")).toBe("40722123456");
    expect(whatsappNumber("0040722123456")).toBe("40722123456");
    expect(whatsappNumber("40722123456")).toBe("40722123456");
    expect(whatsappNumber("722 123 456")).toBe("40722123456");
    expect(whatsappNumber("+40 (0) 722 123 456")).toBe("40722123456");
    expect(whatsappNumber("021 300 00 00")).toBe("40213000000");
  });

  test("numerele străine rămân cu prefixul lor", () => {
    expect(whatsappNumber("+44 7700 900123")).toBe("447700900123");
    expect(whatsappNumber("0049 151 23456789")).toBe("4915123456789");
    expect(whatsappNumber("+1 (202) 555-0142")).toBe("12025550142");
    expect(whatsappNumber("+373 600 12 345")).toBe("37360012345");
    expect(whatsappNumber("393331234567")).toBe("393331234567");
  });

  test("fără număr sau cu un număr care nu poate fi unul, nu există link", () => {
    expect(whatsappNumber(null)).toBeNull();
    expect(whatsappNumber(undefined)).toBeNull();
    expect(whatsappNumber("")).toBeNull();
    expect(whatsappNumber("fără telefon")).toBeNull();
    expect(whatsappNumber("123")).toBeNull();
    expect(whatsappNumber("0722 123")).toBeNull();
    expect(whatsappNumber("0722 123 4567")).toBeNull();
    expect(whatsappNumber("+40 722 123")).toBeNull();
    expect(whatsappNumber("1234567890123456")).toBeNull();
    expect(whatsappNumber("0000000000")).toBeNull();
  });
});

describe("linkul WhatsApp", () => {
  test("fără mesaj: conversația cu numărul, în aplicație și prin wa.me", () => {
    expect(whatsappLinks("0722 123 456")).toEqual({ app: "whatsapp://send?phone=40722123456", web: "https://wa.me/40722123456" });
    expect(whatsappLinks("+44 7700 900123", "   ")).toEqual({ app: "whatsapp://send?phone=447700900123", web: "https://wa.me/447700900123" });
    expect(whatsappLinks("0722 123 456", null)?.web).toBe("https://wa.me/40722123456");
  });

  test("cu mesaj: textul e pregătit, cu diacritice, rânduri noi și semne", () => {
    expect(whatsappLinks("0722 123 456", "Bună ziua")).toEqual({
      app: "whatsapp://send?phone=40722123456&text=Bun%C4%83%20ziua",
      web: "https://wa.me/40722123456?text=Bun%C4%83%20ziua",
    });
    const links = whatsappLinks("+49 151 23456789", "Bună ziua,\nvă trimit oferta: 2 camere & balcon? 85.000 €");
    expect(links?.app.startsWith("whatsapp://send?phone=4915123456789&text=")).toBe(true);
    expect(decodeURIComponent(links?.web.split("?text=")[1] ?? "")).toBe("Bună ziua,\nvă trimit oferta: 2 camere & balcon? 85.000 €");
    expect(links?.web).not.toContain("&");
    expect(links?.web).not.toContain("\n");
  });

  test("număr lipsă sau greșit: niciun link, deci niciun buton", () => {
    expect(whatsappLinks(null, "Bună ziua")).toBeNull();
    expect(whatsappLinks("123", "Bună ziua")).toBeNull();
    expect(whatsappLinks("0722 123", "")).toBeNull();
  });
});

test("o adresă veche de conversație deschide lead-ul sau contactul ei, altfel Acasă", () => {
  expect(formerChatRoute({ leadId: "11111111-1111-4111-8111-111111111111", name: "Persoană Fictivă" } as never)).toBe("/lead/11111111-1111-4111-8111-111111111111");
  expect(formerChatRoute({ contactId: "22222222-2222-4222-8222-222222222222" })).toBe("/contact/22222222-2222-4222-8222-222222222222");
  expect(formerChatRoute({ openLead: "l1", openContact: "c1" })).toBe("/lead/l1");
  expect(formerChatRoute({ openContact: ["c1", "c2"] })).toBe("/contact/c1");
  expect(formerChatRoute({})).toBe("/");
  expect(formerChatRoute({ leadId: "../account" })).toBe("/");
  expect(formerChatRoute({ leadId: "  " })).toBe("/");
});

/** Every source file of the app, tests and generated files aside. */
function sources(folder: string): string[] {
  return readdirSync(folder).flatMap((name) => {
    const path = join(folder, name);
    if (statSync(path).isDirectory()) return name === "node_modules" ? [] : sources(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) && !/^api\.gen\.ts$/.test(name) ? [path] : [];
  });
}

describe("niciun buton nu mai deschide conversația din aplicație", () => {
  const root = join(import.meta.dir, "..");
  const files = [...sources(join(root, "app")), ...sources(join(root, "components")), ...sources(join(root, "lib"))];
  const read = (path: string) => readFileSync(path, "utf8");
  const rel = (path: string) => path.slice(root.length + 1);

  test("nicio navigare spre ecranele de conversații sau spre „Mai mult”", () => {
    expect(files.length).toBeGreaterThan(100);
    const goes = files.filter((path) => /["'`]\/(whatsapp|more)\b/.test(read(path)));
    expect(goes.map(rel)).toEqual([]);
  });

  test("ecranele vechi doar redirecționează", () => {
    for (const name of ["app/more.tsx", "app/whatsapp/index.tsx", "app/whatsapp/thread.tsx"]) {
      const text = read(join(root, name));
      expect(text).toContain("<Redirect");
      expect(text).not.toContain("useStore");
    }
  });

  test("aplicația nu mai cheamă operațiile de conversații și nu mai ține seama de numărul conectat", () => {
    const calls = files.filter((path) => /getMobileWhatsapp|sendMobileWhatsapp|markMobileWhatsapp|inbox\.whatsapp/.test(read(path)));
    expect(calls.map(rel)).toEqual([]);
  });

  test("wa.me se scrie într-un singur loc, iar butoanele trec prin `whatsapp()`", () => {
    expect(files.filter((path) => /wa\.me|whatsapp:\/\//.test(read(path))).map(rel)).toEqual(["lib/whatsapp.ts"]);
    for (const name of ["app/(tabs)/leads.tsx", "app/lead/[id].tsx", "app/contact/[id].tsx", "app/notifications.tsx", "app/match-alert/[id].tsx", "app/owner-listings/[id].tsx", "app/owner-listings/argus/[id].tsx", "components/app/LeadAiSection.tsx"]) {
      const text = read(join(root, name));
      expect(text).toMatch(/whatsapp\(/);
      expect(text).toContain("whatsappNumber(");
    }
  });
});
