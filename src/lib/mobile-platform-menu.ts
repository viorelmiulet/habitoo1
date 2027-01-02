// SA4 — meniul SuperAdmin de pe site, intrare cu intrare, și unde se află fiecare unealtă în aplicația de telefon.
// Fără importuri: fișierul este citit de testul care compară meniul (`superadminNav` din AppSidebar.tsx) și paginile
// `superadmin.*` cu zona administratorului de pe telefon (`expo/lib/platform.ts`).
//
// O unealtă nouă pe site trebuie să apară aici: fie cu ecranul ei de pe telefon, fie ca excepție, cu motivul scris.
// Testul pică dacă lipsește din amândouă.

/** Adresa de pe site (cu `#ancora` unde meniul are una) → ecranul din aplicația de telefon. `home` este Acasă a administratorului. */
export const PLATFORM_MENU_ON_PHONE: Record<string, { label: string; screen: string } | { label: string; home: true }> = {
  "/superadmin": { label: "Acasă platformă", home: true },
  "/superadmin/agencies#cereri-inscriere": { label: "Cereri de înscriere", screen: "/platform/registrations" },
  "/superadmin/cereri-abonament": { label: "Cereri abonament", screen: "/platform/subscriptions" },
  "/superadmin/agencies": { label: "Agenții", screen: "/platform/agencies" },
  "/superadmin/stare-agentii": { label: "Stare agenții", screen: "/platform/states" },
  "/superadmin/users": { label: "Utilizatori", screen: "/platform/users" },
  "/superadmin/support": { label: "Tichete", screen: "/platform/tickets" },
  "/superadmin/portals": { label: "Portaluri", screen: "/platform/portal-tools/agencies" },
  "/superadmin/portaluri-feed": { label: "Portaluri cu feed", screen: "/platform/portal-tools/feed" },
  "/superadmin/portaluri-api": { label: "Portaluri API", screen: "/platform/portal-tools/api" },
  "/superadmin/setari-portaluri": { label: "Setări portaluri", screen: "/platform/portal-tools/settings" },
  "/superadmin/portal-logs": { label: "Jurnal portaluri", screen: "/platform/portal-tools/logs" },
  "/superadmin/importuri-immoflux": { label: "Importuri IMMOFLUX", screen: "/platform/portal-tools/immoflux" },
  "/superadmin/mail": { label: "Email", screen: "/platform/comm-tools/mail" },
  "/superadmin/campanii-email": { label: "Campanii email", screen: "/platform/comm-tools/outreach" },
  "/superadmin/comunicari": { label: "Newsletter", screen: "/platform/comm-tools/newsletter" },
  "/superadmin/reclame": { label: "Reclame", screen: "/platform/system-tools/ads" },
  "/superadmin/blog": { label: "Blog", screen: "/platform/comm-tools/blog" },
  "/superadmin/noutati": { label: "Noutăți", screen: "/platform/comm-tools/news" },
  "/superadmin/muzica": { label: "Muzică video", screen: "/platform/system-tools/music" },
  "/superadmin/ai-features": { label: "Funcții AI", screen: "/platform/system-tools/ai" },
  "/superadmin/nomenclator": { label: "Nomenclator localități", screen: "/platform/system-tools/nomenclature" },
  "/superadmin/qa": { label: "Date de test", screen: "/platform/qa" },
  "/superadmin/audit": { label: "Jurnal audit", screen: "/platform/audit" },
  "/superadmin/deleted": { label: "Elemente șterse", screen: "/platform/deleted" },
  // Pagină fără intrare în meniu: se deschide din Acasă platformă.
  "/superadmin/statistici": { label: "Statistici", screen: "/platform/stats" },
};

/** Uneltele care rămân numai pe site, fiecare cu motivul ei. */
export const PLATFORM_MENU_EXCEPTIONS: Record<string, string> = {
  "/app/acp/date-piata": "„Date piață” este o filă a ACP, nu o unealtă din meniul SuperAdmin: tabele late, importuri din fișiere și colectări plătite, care se lucrează pe calculator.",
};

/** Părți ale unei pagini de pe site care pe telefon au pictograma lor, ca să nu rămână ascunse într-un alt ecran. */
export const PLATFORM_PHONE_EXTRAS: Record<string, { label: string; screen: string; from: string }> = {
  "platform-portals": { label: "Activări portaluri", screen: "/platform/portals", from: "/superadmin/portals" },
  "platform-deletion-requests": { label: "Cereri ștergere", screen: "/platform/system-tools/deletion-requests", from: "/superadmin/users" },
  "platform-calculator": { label: "Tarife calculator", screen: "/platform/system-tools/calculator", from: "/superadmin/noutati" },
};
