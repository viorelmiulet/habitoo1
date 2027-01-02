// Made-up answers for the property record's actions in sample-data mode (store screenshots and checks without an account).
// No real person, agency or portal name appears here.
import type { OfferDraft, OfferKind, OwnerReports, PropertyActions } from "./property-actions";
import type { GetMobilePropertyAgentsOutput, GetMobilePropertyArchiveOutput, GetMobilePropertyPortalStatsOutput, ListMobilePropertyDocumentsOutput } from "./api.gen";

export const samplePropertyActions: PropertyActions = {
  offer: { reason: null },
  collaborator: { reason: null },
  clone: true,
  archive: { can: true, archived: false },
  remove: {
    can: true,
    question: "Ștergi anunțul?",
    text: "Anunțul va fi retras de pe toate portalurile și nu va mai fi vizibil în agenție. Doar administratorul platformei îl poate restabili.",
    confirm: "Șterge anunțul",
  },
  agent: { name: "Agent Exemplu", canChange: true },
  documents: 2,
  ownerReport: true,
  promotion: true,
};

const CHANNELS = { whatsapp: "WhatsApp", email: "Email", sms: "SMS", copy: "Distribuie linkul" } as const;
const LINK = "https://www.exemplu.ro/oferta/apartament-3-camere";

export function samplePropertyOffer(kind: OfferKind, q?: string): OfferDraft {
  const client = kind === "client";
  const message = client
    ? `Bună ziua!\n\nVă trimit oferta despre care am vorbit:\nApartament 3 camere decomandat\n${LINK}\n\nAgent Exemplu\nAgenția Exemplu`
    : `Bună!\n\nÎți trimit oferta pentru clientul tău:\nApartament 3 camere decomandat\n128.000 €\n\n${LINK}`;
  const people = client
    ? [
        { key: "c1", name: "Client Exemplu Unu", detail: "Contact", phone: "0700000001", email: "client.unu@exemplu.ro", contactId: "00000000-0000-4000-8000-0000000000c1", leadId: null, agentId: null, message },
        { key: "l1", name: "Client Exemplu Doi", detail: "Lead", phone: "0700000002", email: null, contactId: null, leadId: "00000000-0000-4000-8000-0000000000d1", agentId: null, message },
      ]
    : [{ key: "a1", name: "Colaborator Exemplu", detail: "Agenția Parteneră Exemplu", phone: "0700000003", email: null, contactId: null, leadId: null, agentId: "00000000-0000-4000-8000-0000000000a1", message }];
  return {
    title: "Apartament 3 camere decomandat",
    reason: null,
    note: null,
    needsLink: false,
    code: client ? null : "0".repeat(48),
    link: LINK,
    message,
    handoff: "După ce trimiți mesajul, confirmă aici pentru a salva activitatea.",
    channels: (client ? (["whatsapp", "email", "sms", "copy"] as const) : (["whatsapp", "sms", "copy"] as const)).map((id) => ({ id, label: CHANNELS[id] })),
    recipients: q && q.trim().length >= 2 ? people : [],
  };
}

export const samplePropertyArchive: GetMobilePropertyArchiveOutput = {
  archived: false,
  canArchive: true,
  title: "Apartament 3 camere decomandat · HB-0001",
  note: "La arhivare, anunțul se retrage automat de pe: Portal Exemplu. Proprietatea nu va mai apărea în lista de proprietăți, în căutare sau în matching. Fotografiile, documentele, lead-urile legate și istoricul rămân intacte, iar oricând o poți readuce în circulație din filtrul „Arată și arhivate”.",
  blocked: null,
  blockers: [{ id: "portal-exemplu", name: "Portal Exemplu", status: "Activ", blocks: false }],
};

export const samplePropertyAgents: GetMobilePropertyAgentsOutput = {
  current: { id: "a0", name: "Agent Exemplu" },
  agents: [
    { id: "00000000-0000-4000-8000-0000000000b1", name: "Coleg Exemplu Unu" },
    { id: "00000000-0000-4000-8000-0000000000b2", name: "Coleg Exemplu Doi" },
  ],
  label: "Noul agent responsabil",
  note: "Anunțurile mutate se actualizează acum pe portalurile active, cu noul agent drept contact. Portalurile pe feed preiau schimbarea la următoarea citire.",
  confirm: "Confirmă mutarea",
};

export const samplePropertyDocuments: ListMobilePropertyDocumentsOutput = {
  documents: [
    { id: "d1", name: "Extras de carte funciară.pdf", detail: "412.6 KB · 12 dec. 2026, 10:24" },
    { id: "d2", name: "Document-2026-12-18-1530.jpg", detail: "1.8 MB · 18 dec. 2026, 15:30" },
  ],
  emptyTitle: "Niciun document",
  emptyNote: "Încarcă contracte, acte sau alte fișiere.",
};

const figures = (views: number, contacts: number, favorites: number) => [
  { label: "Vizualizări", value: views },
  { label: "Contacte", value: contacts },
  { label: "Favorite", value: favorites },
];
export const samplePropertyStats: GetMobilePropertyPortalStatsOutput = {
  period: "Ultimele 30 de zile",
  empty: "Nicio statistică momentan.",
  portals: [
    { id: "p1", name: "Portal Exemplu Unu", figures: figures(342, 9, 14) },
    { id: "p2", name: "Portal Exemplu Doi", figures: figures(118, 3, 5) },
  ],
};

export const sampleOwnerReports: OwnerReports = {
  allowed: true,
  hasOwner: true,
  enabled: true,
  title: "Raport lunar pentru proprietar",
  note: "Raport pentru luna încheiată. Tu îl revizuiești și decizi dacă îl trimiți.",
  generate: "Generează raport · luna încheiată",
  empty: "Niciun raport încă.",
  reports: [
    { id: "r2", period: "1 dec. 2026 – 31 dec. 2026", statusLabel: "Ciornă", tone: "info", detail: null, problem: null, preview: "În decembrie anunțul a avut 342 de vizualizări și 9 contacte. Au avut loc două vizionări.", hasPdf: true, canSend: true },
    { id: "r1", period: "1 nov. 2026 – 30 nov. 2026", statusLabel: "Trimis", tone: "success", detail: "trimis 3 dec. 2026, 09:12 pe email", problem: null, preview: null, hasPdf: true, canSend: false },
  ],
};
