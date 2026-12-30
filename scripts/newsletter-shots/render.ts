/** NW1 — scrie e-mailul modelului (date inventate) ca fișier HTML, pentru capturi. Nu trimite nimic. */
import { writeFileSync } from "node:fs";
import { renderAnnouncementEmail, announcementSectionsText } from "../../src/lib/announcements/content";
import type { AnnouncementSection } from "../../src/lib/announcements/sections";

const sections: AnnouncementSection[] = [
  { type: "titlu", label: "Funcții noi", title: "Habitoo 2.0 este aici", subtitle: "Am refăcut platforma, ca să ajungi mai repede la ce ai de făcut.", habi: true },
  { type: "text", text: "### Bună, {prenume},\nIată ce găsești nou când intri azi în contul agenției tale:" },
  { type: "lista", rows: [
    { icon: "hom", title: "Design nou, mai clar", text: "Iconițe colorate și ecrane mai simple, pe calculator și pe telefon." },
    { icon: "usr", title: "Habi, așa cum îl vrei tu", text: "Îi alegi numele, modelul și culoarea. Fiecare agent are asistentul lui." },
    { icon: "obi", title: "Top acțiuni, mai repede", text: "Lista cu ce contează azi apare acum în câteva secunde." },
    { icon: "con", title: "Contracte cu două persoane", text: "Doi proprietari sau doi cumpărători, pe aceeași parte a contractului." },
  ] },
  { type: "buton", label: "Vezi ce e nou", url: "https://crm.habitoo.ro/app" },
];
const out = process.argv[2] ?? "/tmp/browser/nw1";
for (const [name, firstName] of [["ana", "Ana Exemplu"], ["fara-prenume", null]] as const) {
  const mail = renderAnnouncementEmail({ category: "features", subject: "Habitoo 2.0 este aici", body: announcementSectionsText(sections), sections },
    { token: "0".repeat(64), mediaBase: "http://localhost:8080", firstName });
  writeFileSync(`${out}/email-${name}.html`, mail.html);
}
