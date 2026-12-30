// Conținut public despre aplicația de telefon (browser-safe, fără citiri private): singura sursă pentru link și texte.
import type { FaqItem } from "@/components/marketing/FaqSection";

/** Adresa aplicației din Google Play. */
export const ANDROID_APP_URL = "https://play.google.com/store/apps/details?id=com.rork.habitoocrm";
export const ANDROID_APP_NAME = "Habitoo CRM imobiliar AI";
/** Aplicația pentru iPhone nu este publicată: buton inactiv, fără link către App Store. */
export const IOS_APP_SOON_LABEL = "App Store · în curând";
/**
 * Adresa aplicației din App Store. Rămâne `null` până la publicare; atunci se completează aici, iar fișierul insignei
 * oficiale Apple se adaugă în `STORE_BADGES.appStore` (`store-badges.ts`). Până atunci nu există link către App Store.
 */
export const IOS_APP_URL: string | null = null;
/** Textele alternative ale insignelor de magazin. */
export const ANDROID_BADGE_ALT = "Descarcă Habitoo din Google Play";
export const IOS_BADGE_ALT = "Habitoo în App Store";

export const HOME_MOBILE_APP = {
  id: "aplicatie-android",
  eyebrow: "Aplicație Android",
  title: "Habitoo este disponibil și pe mobil",
  description:
    "Aplicația Habitoo pentru Android este disponibilă în Google Play. Intri cu același email și aceeași parolă ca pe site și ai la tine programul zilei, lead-urile, clienții și proprietățile agenției. Versiunea pentru iPhone este în pregătire.",
  bullets: [
    "Programul zilei și următoarea vizionare",
    "Suni sau scrii pe WhatsApp din fișa clientului",
    "Poze și publicare pe portaluri, direct din telefon",
  ],
  more: "Află mai multe",
} as const;

/** Răspunsul public la „Există aplicație mobilă pentru Habitoo?”. */
export const MOBILE_APP_FAQ_ANSWER =
  "Da. Aplicația Habitoo pentru Android este disponibilă în Google Play și se folosește cu același cont ca pe site. Versiunea pentru iPhone este în pregătire. Habitoo funcționează și în browser, pe telefon, tabletă și calculator, fără instalare.";

// Pagina publică /aplicatie-mobila.
export const MOBILE_APP_PATH = "/aplicatie-mobila";
export const MOBILE_APP_TITLE = "Aplicația Habitoo pentru Android";
export const MOBILE_APP_META_TITLE = "Aplicație CRM imobiliar pentru Android | Habitoo CRM";
export const MOBILE_APP_DESCRIPTION =
  "CRM-ul imobiliar Habitoo, pe telefon: programul zilei, lead-uri, clienți și proprietăți, cu același cont ca pe site. Descarcă aplicația din Google Play.";
export const MOBILE_APP_EYEBROW = "Aplicație mobilă";
export const MOBILE_APP_CTA = "Descarcă din Google Play";
export const MOBILE_APP_REQUIREMENTS = "Android 8.0 sau mai nou";
export const MOBILE_APP_HERO_NOTE = "Pentru telefoane cu Android 8.0 sau mai nou. Versiunea pentru iPhone este în pregătire.";

export const MOBILE_APP_FEATURES_TITLE = "Ce faci din aplicație";
export const mobileAppFeatures = [
  { title: "Programul zilei", text: "Vezi ce ai de făcut azi și următoarea vizionare. Deschizi traseul sau suni clientul dintr-o atingere." },
  { title: "Lead-uri pe etape", text: "Lead-urile sunt grupate pe etape, ca să vezi cine așteaptă un răspuns. Adaugi un lead nou în câteva secunde." },
  { title: "Clienți", text: "Din fișa clientului suni sau scrii pe WhatsApp. Detaliile și notițele sunt în același loc." },
  { title: "Proprietăți", text: "Cauți după zonă, adresă sau referință și deschizi fișa proprietății, cu poze, detalii și lead-urile ei." },
  { title: "Poze din telefon", text: "Fotografiezi proprietatea sau alegi poze din galerie și stabilești coperta anunțului." },
  { title: "Publicare pe portaluri", text: "Bifezi portalurile și apeși „Publică”. Un portal debifat retrage anunțul de acolo." },
  { title: "AI pentru anunțuri", text: "Completezi fișa cu AI, scrii titlul și descrierea cu AI și verifici anunțul înainte să-l publici." },
  { title: "Habi – asistentul AI", text: "Întrebi despre lead-urile, clienții și proprietățile tale. Când Habi propune o schimbare, nu se întâmplă nimic până nu o aprobi." },
  { title: "Notificări", text: "Lead-urile noi, potrivirile și veștile de pe portaluri le vezi la notificări." },
] as const;
export const mobileAppFeatureNotes = [
  "Butonul „+” din bara de jos adaugă rapid o proprietate, un contact, un lead, o cerere, o activitate sau o vizionare.",
  "Funcțiile AI apar în aplicație când sunt pornite pentru agenția ta.",
  "Tot din aplicație pregătești și semnezi contracte și vezi rapoartele, comisioanele și obiectivele. Administratorul agenției are și agenții, setările agenției și tichetele de suport.",
] as const;

export const MOBILE_APP_STEPS_TITLE = "Trei pași";
export const mobileAppSteps = [
  { title: "Instalează", text: "Deschizi Google Play și instalezi „Habitoo CRM imobiliar AI”." },
  { title: "Autentifică-te", text: "Intri cu același email și aceeași parolă ca pe site. Nu ai nevoie de un cont nou." },
  { title: "Lucrează din telefon", text: "Găsești proprietățile, lead-urile, clienții și vizionările agenției. Ce adaugi în aplicație apare și pe site." },
] as const;

export const MOBILE_APP_SHOTS_TITLE = "Cum arată aplicația";
export const MOBILE_APP_SHOTS_NOTE = "Capturi din aplicație, cu date demonstrative.";
/** Textele alternative ale capturilor, în ordinea afișării. */
export const mobileAppShotAlts = [
  "Ecranul „Astăzi” din aplicația Habitoo: următoarea vizionare cu butoanele „Traseu” și „Sună”, ce te așteaptă și programul de azi",
  "Lista de lead-uri din aplicația Habitoo, grupată pe etape, cu butoanele „Sună” și „WhatsApp” la lead-urile noi",
  "Fișa unui client în aplicația Habitoo, cu butoanele „Sună” și „WhatsApp”, detaliile, notițele și rezumatul făcut cu AI",
] as const;

export const MOBILE_APP_SITE_TITLE = "Ce faci în continuare pe site";
export const MOBILE_APP_SITE_TEXT =
  "Activarea și conectarea portalurilor, abonamentul, rolurile echipei, exporturile din rapoarte și editarea textului unui contract se fac pe site. Site-ul funcționează și în browserul telefonului, fără instalare.";

export const mobileAppFaq: FaqItem[] = [
  { q: "Aplicația este gratuită?", a: "Da. Aplicația se descarcă gratuit din Google Play și se folosește cu contul tău Habitoo, fără cost suplimentar." },
  { q: "Am nevoie de un cont nou?", a: "Nu. Intri cu același email și aceeași parolă ca pe site. Dacă agenția ta nu are încă un cont Habitoo, îl creezi pe site și îl folosești gratuit 90 de zile." },
  { q: "Există aplicație și pentru iPhone?", a: "Versiunea pentru iPhone este în pregătire. Până atunci, Habitoo funcționează în browserul telefonului, fără instalare." },
  { q: "Datele din aplicație sunt aceleași ca pe site?", a: "Da. Aplicația și site-ul folosesc același cont, deci ce adaugi sau schimbi pe telefon apare și pe calculator." },
  { q: "Pot publica anunțuri pe portaluri din aplicație?", a: "Da. Din fișa proprietății bifezi portalurile și apeși „Publică”. Portalurile se activează și se conectează din Setări, pe site." },
  { q: "Ce nu pot face din aplicație?", a: "Activarea și conectarea portalurilor, abonamentul, rolurile echipei, exporturile din rapoarte și editarea textului unui contract se fac pe site." },
  { q: "Pe ce telefoane funcționează?", a: "Pe telefoane cu Android 8.0 sau mai nou." },
];

/** Nodul `MobileApplication` al paginii; fără note sau recenzii. */
export function mobileAppJsonLd(siteUrl: string, orgId: string) {
  return {
    "@context": "https://schema.org",
    "@type": "MobileApplication",
    "@id": `${siteUrl}${MOBILE_APP_PATH}#app`,
    name: ANDROID_APP_NAME,
    operatingSystem: "Android",
    applicationCategory: "BusinessApplication",
    inLanguage: "ro",
    description: MOBILE_APP_DESCRIPTION,
    url: ANDROID_APP_URL,
    installUrl: ANDROID_APP_URL,
    downloadUrl: ANDROID_APP_URL,
    softwareRequirements: MOBILE_APP_REQUIREMENTS,
    publisher: { "@id": orgId },
    offers: { "@type": "Offer", price: 0, priceCurrency: "EUR" },
  };
}

/** Legătura spre pagina care descrie lucrul din browserul telefonului (/functionalitati/aplicatie-mobil). */
export const MOBILE_BROWSER_SLUG = "aplicatie-mobil";
export const MOBILE_APP_BROWSER_LINK = "Habitoo în browserul telefonului";
