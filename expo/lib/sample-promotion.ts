// Made-up answers for „Promovare” in sample-data mode (store screenshots and checks without an account).
// No real person, agency, page or portal name appears here.
import { Asset } from "expo-asset";

import type { Promotion, PromoGoogle } from "./promotion";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const LINK = "https://www.exemplu.ro/oferta/apartament-3-camere";
const FACEBOOK_TEXT = `Apartament 3 camere de vânzare în Parcul Teilor, București

• Etaj 4 din 8
• Suprafață utilă 78 m²
• Dotări: Balcon, Loc de parcare, Centrală proprie

Preț: 128.500 €

Pentru detalii și vizionare: Agent Exemplu, 0700 000 001

#parculteilor #apartamentdevanzare #bucuresti`;

/** A browser gives the bundled pictures a path; the drawing page needs the whole address. */
function absolute(uri: string | null): string | null {
  if (!uri) return null;
  const origin = (globalThis as { location?: { origin?: string } }).location?.origin;
  return uri.startsWith("/") && origin ? `${origin}${uri}` : uri;
}

export function samplePromotion(studioUrl: string, connected = true): Promotion {
  const urls = [require("../assets/sample-living-room.jpg"), require("../assets/sample-new-flat.jpg")].map((file: number) => absolute(Asset.fromModule(file).uri)).filter((url): url is string => Boolean(url));
  const photos = urls.map((url, i) => ({ id: id(2001 + i), url }));
  const sheet = (title: string, warning: string) => ({ title, warning, confirm: "Publică acum" });
  const tags = ["#parculteilor", "#apartamentdevanzare", "#bucuresti"];
  const listing = { title: "Apartament 3 camere, vedere spre parc", location: "Parcul Teilor, București", rooms: 3, surface: 78, floor: "4 din 8", forSale: true, forRent: false, salePrice: 128500, rentPrice: null, saleCurrency: "EUR", rentCurrency: "EUR", phone: "0700 000 001", agentName: "Agent Exemplu" };
  return {
    agencyName: "Agenția Exemplu",
    offerLink: LINK,
    notPublic: null,
    intro: "Textul și pozele se pregătesc aici; le copiezi și le postezi tu. Nimic nu se salvează.",
    networks: [
      { id: "facebook", label: "Facebook", limit: 2200, text: FACEBOOK_TEXT, hashtags: tags, overLimit: "Textul depășește limita recomandată pentru Facebook." },
      { id: "instagram", label: "Instagram", limit: 2200, text: `Apartament 3 camere de vânzare în Parcul Teilor, București\n\nEtaj 4 din 8 · Suprafață utilă 78 m² · Balcon\n\nPreț: 128.500 €\n\n${tags.join(" ")}`, hashtags: tags, overLimit: "Textul depășește limita recomandată pentru Instagram." },
      { id: "whatsapp", label: "WhatsApp", limit: 1000, text: "Apartament 3 camere de vânzare în Parcul Teilor, București\n\n• Etaj 4 din 8\n• Suprafață utilă 78 m²\n\nPreț: 128.500 €", hashtags: [], overLimit: "Textul depășește limita recomandată pentru WhatsApp." },
    ],
    photos,
    defaultPhotoIds: photos.map((p) => p.id),
    maxPhotos: 10,
    noPhotos: "Anunțul nu are fotografii publicabile.",
    copied: "Textul e copiat — lipește-l în descriere",
    rewrite: "Generează alt text",
    facebook: {
      title: "Facebook",
      text: "Publică proprietatea pe pagina ta de Facebook.",
      action: "Postează",
      pages: connected ? [{ id: "p1", name: "Pagina Exemplu" }] : [],
      defaultPageId: connected ? "p1" : null,
      reason: null,
      note: connected ? null : "Conectează pagina din Setări → Promovare",
      lastPost: connected ? { line: "Postat pe Pagina Exemplu · 28 dec. 2026, 10:15", url: "https://example.com/postare" } : null,
      kinds: [{ id: "photos", label: "Poze" }, { id: "poster", label: "Poster" }, { id: "link", label: "Doar link" }],
      maxPhotos: 10,
      linkNote: "Linkul ofertei se adaugă automat la final.",
      sheet: sheet("Postează pe Facebook", "Se publică imediat pe pagina aleasă."),
    },
    instagram: {
      title: "Instagram",
      text: "Postează posterul sau pozele în feed ori ca story.",
      action: "Postează",
      accounts: connected ? [{ id: "i1", name: "@agentia.exemplu" }] : [],
      reason: null,
      note: connected ? null : "Leagă contul de Instagram Business de pagina de Facebook, apoi reconectează din Setări → Promovare",
      lastPost: null,
      kinds: [{ id: "ig_poster", label: "Poster în feed", needs: "poster" }, { id: "ig_album", label: "Poze ca album", needs: "photos" }, { id: "ig_photo", label: "O poză", needs: "photo" }, { id: "ig_story", label: "Story", needs: "poster" }],
      ratios: [{ id: "4:5", label: "Portret 4:5" }, { id: "1:1", label: "Pătrat 1:1" }],
      albumMin: 2,
      albumMax: 10,
      albumHint: "Selectează 2–10 poze în „Postare pe rețele sociale”.",
      photoHint: "Selectează o poză în „Postare pe rețele sociale”.",
      caption: `Apartament 3 camere de vânzare în Parcul Teilor, București\n\nEtaj 4 din 8 · Suprafață utilă 78 m² · Balcon\n\nPreț: 128.500 €\n\n${tags.join(" ")}\n\nDetalii: 0700 000 001`,
      captionMax: 2200,
      hashtagsMax: 30,
      captionNote: "Linkurile nu sunt clicabile pe Instagram; la final apare „Detalii: telefonul agentului”.",
      sheet: sheet("Postează pe Instagram", "Se publică imediat pe contul ales."),
    },
    catalog: "Catalog Facebook: Dezactivat",
    poster: {
      pageUrl: studioUrl,
      listing,
      photos: urls,
      logoUrl: null,
      avatarUrl: null,
      settings: {
        template: "classic", format: "square", labelOn: true, overtitleOn: true, locationOn: true, priceOn: true, titleScale: 100, detailsOn: true, agentOn: false, bigPhotoOn: false, stampOn: false, stamp: "new", logoOn: false,
        accent: "#C8A24B", background: "#0E1118", text: "#FFFFFF", logoBackground: "white", transaction: "sale", photoIndex: 0, labelText: "De vânzare", overtitleText: "Ofertă exclusivă", title: listing.title, locationText: listing.location,
        priceText: "128.500 €", oldPriceOn: false, oldPriceText: "", viewingDateOn: false, viewingDate: "", viewingTimeOn: false, viewingTime: "14:00",
      },
      templates: [{ id: "classic", label: "Clasic" }, { id: "split", label: "Split" }, { id: "editorial", label: "Editorial" }, { id: "spotlight", label: "Spotlight" }, { id: "collage", label: "Colaj" }, { id: "mosaic", label: "Mozaic" }],
      formats: [{ id: "square", label: "Pătrat (Feed)", width: 1080, height: 1080 }, { id: "story", label: "Story / Reel", width: 1080, height: 1920 }, { id: "landscape", label: "Landscape", width: 1200, height: 628 }, { id: "post", label: "Postare", width: 1080, height: 1350 }],
      stamps: [{ id: "new", label: "Nou" }, { id: "exclusive", label: "Exclusiv" }, { id: "reduced", label: "Preț redus" }, { id: "reserved", label: "Rezervat" }, { id: "sold", label: "Vândut" }, { id: "zero", label: "Comision 0%" }],
      options: [
        { key: "labelOn", label: "Etichetă", help: null, disabled: false }, { key: "overtitleOn", label: "Supratitlu", help: null, disabled: false }, { key: "locationOn", label: "Locație", help: null, disabled: false },
        { key: "priceOn", label: "Preț", help: null, disabled: false }, { key: "detailsOn", label: "Detalii (camere / mp / etaj)", help: null, disabled: false },
        { key: "agentOn", label: "Bloc agent", help: "Numele, poza mică și telefonul agentului responsabil.", disabled: false }, { key: "bigPhotoOn", label: "Poza mea (mare)", help: "Adaugă o poză în Setări → Profil", disabled: true },
        { key: "stampOn", label: "Ștampilă", help: null, disabled: false }, { key: "logoOn", label: "Logo agenție", help: "Adaugă un logo în Setări → Branding", disabled: true },
      ],
      transactions: [],
      empty: urls.length === 0 ? "Adaugă cel puțin o fotografie pentru a crea posterul." : null,
    },
  };
}

export function sampleGoogle(photoId: string | null): PromoGoogle {
  return {
    title: "Google",
    text: "Apare pe profilul agenției, în Search și Maps.",
    profile: "Agenția Exemplu · Strada Exemplu 1, București",
    reason: null,
    state: "Nepostat încă",
    stateNote: null,
    postedLine: null,
    url: null,
    posted: false,
    draft: { text: "Apartament 3 camere de vânzare în Parcul Teilor, București\n\n• Etaj 4 din 8\n• Suprafață utilă 78 m²\n\nPreț: 128.500 €\n\nProgramează o vizionare sau vezi toate fotografiile pe pagina ofertei.", cta: "learn_more", imageId: photoId },
    max: 1500,
    ctas: [{ id: "learn_more", label: "Află mai multe", hint: "Deschide pagina publică a ofertei." }, { id: "call", label: "Sună acum", hint: "Sună la numărul din profilul Google al agenției." }],
    actions: { publish: "Postează pe Google", confirm: "Publică pe Google", warning: "Nimic nu pleacă până nu apeși „Publică pe Google”.", remove: null, removeQuestion: "Ștergi postarea de pe Google?" },
  };
}
