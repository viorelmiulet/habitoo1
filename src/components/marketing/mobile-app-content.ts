// Conținut public despre aplicația de telefon (browser-safe, fără citiri private): singura sursă pentru link și texte.

/** Adresa aplicației din Google Play. */
export const ANDROID_APP_URL = "https://play.google.com/store/apps/details?id=com.rork.habitoocrm";
export const ANDROID_APP_NAME = "Habitoo: CRM imobiliar";

export const HOME_MOBILE_APP = {
  id: "aplicatie-android",
  eyebrow: "Aplicație Android",
  title: "Aplicația Habitoo pentru Android",
  description:
    "Aplicația Habitoo pentru Android este disponibilă în Google Play. Intri cu același email și aceeași parolă ca pe site și ai la tine programul zilei, lead-urile, clienții și proprietățile agenției. Versiunea pentru iPhone este în pregătire.",
  bullets: [
    "Programul zilei și următoarea vizionare",
    "Suni sau scrii pe WhatsApp din fișa clientului",
    "Poze și publicare pe portaluri, direct din telefon",
  ],
  cta: "Descarcă din Google Play",
} as const;

/** Răspunsul public la „Există aplicație mobilă pentru Habitoo?”. */
export const MOBILE_APP_FAQ_ANSWER =
  "Da. Aplicația Habitoo pentru Android este disponibilă în Google Play și se folosește cu același cont ca pe site. Versiunea pentru iPhone este în pregătire. Habitoo funcționează și în browser, pe telefon, tabletă și calculator, fără instalare.";
