/** NL2 — regulile materialelor de marketing din comunicări: fișiere, validare și redare identică peste tot. */
import { describe, expect, it } from "vitest";
import {
  announcementArticleHtml, announcementErrors, announcementImageLine, announcementMediaErrors, announcementMediaPaths, renderAnnouncementEmail,
} from "./content";
import {
  ANNOUNCEMENT_MATERIAL_MAX_BYTES, announcementFileError, announcementFileMime, announcementMediaMime, announcementMediaPath,
  announcementMediaUrl, formatBytes, isAnnouncementMediaPath, parseAnnouncementMaterials, type AnnouncementMaterial,
} from "./media";

const ID = "11111111-2222-4333-8444-555555555555";
const HEX = "0123456789abcdef0123456789abcdef";
const path = (name: string) => `${ID}/${HEX}-${name}`;
const pdf = (n: number): AnnouncementMaterial => ({ path: path(`m${n}.pdf`), name: `Material ${n}.pdf`, mime: "application/pdf", size: 1000 });
const base = { category: "features", subject: "Subiect", body: "Text" };
const MB = 1024 * 1024;

describe("fișierele acceptate", () => {
  it("materiale: PDF, JPG, PNG, PPTX și DOCX; restul sunt respinse cu mesaj clar", () => {
    for (const name of ["a.pdf", "a.JPG", "a.jpeg", "a.png", "a.pptx", "a.docx"]) expect(announcementFileError("material", { name, type: "", size: 10 })).toBeNull();
    for (const name of ["a.exe", "a.zip", "a.svg", "a.gif", "a.doc", "fara-extensie"])
      expect(announcementFileError("material", { name, type: "", size: 10 })).toBe(`„${name}” nu e un tip de fișier acceptat: alege PDF, JPG, PNG, PPTX sau DOCX.`);
    // Extensia nu poate ascunde alt tip de fișier.
    expect(announcementFileMime("poza.png", "text/html")).toBeNull();
    expect(announcementFileMime("poza.png", "image/png")).toBe("image/png");
  });
  it("materialele de peste 15 MB și fișierele goale sunt respinse", () => {
    expect(announcementFileError("material", { name: "a.pdf", type: "application/pdf", size: ANNOUNCEMENT_MATERIAL_MAX_BYTES })).toBeNull();
    expect(announcementFileError("material", { name: "a.pdf", type: "application/pdf", size: 16 * MB })).toBe("Fișierul „a.pdf” are 16,0 MB; maximum 15 MB.");
    expect(announcementFileError("material", { name: "a.pdf", type: "application/pdf", size: 0 })).toBe("Fișierul „a.pdf” e gol.");
  });
  it("coperta și imaginile din text: doar JPG sau PNG, maximum 5 MB", () => {
    expect(announcementFileError("image", { name: "a.png", type: "image/png", size: MB })).toBeNull();
    expect(announcementFileError("image", { name: "a.pdf", type: "application/pdf", size: MB })).toBe("„a.pdf” nu e o imagine acceptată: alege un fișier JPG sau PNG.");
    expect(announcementFileError("image", { name: "a.jpg", type: "image/jpeg", size: 6 * MB })).toBe("Imaginea „a.jpg” are 6,0 MB; maximum 5 MB.");
  });
  it("calea e greu de ghicit, fără caractere speciale, iar adresa e cea publică Habitoo", () => {
    const p = announcementMediaPath(ID.toUpperCase(), "Ofertă de Crăciun (2026).PDF", HEX);
    expect(p).toBe(`${ID}/${HEX}-Oferta-de-Craciun-2026.pdf`);
    expect(isAnnouncementMediaPath(p)).toBe(true);
    expect(announcementMediaMime(p)).toBe("application/pdf");
    for (const bad of [`${ID}/scurt-a.pdf`, `../${HEX}-a.pdf`, `${ID}/${HEX}-a.pdf/..`, `${ID}/${HEX}-a.exe`, `${ID}/${HEX}-`]) expect(announcementMediaMime(bad)).toBeNull();
    expect(announcementMediaUrl(p)).toMatch(/^https:\/\/www\.[a-z.]+\/api\/public\/announcements\/media\/11111111-/);
    expect(announcementMediaUrl(p, { base: "http://localhost:8080/", download: true })).toBe(`http://localhost:8080/api/public/announcements/media/${p}?download=1`);
    expect(formatBytes(2_411_725)).toBe("2,3 MB");
    expect(formatBytes(40_000)).toBe("39 KB");
  });
});

describe("validarea la salvare", () => {
  it("respinge imaginile fără text alternativ, în copertă și în text", () => {
    expect(announcementMediaErrors({ ...base, coverPath: path("c.jpg"), coverAlt: "  " })).toEqual(["Imaginea de copertă are nevoie de text alternativ."]);
    expect(announcementMediaErrors({ ...base, coverPath: path("c.jpg"), coverAlt: "Echipa" })).toEqual([]);
    expect(announcementMediaErrors({ ...base, body: `Salut\n![](${path("a.png")})` })).toEqual(["Fiecare imagine din text are nevoie de text alternativ."]);
    expect(announcementMediaErrors({ ...base, body: `![Grafic](${path("a.png")})` })).toEqual([]);
    expect(announcementErrors({ ...base, coverPath: path("c.jpg"), coverAlt: "" })).toContain("Imaginea de copertă are nevoie de text alternativ.");
  });
  it("respinge imaginile care nu au fost încărcate din editor", () => {
    expect(announcementMediaErrors({ ...base, body: "![Urmărire](https://exemplu.ro/pixel.png)" })).toEqual(["Imaginile din text se adaugă doar cu butonul „Imagine”."]);
    expect(announcementMediaErrors({ ...base, body: `![Document](${path("a.pdf")})` })).toEqual(["Imaginile din text se adaugă doar cu butonul „Imagine”."]);
    expect(announcementMediaErrors({ ...base, coverPath: path("c.pdf"), coverAlt: "Alt" })).toEqual(["Imaginea de copertă trebuie să fie un fișier JPG sau PNG încărcat din editor."]);
  });
  it("respinge mai mult de 5 materiale, tipurile nepermise și fișierele de peste 15 MB", () => {
    expect(announcementMediaErrors({ ...base, materials: [1, 2, 3, 4, 5].map(pdf) })).toEqual([]);
    expect(announcementMediaErrors({ ...base, materials: [1, 2, 3, 4, 5, 6].map(pdf) })).toEqual(["Poți adăuga cel mult 5 materiale de descărcat."]);
    const invalid = "nu e valid: acceptăm PDF, JPG, PNG, PPTX și DOCX, de cel mult 15 MB.";
    expect(announcementMediaErrors({ ...base, materials: [{ ...pdf(1), size: 16 * MB }] })).toEqual([`Materialul „Material 1.pdf” ${invalid}`]);
    expect(announcementMediaErrors({ ...base, materials: [{ path: path("a.exe"), name: "a.exe", mime: "application/x-msdownload", size: 10 }] })).toEqual([`Materialul „a.exe” ${invalid}`]);
    expect(announcementMediaErrors({ ...base, materials: [{ ...pdf(1), mime: "image/png" }] })).toHaveLength(1);
    expect(parseAnnouncementMaterials([pdf(1), { path: 1 }, null, "x"])).toEqual([pdf(1)]);
    expect(parseAnnouncementMaterials("nu e listă")).toEqual([]);
  });
});

describe("aceleași imagini și materiale în previzualizare, email și pagina din CRM", () => {
  const content = {
    ...base, body: `Intro\n\n${announcementImageLine("Ecran [nou]", path("ecran.png"))}\n\nFinal`,
    coverPath: path("coperta.jpg"), coverAlt: 'Echipa "Habitoo"', materials: [pdf(1), { ...pdf(2), name: "<b>Ofertă</b>.pdf" }],
  };
  it("emailul și pagina din CRM folosesc aceleași fișiere, cu textul scăpat", () => {
    const origin = "https://crm.exemplu.test";
    const email = renderAnnouncementEmail(content, { mediaBase: origin }).html;
    const page = announcementArticleHtml(content, { inheritColors: true, mediaBase: origin });
    for (const html of [email, page]) {
      expect(html).toContain(`src="${origin}/api/public/announcements/media/${path("coperta.jpg")}" alt="Echipa &quot;Habitoo&quot;"`);
      expect(html).toContain(`src="${origin}/api/public/announcements/media/${path("ecran.png")}" alt="Ecran  nou"`);
      expect(html).toContain(`href="${origin}/api/public/announcements/media/${path("m1.pdf")}?download=1"`);
      expect(html).toContain("&lt;b&gt;Ofertă&lt;/b&gt;.pdf");
      expect(html).not.toContain("<b>Ofertă");
      expect(html.match(/<img [^>]*max-width:600px/g)?.length).toBeGreaterThanOrEqual(2);
    }
    // Coperta e prima imagine după antet, înaintea textului.
    expect(email.indexOf("coperta.jpg")).toBeLessThan(email.indexOf("Intro"));
    expect(email.indexOf("Intro")).toBeLessThan(email.indexOf(">Materiale</h2>"));
  });
  it("o imagine nevalidă rămâne text simplu, iar fără materiale nu apare secțiunea", () => {
    const html = renderAnnouncementEmail({ ...base, body: "![x](https://exemplu.ro/a.png)" }).html;
    expect(html).not.toContain('src="https://exemplu.ro');
    expect(html).not.toContain("Materiale");
    expect(html.match(/<img /g)).toHaveLength(1);
  });
  it("știe ce fișiere folosește comunicarea, ca restul să poată fi șterse din ciornă", () => {
    expect(announcementMediaPaths(content).sort()).toEqual([path("coperta.jpg"), path("ecran.png"), path("m1.pdf"), path("m2.pdf")].sort());
    expect(announcementMediaPaths(base)).toEqual([]);
  });
});
