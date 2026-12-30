// Răspunsul inventat pentru ecranul „Publicare” al aplicației de telefon, făcut cu regulile reale ale serverului
// (`mobilePortalRows`): aceleași stări, texte și logo-uri ca pentru un anunț adevărat. Rulat de shoot.py.
import { mobilePortalRows, mobilePortalRules } from "@/lib/mobile-portals";
import type { PropertyPortalCell } from "@/lib/portals.functions";
import { portalDisplayName } from "@/lib/portals/registry";

const cell = (portalId: string, over: Partial<PropertyPortalCell> = {}): PropertyPortalCell => ({
  portalId,
  portalName: portalDisplayName(portalId as never),
  logo: "",
  availability: "available",
  selected: false,
  configured: true,
  listingStatus: "none",
  state: "not_selected",
  pushSupported: true,
  lastSyncAt: null,
  lastError: null,
  mediaWarning: null,
  externalId: null,
  publicUrl: null,
  publicWarning: null,
  offerLinks: [],
  olxLinks: [],
  promotionFlag: false,
  promoted: false,
  missingRequirements: [],
  unconfirmedUpdate: false,
  ...over,
});
const live = (portalId: string) => cell(portalId, { selected: true, state: "published", listingStatus: "published", publicUrl: "https://example.com/anunt-exemplu" });
const cells = [live("storia"), live("imobiliare_ro"), live("homezz"), cell("zup", { selected: true, state: "syncing", listingStatus: "pending" }), live("romimo"), cell("imopedia"), cell("lacheie")];
const origin = process.argv[2] ?? "http://localhost:8080";
console.log(JSON.stringify({ extras: [], portals: mobilePortalRows(cells, mobilePortalRules(), origin), blocked: null, missing: null }));
