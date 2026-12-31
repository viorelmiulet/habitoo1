import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const listing = JSON.parse(readFileSync(join(import.meta.dir, "..", "store.config.json"), "utf8"));
const apple = listing.apple.info["en-US"];
const text = [apple.title, apple.subtitle, apple.promoText, apple.description, apple.keywords.join(",")].join("\n");

test("IP1: fișa Apple se încadrează în limitele App Store", () => {
  expect(apple.title).toBe("Habitoo CRM imobiliar AI");
  expect(apple.title.length).toBeLessThanOrEqual(30);
  expect(apple.subtitle.length).toBeLessThanOrEqual(30);
  expect(apple.promoText.length).toBeGreaterThan(0);
  expect(apple.promoText.length).toBeLessThanOrEqual(170);
  expect(apple.description.length).toBeLessThanOrEqual(4000);
  expect(apple.keywords.join(",").length).toBeLessThanOrEqual(100);
});

test("IP1: cuvintele cheie sunt cuvinte simple, fără repetarea titlului sau a subtitlului", () => {
  const taken = `${apple.title} ${apple.subtitle}`.toLowerCase().split(/[\s,]+/);
  for (const word of apple.keywords) {
    expect(word).not.toMatch(/[\s,]/);
    expect(taken).not.toContain(word.toLowerCase());
  }
  expect(new Set(apple.keywords).size).toBe(apple.keywords.length);
});

// IP3: câmpul Apple are 100 de caractere; fără diacritice, ca numărul de caractere și cel de octeți să fie același.
test("IP3: cuvintele cheie folosesc spațiul fără risipă", () => {
  const joined = apple.keywords.join(",");
  expect(joined.length).toBeLessThanOrEqual(100);
  expect(new TextEncoder().encode(joined).length).toBe(joined.length);
  // Aproape tot spațiul este folosit: niciun alt cuvânt util de cel puțin patru litere nu mai încape.
  expect(joined.length).toBeGreaterThanOrEqual(95);
  expect(joined).toMatch(/^[a-z]+(,[a-z]+)*$/);
  const plain = (word: string) => word.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const taken = `${apple.title} ${apple.subtitle}`.split(/[\s,-]+/).map(plain).filter((w) => w.length > 2);
  for (const word of apple.keywords as string[]) {
    // Niciun cuvânt din titlu sau subtitlu, nici cu altă terminație.
    for (const used of taken) expect(word.slice(0, 5) === used.slice(0, 5) && used.length >= 5).toBe(false);
    // Fără nume de portaluri, mărci sau concurenți.
    expect(word).not.toMatch(/storia|olx|imobiliare|homezz|publi|lajumate|romimo|housera|zonata|facebook|whatsapp|google|apple|rebs|immoflux|crmrebs|habitoo|portal/);
  }
  // Fără același cuvânt la singular și la plural.
  const stems = (apple.keywords as string[]).map((w) => w.replace(/(uri|i|e|a)$/, ""));
  expect(new Set(stems).size).toBe(stems.length);
});

test("IP1: fișa Apple nu pomenește alte magazine, prețuri, perioade de probă, cifre despre utilizatori sau superlative", () => {
  expect(text).not.toMatch(/android|google|play store|magazin|huawei/i);
  expect(text).not.toMatch(/€|\blei\b|\bron\b|eur\b|preț|gratuit|gratis|abonament|probă|trial|reducere|ofert[ăa] de lansare/i);
  expect(text).not.toMatch(/\d+\s*(de\s+)?(agenți|agenții|utilizatori|clienți)/i);
  expect(text).not.toMatch(/cel mai|cea mai|cele mai|nr\.?\s*1|numărul 1|lider|unic[ăa]? (pe|în)|perfect|revoluționar/i);
  expect(text).not.toMatch(/în curând|urmează|vom adăuga/i);
});

test("IP1: descrierea spune că este nevoie de un cont Habitoo existent", () => {
  expect(apple.description).toContain("ai nevoie de un cont Habitoo existent");
  expect(apple.description).toContain("în aplicație nu se creează conturi");
});

test("IP1: fiecare funcție numită în descriere are ecranul ei în aplicație", () => {
  const screens: Record<string, string> = {
    "Astăzi": "today.tsx", "Calendar": "calendar.tsx", "lead": "(tabs)/leads.tsx", "Contacte": "(tabs)/clients.tsx", "anunțuri": "property-form.tsx",
    "fotografii": "property-photos.tsx", "portalurile": "property-portals.tsx", "Verifici": "property-check.tsx", "Ansambluri": "developments/index.tsx",
    "particulari": "owner-listings/index.tsx", "colaborare": "collaboration/index.tsx", "Creezi un contract": "contracts/new.tsx", "Rezumatul activității": "reports/index.tsx",
    "Comisioane": "commissions/index.tsx", "obiective": "goals/index.tsx", "Analiză comparativă": "acp/index.tsx", "HABI": "habi.tsx", "Studio AI": "studio/index.tsx",
    "Floor Planner": "floor-planner/index.tsx", "Notificări": "notifications.tsx", "tichete": "tickets/index.tsx", "setările agenției": "agency-settings.tsx", "echipa": "team/index.tsx",
    "Memento": "notification-settings.tsx",
  };
  for (const [said, file] of Object.entries(screens)) {
    expect(apple.description).toContain(said);
    expect(() => readFileSync(join(import.meta.dir, "..", "app", file), "utf8")).not.toThrow();
  }
});

test("IP1: fișa Apple are adresa publică a politicii de confidențialitate, iar fișa Google Play a rămas cum era", () => {
  expect(apple.privacyPolicyUrl).toBe("https://www.habitoo.ro/politica-de-confidentialitate");
  expect(Object.keys(listing.apple.info)).toEqual(["en-US"]);
  expect(listing.play.info["en-US"].title).toBe("Habitoo CRM imobiliar AI");
  expect(listing.play.info["en-US"].shortDescription).toBe("Lead-uri, proprietăți și vizionări pentru agenți imobiliari, într-un singur loc.");
  expect(listing.play.info["en-US"].fullDescription.startsWith("Habitoo este un CRM imobiliar pentru agenți")).toBe(true);
});
