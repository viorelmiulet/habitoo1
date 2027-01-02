// MB1 — acțiunile din fișa proprietății: ce rânduri arată fișa, ce spun butoanele și ce pleacă spre CRM. Doar date inventate.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { actionGroups, counted, deleteRequest, documentName, documentsDetail, moreActions, offerButton, offerRecipient, offerRequest, offerSearchable, type PropertyActions, smsLink } from "./property-actions";
import { samplePropertyActions, samplePropertyOffer } from "./sample-property-actions";

const read = (...parts: string[]) => readFileSync(join(import.meta.dir, "..", ...parts), "utf8");
const agent: PropertyActions = { ...samplePropertyActions, agent: { name: "Agent Inventat", canChange: false } };
const keys = (a: PropertyActions | null) => actionGroups(a).flatMap((g) => g.rows.map((r) => r.key));

test("cu un server mai vechi fișa arată doar ce putea mereu: activitate și comision", () => {
  expect(keys(null)).toEqual(["activity", "commission"]);
  expect(moreActions(null)).toEqual([]);
});

test("cu răspunsul CRM-ului, acțiunile stau grupate, iar cele rare într-un singur rând", () => {
  // MB2: „Promovare” stă după trimiteri, numai când CRM-ul o știe.
  expect(keys(agent)).toEqual(["offer", "collaborator", "promotion", "activity", "commission", "documents", "stats", "report", "more"]);
  expect(keys({ ...agent, promotion: undefined as unknown as boolean })).toEqual(["offer", "collaborator", "activity", "commission", "documents", "stats", "report", "more"]);
  expect(actionGroups(agent).map((g) => g.title)).toEqual(["Clienți și activitate", "Dosar și rezultate", ""]);
  expect(actionGroups(agent).at(-1)?.rows).toEqual([{ key: "more", label: "Mai multe acțiuni", detail: null }]);
});

test("rândurile rare apar numai cui are dreptul", () => {
  expect(moreActions(agent).map((r) => r.key)).toEqual(["clone", "archive", "remove"]);
  expect(moreActions(samplePropertyActions).map((r) => r.key)).toEqual(["clone", "archive", "agent", "remove"]);
  const other: PropertyActions = { ...agent, clone: false, archive: { can: false, archived: false }, remove: { ...agent.remove, can: false } };
  expect(moreActions(other)).toEqual([]);
  expect(keys(other)).not.toContain("more");
  expect(moreActions({ ...agent, archive: { can: true, archived: true } }).find((r) => r.key === "archive")?.label).toBe("Dezarhivează");
  expect(moreActions(agent).find((r) => r.key === "remove")?.destructive).toBe(true);
});

test("oferta care nu se poate trimite este marcată, iar raportul apare numai cu acces", () => {
  const blocked = actionGroups({ ...agent, offer: { reason: "Proprietatea nu e activă, linkul nu se deschide" }, ownerReport: false });
  expect(blocked[0]?.rows[0]).toEqual({ key: "offer", label: "Trimite oferta", detail: "Indisponibil" });
  expect(blocked.flatMap((g) => g.rows.map((r) => r.key))).not.toContain("report");
});

test("numărul de documente, cu „de” după 20", () => {
  expect([documentsDetail(null), documentsDetail(0), documentsDetail(1), documentsDetail(2), documentsDetail(20), documentsDetail(101), documentsDetail(120)]).toEqual([null, "Niciun document", "Un document", "2 documente", "20 de documente", "101 documente", "120 de documente"]);
  expect(counted(100, "x", "documente")).toBe("100 de documente");
});

test("butonul ofertei spune ce urmează, ca în fereastra de pe site", () => {
  const idle = { busy: false, handoff: false };
  expect(offerButton("whatsapp", "WhatsApp", idle)).toBe("Deschide WhatsApp");
  expect(offerButton("sms", "SMS", idle)).toBe("Deschide SMS");
  expect(offerButton("email", "Email", idle)).toBe("Trimite emailul");
  expect(offerButton("copy", "Distribuie linkul", idle)).toBe("Distribuie linkul");
  expect(offerButton("whatsapp", "WhatsApp", { busy: false, handoff: true })).toBe("Am trimis mesajul");
  expect(offerButton("email", "Email", { busy: true, handoff: false })).toBe("Se procesează…");
});

test("ce pleacă spre CRM: destinatarul după canal, clientul ales și aceeași cheie de trimitere", () => {
  const picked = samplePropertyOffer("client", "client").recipients[0] ?? null;
  const form = { channel: "whatsapp" as const, phone: " 0700000001 ", email: " client@exemplu.ro ", message: "Mesaj", sendKey: "k", code: null, picked };
  expect(offerRequest("p", "client", form)).toEqual({ id: "p", kind: "client", channel: "whatsapp", recipient: "0700000001", message: "Mesaj", sendKey: "k", contactId: picked?.contactId ?? null, leadId: null });
  expect(offerRequest("p", "client", { ...form, channel: "email" }).recipient).toBe("client@exemplu.ro");
  expect(offerRecipient("copy", form)).toBe("");
  const partner = samplePropertyOffer("collaborator", "col").recipients[0] ?? null;
  expect(offerRequest("p", "collaborator", { ...form, code: "c", picked: partner })).toMatchObject({ kind: "collaborator", code: "c", agentId: partner?.agentId, recipientName: "Colaborator Exemplu — Agenția Parteneră Exemplu" });
  expect(offerRequest("p", "collaborator", { ...form, email: "", code: null, picked: null })).toMatchObject({ agentId: null, recipientName: "0700000001" });
  expect("code" in offerRequest("p", "collaborator", { ...form, code: null, picked: null })).toBe(false);
});

test("căutarea pornește de la două litere; SMS-ul se scrie ca pe iPhone", () => {
  expect([offerSearchable(""), offerSearchable(" a "), offerSearchable("an")]).toEqual([false, false, true]);
  expect(smsLink("sms:+40700000001?body=Salut", true)).toBe("sms:+40700000001&body=Salut");
  expect(smsLink("sms:+40700000001?body=Salut", false)).toBe("sms:+40700000001?body=Salut");
});

test("documentul fotografiat primește un nume cu data", () => {
  expect(documentName(new Date(2027, 0, 2, 15, 7))).toBe("Document-2027-01-02-1507.jpg");
});

test("ștergerea pleacă numai cu confirmare", () => {
  expect(deleteRequest("p", false)).toBeNull();
  expect(deleteRequest("p", true)).toEqual({ id: "p", confirmed: true });
  const screen = read("app", "property-more.tsx");
  // Butonul de ștergere stă numai în panoul cu întrebarea și avertizarea CRM-ului.
  expect(screen.indexOf("actions.remove.question")).toBeGreaterThan(0);
  expect(screen.indexOf("actions.remove.text")).toBeLessThan(screen.indexOf("onPress={confirmDelete}"));
  expect(screen.match(/confirmDelete/g)?.length).toBe(2);
  expect(read("lib", "property-actions-store.ts")).toContain("deleteMobileProperty({ id, confirmed })");
});

test("fișa păstrează tot ce avea și adaugă grupurile noi; fără răspuns nu arată eroare", () => {
  const record = read("app", "property", "[id].tsx");
  for (const old of ["Editează detaliile", "Titlu și descriere", "Verificarea anunțului", "Anunț din poze și voce", "Publicare pe portaluri", "Contract nou", "Distribuie detaliile", "Lead-uri pentru această proprietate", "Publicat pe"]) expect([old, record.includes(old)]).toEqual([old, true]);
  expect(record).toContain("actionGroups(actions).map");
  expect(read("lib", "property-actions-store.ts")).toContain("getMobilePropertyActions({ id }).catch(() => null)");
});

test("ecranele noi nu arată prețuri de abonament, linkuri de plată sau cumpărături", () => {
  for (const file of ["property-offer.tsx", "property-more.tsx", "property-documents.tsx", "property-stats.tsx", "property-owner-report.tsx"]) {
    expect([file, /abonament|cumpăr|plătește|checkout|stripe|paddle/i.test(read("app", file))]).toEqual([file, false]);
  }
});

test("datele de exemplu nu numesc portaluri, agenții sau persoane reale", () => {
  const sample = read("lib", "sample-property-actions.ts");
  expect(/imobiliare|storia|olx|homezz|habitoo\.ro/i.test(sample)).toBe(false);
});
