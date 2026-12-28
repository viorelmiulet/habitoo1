// NT1 — regula de afișare a notificărilor. Nume fictive; fără rețea, bază de date, AI, portaluri sau emailuri.
import { describe, expect, it } from "vitest";

import { Notification } from "@/lib/api-schemas/mobile";

import { NOTIFICATION_TONE_LABEL, NOTIFICATION_TONES, notificationDisplay } from "./notification-display";

const HARD = "Garsonieră „de lux” pentru investiție | Comision 0%: mutare imediată – Cartierul Fictiv, bloc nou finalizat în 2026, etaj 3 din 8";
const show = (type: string | null, title: string, body: string | null = null) => notificationDisplay({ type, title, body });
/** Niciun cuvânt din titlu sau din text nu se pierde, în afara celor de legătură ale formei vechi. */
const keeps = (shown: { title: string; detail: string | null }, ...parts: string[]) => {
  const all = `${shown.title} ${shown.detail ?? ""}`;
  for (const part of parts) expect(all).toContain(part);
};

describe("portal_published", () => {
  it("spune întâi ce s-a întâmplat, iar anunțul trece în detaliu", () => {
    expect(show("portal_published", "Anunțul „Apartament 2 camere Parcul Fictiv” este publicat pe Housera")).toEqual({ title: "Publicat pe Housera", detail: "Apartament 2 camere Parcul Fictiv", tone: "success" });
  });
  it("nume lung, cu ghilimele, bară verticală, două puncte și „pentru”", () => {
    const shown = show("portal_published", `Anunțul „${HARD}” este publicat pe Housera.`);
    expect(shown).toEqual({ title: "Publicat pe Housera", detail: HARD, tone: "success" });
  });
  it("numele care conține chiar forma titlului se ia până la ultima potrivire", () => {
    const name = "Casă „Verde” este publicat pe vechiul site";
    expect(show("portal_published", `Anunțul „${name}” este publicat pe Housera`)).toMatchObject({ title: "Publicat pe Housera", detail: name });
  });
  it("textul de dedesubt, dacă există, rămâne după nume", () => {
    expect(show("portal_published", "Anunțul „Vila Fictivă” este publicat pe Housera", "Vizibil în 10 minute.").detail).toBe("Vila Fictivă — Vizibil în 10 minute.");
  });
});

describe("portal_failure", () => {
  it("portalul în titlu; referința, numele și motivul în detaliu", () => {
    expect(show("portal_failure", "cauta.ro: eroare la HB-2790 – Apartament 3 camere Strada Inventată", "cauta.ro: Lipsește suprafața utilă.")).toEqual({
      title: "Eroare la cauta.ro",
      detail: "HB-2790 · Apartament 3 camere Strada Inventată — Lipsește suprafața utilă.",
      tone: "error",
    });
  });
  it("nume greu și motiv fără numele portalului în față", () => {
    const shown = show("portal_failure", `Storia.ro + OLX.ro: eroare la HB-0007 – ${HARD}`, "Poze în pregătire: publicarea se reia automat.");
    expect(shown.title).toBe("Eroare la Storia.ro + OLX.ro");
    expect(shown.detail).toBe(`HB-0007 · ${HARD} — Poze în pregătire: publicarea se reia automat.`);
  });
  it("fără nume sau fără text", () => {
    expect(show("portal_failure", "Housera.ro: eroare la HB-1 – ")).toMatchObject({ title: "Eroare la Housera.ro", detail: "HB-1" });
    expect(show("portal_failure", "Housera.ro: eroare la 3f0c9d6e-0000-4000-8000-000000000001", "")).toMatchObject({ title: "Eroare la Housera.ro", detail: "3f0c9d6e-0000-4000-8000-000000000001" });
  });
  it("celelalte erori de portal rămân cum sunt, cu ton de eroare", () => {
    for (const title of ["Reconectează contul Storia", "Portalul cauta.ro nu răspunde de 24 h", "cauta.ro: verifică publicarea anunțului", "Housera: cererile clienților nu pot fi citite"]) {
      expect(show("portal_failure", title, "Detaliu neschimbat.")).toEqual({ title, detail: "Detaliu neschimbat.", tone: "error" });
    }
  });
});

describe("active_match", () => {
  it("procentul și clientul în titlu, proprietatea în detaliu", () => {
    expect(show("active_match", "Potrivire 82%: Garsonieră Parcul Fictiv pentru Ana Exemplu", "Îndeplinite: Zonă, Număr camere.")).toEqual({
      title: "Potrivire 82% pentru Ana Exemplu",
      detail: "Garsonieră Parcul Fictiv — Îndeplinite: Zonă, Număr camere.",
      tone: "info",
    });
  });
  it("„pentru” în numele proprietății: clientul este după ultimul", () => {
    expect(show("active_match", `Potrivire 100%: ${HARD} pentru Mihai Test-Fictiv`)).toEqual({ title: "Potrivire 100% pentru Mihai Test-Fictiv", detail: HARD, tone: "info" });
  });
  it("fără client rămâne întreg", () => {
    const title = "Potrivire 82%: Garsonieră Parcul Fictiv";
    expect(show("active_match", title, "Îndeplinite: Zonă.")).toEqual({ title, detail: "Îndeplinite: Zonă.", tone: "info" });
  });
});

describe("portal_info despre expirare", () => {
  it("un anunț: portalul în titlu, numele și debifarea în detaliu, fără repetarea motivului", () => {
    expect(show("portal_info", "Anunțul Ap. 2 camere – Parcul Fictiv a expirat pe Storia/OLX și a fost debifat.", "Expirat pe Storia")).toEqual({
      title: "Expirat pe Storia/OLX",
      detail: "Ap. 2 camere – Parcul Fictiv — a fost debifat",
      tone: "info",
    });
  });
  it("nume greu, cu sau fără ghilimele în jur, și alt text dedesubt", () => {
    expect(show("portal_info", `Anunțul ${HARD} a expirat pe Storia/OLX și a fost debifat.`, "Republică-l din fila Publicare.").detail).toBe(`${HARD} — a fost debifat — Republică-l din fila Publicare.`);
    expect(show("portal_info", "Anunțul „Vila Fictivă” a expirat pe Storia/OLX și a fost debifat", "Expirat pe Storia").detail).toBe("Vila Fictivă — a fost debifat");
  });
  it("mai multe anunțuri și unul nenumit", () => {
    expect(show("portal_info", "20 de anunțuri au expirat pe Storia/OLX și au fost debifate.", "Expirat pe Storia")).toEqual({ title: "20 de anunțuri expirate pe Storia/OLX", detail: "Au fost debifate", tone: "info" });
    expect(show("portal_info", "3 anunțuri au expirat pe Storia/OLX și au fost debifate.", "Expirat pe Storia").title).toBe("3 anunțuri expirate pe Storia/OLX");
    expect(show("portal_info", "Un anunț a expirat pe Storia/OLX și a fost debifat.", "Expirat pe Storia")).toEqual({ title: "Un anunț expirat pe Storia/OLX", detail: "A fost debifat", tone: "info" });
  });
  it("unitățile unui ansamblu", () => {
    expect(show("portal_info", "24 de unități din ansamblul Rezidența Fictivă: faza 2 au expirat pe Storia și au fost debifate.", "Expirat pe Storia")).toEqual({
      title: "24 de unități expirate pe Storia",
      detail: "Ansamblul Rezidența Fictivă: faza 2 — au fost debifate",
      tone: "info",
    });
    expect(show("portal_info", "O unitate din ansamblul Rezidența Fictivă a expirat pe Storia și a fost debifată.", "Expirat pe Storia")).toMatchObject({ title: "O unitate expirată pe Storia", detail: "Ansamblul Rezidența Fictivă — a fost debifată" });
  });
  it("altă informare de portal rămâne neschimbată", () => {
    expect(show("portal_info", "Storia a schimbat categoria anunțului", "Verifică fila Publicare.")).toEqual({ title: "Storia a schimbat categoria anunțului", detail: "Verifică fila Publicare.", tone: "info" });
  });
  it("forma veche, de la republicarea automată", () => {
    expect(show("portal", "Anunțul „Apartament | Decomandat” a expirat pe Storia.ro", "Republică-l manual din fila Publicare.")).toEqual({ title: "Expirat pe Storia.ro", detail: "Apartament | Decomandat — Republică-l manual din fila Publicare.", tone: "info" });
    expect(show("portal", "Anunțul „Apartament | Decomandat” a expirat pe Storia.ro și a fost republicat automat").title).toBe("Expirat pe Storia.ro, republicat automat");
  });
});

describe("restul notificărilor", () => {
  it("un titlu neașteptat se afișează întreg, cu textul lui", () => {
    for (const type of ["portal_published", "portal_failure", "active_match", "portal_info", "portal"]) {
      expect(show(type, "Titlu scris altfel: fără forma cunoscută", "Text păstrat.")).toMatchObject({ title: "Titlu scris altfel: fără forma cunoscută", detail: "Text păstrat." });
    }
  });
  it("text lipsă, tip lipsă și tip necunoscut", () => {
    expect(show("lead", "Lead nou din Storia.ro")).toEqual({ title: "Lead nou din Storia.ro", detail: null, tone: "info" });
    expect(show(null, "Notificare veche", "  ")).toEqual({ title: "Notificare veche", detail: null, tone: "neutral" });
    expect(show("tip_viitor", "Ceva nou", "Detaliu")).toEqual({ title: "Ceva nou", detail: "Detaliu", tone: "neutral" });
    expect(notificationDisplay({})).toEqual({ title: "", detail: null, tone: "neutral" });
  });
  it("niciun text nu se pierde la tipurile rescrise", () => {
    keeps(show("portal_published", `Anunțul „${HARD}” este publicat pe Housera`), HARD, "Housera");
    keeps(show("portal_failure", `cauta.ro: eroare la HB-2790 – ${HARD}`, "cauta.ro: Motiv fictiv: lipsește prețul."), "cauta.ro", "HB-2790", HARD, "Motiv fictiv: lipsește prețul.");
    keeps(show("active_match", `Potrivire 82%: ${HARD} pentru Ana Exemplu`, "Lipsă: Buget."), "82%", HARD, "Ana Exemplu", "Lipsă: Buget.");
    keeps(show("portal_info", `Anunțul ${HARD} a expirat pe Storia/OLX și a fost debifat.`, "Expirat pe Storia"), HARD, "Storia/OLX", "debifat");
  });
  it("tonul: reușită, eroare, informare, cu numele lui în cuvinte", () => {
    expect(show("portal_republish_done", "Republicare terminată: 729 reușite, 0 erori").tone).toBe("success");
    expect(show("portal_republish_done", "Republicare terminată: 3421 reușite, 1 erori").tone).toBe("info");
    expect(show("portal_republish_done", "Republicare terminată: 0 reușite, 5 erori").tone).toBe("error");
    expect(show("portal_publish_error", "La Cheie: publicarea a eșuat").tone).toBe("error");
    expect(show("portal_schedule_failed", "cauta.ro: publicarea programată a eșuat").tone).toBe("error");
    expect(show("portal_schedule_executed", "Storia.ro + OLX.ro: publicarea programată a pornit").tone).toBe("success");
    expect(show("property_export", "Exportul CSV este gata").tone).toBe("success");
    expect(show("property_export", "Exportul CSV a eșuat").tone).toBe("error");
    expect(show("subscription_resolved", "Cerere abonament respinsă").tone).toBe("error");
    expect(show("contract", "Document semnat de toate părțile").tone).toBe("success");
    for (const tone of NOTIFICATION_TONES) expect(typeof NOTIFICATION_TONE_LABEL[tone]).toBe("string");
    expect(NOTIFICATION_TONE_LABEL.error).toBe("Eroare");
  });
});

describe("răspunsul pentru aplicația de telefon", () => {
  const base = { id: "00000000-0000-4000-8000-000000000001", kind: "portal", title: "Anunțul „Vila Fictivă” este publicat pe Housera", body: null, createdAt: "2026-12-28T10:00:00.000Z", read: false, opens: null, webUrl: null };
  it("poartă titlul scurt, detaliul și tonul, iar textul salvat rămâne neschimbat", () => {
    const sent = Notification.parse({ ...base, display: notificationDisplay({ type: "portal_published", title: base.title, body: base.body }) });
    expect(sent.title).toBe(base.title);
    expect(sent.display).toEqual({ title: "Publicat pe Housera", detail: "Vila Fictivă", tone: "success" });
  });
  it("câmpul este opțional: răspunsul unui server mai vechi rămâne valid", () => {
    expect(Notification.parse(base).display).toBeUndefined();
  });
});
