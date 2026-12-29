// Made-up platform administrator, requests and figures for the sample-data mode (`lovable-sample-data=2`): checks and
// screenshots without an account. Nothing here is real, nothing is sent anywhere, and a decision changes only this list.
import type { Profile } from "./data";
import type { PlatformDecision, PlatformHome, PlatformRegistration, PlatformRegistrationDecision, PlatformRegistrations, PlatformSubscriptionDecision, PlatformSubscriptionRow, PlatformSubscriptions } from "./platform";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

export const samplePlatformProfile: Profile = { userId: id(900), name: "Sorin Admin", email: "sorin@example.com", agencyName: "Agenția Exemplu", isAdmin: true, isPlatformAdmin: true, hasAgency: true };

const page = (path: string) => `https://example.com${path}`;
export const samplePlatformHome = (): PlatformHome => ({
  registrations: registrations.filter((r) => r.approve).length,
  subscriptions: subscriptions.filter((r) => r.pending).length,
  tickets: 5,
  links: { agencies: page("/superadmin/agencies"), users: page("/superadmin/users"), tickets: page("/superadmin/support"), portals: page("/superadmin/portals"), stats: page("/superadmin/statistici"), web: page("/superadmin") },
});

const registration = (n: number, agencyName: string, legal: string, person: string, anaf: PlatformRegistration["anaf"], asked: string): PlatformRegistration => ({
  id: id(910 + n),
  agencyName,
  statusLabel: "În așteptare",
  statusTone: "waiting",
  resolved: null,
  anaf,
  contact: { name: person, phone: `07220009${String(n).padStart(2, "0")}`, email: `${person.split(" ")[0]?.toLowerCase() ?? "contact"}@example.com` },
  sections: [
    { title: "Cerere", lines: [{ label: "Persoană de contact", value: person }, { label: "Email", value: `${person.split(" ")[0]?.toLowerCase() ?? "contact"}@example.com` }, { label: "Telefon", value: `07220009${String(n).padStart(2, "0")}` }, { label: "Plan cerut", value: n === 2 ? "Solo" : "Pro" }, { label: "Termen cerut", value: "Perioadă de probă (90 de zile)" }, { label: "Data cererii", value: asked }] },
    { title: "Firmă", lines: [{ label: "Denumire legală", value: legal }, { label: "CIF", value: `RO1234567${n}` }, { label: "Plătitor de TVA", value: "Da" }, { label: "Nr. Registrul Comerțului", value: `J40/10${n}/2020` }, { label: "Sediul social", value: `Str. Exemplului nr. ${n}, București, Sector 1` }] },
    { title: "Cont", lines: [{ label: "Email de logare", value: `${person.split(" ")[0]?.toLowerCase() ?? "contact"}@example.com` }, { label: "Metodă de înregistrare", value: n === 3 ? "Google" : "Email și parolă" }] },
  ],
  approve: { question: `Aprobi cererea agenției „${agencyName}”?`, warning: anaf.tone === "waiting" ? "Firma apare inactivă fiscal la ANAF. Agenția se creează, iar solicitantul primește emailul de confirmare." : "Agenția se creează, iar solicitantul primește emailul de confirmare.", confirm: "Aprobă cererea", busy: "Se aprobă…" },
  reject: { question: `Respingi cererea agenției „${agencyName}”?`, warning: null, confirm: "Respinge cererea", busy: "Se respinge…", reasonLabel: "Motivul respingerii (opțional)", reasonRequired: false, reasonMax: 1000 },
});

let registrations: PlatformRegistration[] = [
  registration(1, "Casa Exemplu Imobiliare", "CASA EXEMPLU IMOBILIARE SRL", "Ioana Marin", { label: "Activă la ANAF", detail: "Verificată la 28 dec. 2026", tone: "good" }, "28 dec. 2026"),
  registration(2, "Nord Proba Estate", "NORD PROBA ESTATE SRL", "Vlad Stoica", { label: "Inactivă fiscal din 3 mar. 2025", detail: "Verificată la 27 dec. 2026", tone: "waiting" }, "27 dec. 2026"),
  registration(3, "Atelier Test Homes", "ATELIER TEST HOMES SRL", "Carmen Dinu", { label: "Neverificată la ANAF", detail: null, tone: "quiet" }, "24 dec. 2026"),
];

export function samplePlatformRegistrations(): PlatformRegistrations {
  return {
    requests: registrations
      .filter((r) => r.approve)
      .map((r) => ({
        id: r.id,
        agencyName: r.agencyName,
        company: `${r.sections[1]?.lines[0]?.value ?? ""} · CIF ${r.sections[1]?.lines[1]?.value ?? ""} · Reg. Com. ${r.sections[1]?.lines[3]?.value ?? ""}`,
        contact: r.contact.name,
        requested: `Cerută pe ${r.sections[0]?.lines[5]?.value ?? ""}`,
        anaf: r.anaf.detail ? `ANAF: ${r.anaf.label.replace(" la ANAF", "").replace(" fiscal", "")} · ${r.anaf.detail.toLowerCase()}` : null,
        anafWarning: r.anaf.tone === "waiting",
      })),
    empty: { title: "Nicio cerere de înscriere", description: "Cererile noi ale agențiilor apar aici, cele mai noi primele." },
  };
}

export function samplePlatformRegistration(requestId: string): PlatformRegistration {
  const found = registrations.find((r) => r.id === requestId);
  if (!found) throw new Error("Cererea nu a fost găsită.");
  return found;
}

export function samplePlatformRegistrationDecide(requestId: string, decision: PlatformDecision, reason: string): PlatformRegistrationDecision {
  const before = samplePlatformRegistration(requestId);
  // A second decision on the same request changes nothing, as the CRM answers.
  if (!before.approve) return { done: false, message: `Cererea a fost deja ${before.statusTone === "good" ? "aprobată" : "respinsă"} de ${samplePlatformProfile.name} pe 29 dec. 2026. Nu s-a schimbat nimic acum.`, request: before };
  const approved = decision === "approve";
  const after: PlatformRegistration = {
    ...before,
    statusLabel: approved ? "Aprobată" : "Respinsă",
    statusTone: approved ? "good" : "bad",
    resolved: `${approved ? "Aprobată" : "Respinsă"} de ${samplePlatformProfile.name} pe 29 dec. 2026.${!approved && reason.trim() ? ` Motiv: ${reason.trim()}` : ""}`,
    approve: null,
    reject: null,
  };
  registrations = registrations.map((r) => (r.id === requestId ? after : r));
  return { done: true, message: approved ? "Cererea a fost aprobată. Agenția a fost creată, iar solicitantul a primit emailul de confirmare." : "Cererea a fost respinsă.", request: after };
}

const subscription = (n: number, agencyName: string, asked: string, price: string, current: string, who: string, note: string | null, status: "pending" | "approved" | "rejected" = "pending"): PlatformSubscriptionRow => ({
  id: id(930 + n),
  agencyName,
  requestedPlan: asked,
  price,
  currentPlan: current,
  requester: who,
  note,
  pending: status === "pending",
  statusLabel: status === "pending" ? "În așteptare" : status === "approved" ? "Activat" : "Respins",
  statusTone: status === "pending" ? "waiting" : status === "approved" ? "good" : "bad",
  resolved: status === "pending" ? null : status === "approved" ? "Activat pe 20 dec. 2026." : "Respins pe 18 dec. 2026. Motiv: Plata nu a fost primită.",
  approve: status === "pending" ? { question: `Activezi abonamentul ${asked} pentru „${agencyName}”?`, warning: "Începe pe 29 dec. 2026 și expiră pe 29 dec. 2027. Alte date se pot alege doar pe site.", confirm: "Activează abonamentul", busy: "Se activează…" } : null,
  reject: status === "pending" ? { question: `Respingi cererea de abonament a agenției „${agencyName}”?`, warning: null, confirm: "Respinge cererea", busy: "Se respinge…", reasonLabel: "Motivul respingerii", reasonRequired: true, reasonMax: 1000 } : null,
});

let subscriptions: PlatformSubscriptionRow[] = [
  subscription(1, "Agenția Exemplu", "Pro · anual", "Preț de probă pe an", "Basic · expiră pe 5 ian. 2027", "Ana Exemplu · 28 dec. 2026, 10:12", "Trecem la zece conturi din ianuarie."),
  subscription(2, "Sud Demo Imobiliare", "Basic · lunar", "Preț de probă pe lună", "Solo · expiră pe 2 ian. 2027", "Dan Probă · 27 dec. 2026, 16:40", null),
  subscription(3, "Vest Test Residence", "Unlimited · anual", "Preț de probă pe an", "Pro · expiră pe 20 dec. 2027", "Mara Test · 19 dec. 2026, 09:05", null, "approved"),
  subscription(4, "Est Model Estate", "Pro · lunar", "Preț de probă pe lună", "Basic", "Paul Model · 17 dec. 2026, 12:30", null, "rejected"),
];

export function samplePlatformSubscriptions(): PlatformSubscriptions {
  return {
    requests: [...subscriptions.filter((r) => r.pending), ...subscriptions.filter((r) => !r.pending)],
    pending: subscriptions.filter((r) => r.pending).length,
    empty: { title: "Nicio cerere în așteptare", description: "Cererile de abonament ale agențiilor apar aici când sunt trimise." },
    emptyAll: { title: "Nicio cerere de abonament", description: "Nicio agenție nu a trimis încă o cerere." },
  };
}

export function samplePlatformSubscriptionDecide(requestId: string, decision: PlatformDecision, reason: string): PlatformSubscriptionDecision {
  const before = subscriptions.find((r) => r.id === requestId);
  if (!before) throw new Error("Cererea nu a fost găsită.");
  if (!before.pending) return { done: false, message: `Cererea a fost deja ${before.statusTone === "good" ? "activată" : "respinsă"}. Nu s-a schimbat nimic acum.`, request: before };
  const approved = decision === "approve";
  const after: PlatformSubscriptionRow = {
    ...before,
    pending: false,
    statusLabel: approved ? "Activat" : "Respins",
    statusTone: approved ? "good" : "bad",
    resolved: approved ? "Activat pe 29 dec. 2026." : `Respins pe 29 dec. 2026. Motiv: ${reason.trim()}`,
    approve: null,
    reject: null,
  };
  subscriptions = subscriptions.map((r) => (r.id === requestId ? after : r));
  return { done: true, message: approved ? "Abonamentul a fost activat până pe 29 dec. 2027." : "Cererea a fost respinsă.", request: after };
}
