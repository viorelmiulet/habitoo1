// Made-up cards, lists and answers for the administrator's SA1 screens in the sample-data mode (`lovable-sample-data=2`):
// checks and screenshots without an account. Nothing here is real, nothing is sent anywhere, and an action changes only
// these values.
import type { Page } from "./platform-admin";
import type { AgencyAct, AgencyActRequest, AgencyCard, AgencyStateRow, AuditPeriod, AuditRow, DeletedKind, DeletedRow, DeletionJob, DeletionPlan, Qa, QaAct, QaRequest, UserAct, UserActRequest, UserCard } from "./platform-control";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const PAGE = 30;
const page = <T,>(rows: T[], offset: number, empty: Page<T>["empty"]): Page<T> => ({ rows: rows.slice(offset, offset + PAGE), next: offset + PAGE < rows.length ? offset + PAGE : null, empty });
const has = (text: string, search: string | undefined) => !search?.trim() || text.toLowerCase().includes(search.trim().toLowerCase());
const ask = (question: string, warning: string | null, confirm: string, busy: string) => ({ question, warning, confirm, busy });
const SITE = "https://example.com";
const AGENCY = "Agenția Exemplu";
const PEOPLE = ["Ana Exemplu", "Dan Probă", "Mara Test", "Paul Model", "Ioana Marin", "Vlad Stoica"];

/* Fișa agenției */
const agencyState = { archived: false, hidden: false, ai: true, credits: 50, name: AGENCY, phone: "0722 000 111" };

function agencyCard(agencyId: string): AgencyCard {
  const s = agencyState;
  return {
    id: agencyId,
    name: s.name,
    marks: s.ai ? ["AI"] : [],
    team: { note: "4 membri", members: PEOPLE.slice(0, 4).map((name, i) => ({ id: id(2000 + i), name, role: i === 0 ? "Admin agenție" : "Agent", state: i === 3 ? { label: "Inactiv", tone: "quiet" } : { label: "Activ", tone: "good" } })) },
    portals: {
      note: "Doar starea conexiunii; datele de acces nu sunt afișate.",
      rows: [
        { name: "Portal Exemplu Unu", state: { label: "Conectat", tone: "good" } },
        { name: "Portal Exemplu Doi", state: { label: "Eroare", tone: "bad" } },
        { name: "Portal Exemplu Trei", state: { label: "Deconectat", tone: "quiet" } },
      ],
    },
    activity: [
      { label: "organization.plan_changed", when: "28 dec. 2026, 10:15" },
      { label: "organization.subscription_set", when: "14 dec. 2026, 09:02" },
      { label: "user.activated", when: "2 dec. 2026, 16:40" },
    ],
    switches: [
      {
        id: "public",
        label: "Ascunde din lista publică",
        detail: "Agențiile active sau în probă apar automat în lista agențiilor partenere (doar nume și logo).",
        on: s.hidden,
        ask: s.hidden ? ask(`Afișezi din nou „${s.name}”?`, "Agenția va reapărea dacă este activă sau în probă.", "Nu mai ascunde", "Se salvează…") : ask(`Ascunzi „${s.name}” din lista publică?`, "Numele și logo-ul agenției nu vor mai apărea în lista agențiilor partenere.", "Ascunde", "Se salvează…"),
      },
      {
        id: "ai",
        label: "Funcții AI activate",
        detail: "Când e activat, toți agenții agenției pot folosi funcțiile AI. Managerii nu pot schimba această setare.",
        on: s.ai,
        ask: s.ai ? ask("Dezactivezi funcțiile AI?", `Funcțiile AI vor fi blocate pentru toți utilizatorii din ${s.name}.`, "Dezactivează", "Se salvează…") : ask("Activezi funcțiile AI?", `Toți agenții din ${s.name} vor putea folosi funcțiile AI.`, "Activează", "Se salvează…"),
      },
    ],
    credits: { label: "Credite AI bonus (lunar, peste plan)", usage: "Luna aceasta: 112/350 credite folosite.", value: s.credits, max: 1_000_000, save: "Salvează", busy: "Se salvează…" },
    actions: [
      { id: "no_term", label: "Fără termen (nelimitat)", danger: false, ask: ask(`Lași agenția „${s.name}” fără termen?`, "Agenția rămâne cu acces nelimitat, fără dată de expirare.", "Salvează", "Se salvează…"), refusal: null },
      s.archived
        ? { id: "unarchive", label: "Reactivează", danger: false, ask: ask(`Reactivezi agenția „${s.name}”?`, "Agenția reapare în liste, iar membrii ei pot intra din nou în aplicație.", "Reactivează agenția", "Se reactivează…"), refusal: null }
        : {
            id: "archive",
            label: "Arhivează",
            danger: true,
            ask: ask(`Arhivezi „${s.name}”?`, "Datele agenției (proprietăți, utilizatori, lead-uri) NU se șterg. Agenția dispare din listele normale și membrii ei nu mai pot accesa aplicația până la reactivare.", "Arhivează agenția", "Se arhivează…"),
            refusal: null,
          },
    ],
    form: {
      title: `Editează datele — ${s.name}`,
      note: "Fiecare modificare se înregistrează în jurnalul de audit.",
      sections: [
        { title: "Identitate", fields: [field("name", "Nume", s.name), field("legal_name", "Denumire legală", "EXEMPLU IMOBILIARE SRL"), field("cui", "CUI", "12345678", "RO12345678"), field("trade_registry_number", "Nr. Reg. Com.", "J40/100/2020")] },
        { title: "Contact", fields: [field("email", "Email", "contact@example.com", null, "email"), field("phone", "Telefon", s.phone, null, "phone"), field("city", "Oraș", "București"), field("postal_code", "Cod poștal", "010101", "6 cifre")] },
        { title: "Prezentare", fields: [field("material_phone", "Telefon", "", null, "phone"), field("material_email", "Email", "", null, "email"), field("material_website", "Website", "", "https://…"), field("material_address", "Adresă", "Str. Exemplului nr. 1")] },
      ],
      save: "Salvează",
      busy: "Se salvează…",
    },
    deletion: { label: "Șterge agenția", refusal: null },
    demo: null,
    site: [{ label: "Deschide agenția pe site", note: "Pe site rămân importul de proprietăți din fișier, conexiunea IMMOFLUX (cere tokenul API al agenției) și schimbarea logo-ului.", url: `${SITE}/superadmin/agencies/${agencyId}` }],
  };
}

function field(key: string, label: string, value: string, hint: string | null = null, kind = "text", choices: { value: string; label: string }[] = []) {
  return { key, label, value, hint, kind, max: 200, choices };
}

export const samplePlatformAgencyCard = (agencyId: string): AgencyCard => agencyCard(agencyId);

export function samplePlatformAgencyAct(input: AgencyActRequest): AgencyAct {
  const s = agencyState;
  let message = "Datele agenției au fost salvate.";
  if (input.action === "archive") [s.archived, message] = [true, "Agenția a fost arhivată."];
  else if (input.action === "unarchive") [s.archived, message] = [false, "Agenția a fost reactivată."];
  else if (input.action === "hide_public") [s.hidden, message] = [true, "Agenția a fost ascunsă din lista publică."];
  else if (input.action === "show_public") [s.hidden, message] = [false, "Agenția nu mai este ascunsă din lista publică."];
  else if (input.action === "ai_on") [s.ai, message] = [true, "Funcțiile AI au fost activate pentru agenție."];
  else if (input.action === "ai_off") [s.ai, message] = [false, "Funcțiile AI au fost dezactivate pentru agenție."];
  else if (input.action === "credits") [s.credits, message] = [input.credits ?? s.credits, "Creditele bonus au fost salvate."];
  else if (input.action === "no_term") message = "Agenția rămâne fără termen (acces nelimitat).";
  else if (input.action === "edit") {
    s.name = input.values?.["name"]?.trim() || s.name;
    s.phone = input.values?.["phone"] ?? s.phone;
  }
  return { done: true, message, warnings: [], card: agencyCard(input.id) };
}

/* Fișa utilizatorului */
const userState = { hidden: false, access: "none" as "none" | "pending" | "live", name: "Dan Probă", phone: "0722 000 222" };

function userCard(userId: string): UserCard {
  const s = userState;
  const self = userId === id(900);
  const name = self ? "Sorin Admin" : s.name;
  const agency = self ? "Fără agenție" : AGENCY;
  const note = "Mută tot ce este asignat utilizatorului (proprietăți, lead-uri, activități, cereri, contacte, obiective) către un coleg din aceeași agenție. Nu se șterge nimeni.";
  return {
    user: {
      id: userId,
      name,
      email: self ? "sorin@example.com" : "dan@example.com",
      role: self ? "Superadmin" : "Agent",
      agency,
      lastSignIn: "Ultima intrare: 30 dec. 2026, 08:15",
      state: { label: "Activ", tone: "good" },
      toggle: self ? null : { active: false, label: "Dezactivează", ask: ask(`Dezactivezi contul „${name}” (${agency})?`, "Utilizatorul nu mai poate intra în cont până la reactivare.", "Dezactivează contul", "Se dezactivează…") },
    },
    agencyId: self ? null : id(1000),
    sections: [
      { title: "Profil", lines: [{ label: "Nume", value: name }, { label: "Email", value: self ? "sorin@example.com" : "dan@example.com" }, { label: "Telefon", value: self ? "—" : s.phone }, { label: "Funcție", value: self ? "—" : "Agent imobiliar" }] },
      { title: "Agenție și rol", lines: [{ label: "Agenție", value: agency }, { label: "Rol", value: self ? "Superadmin" : "Agent" }] },
      { title: "Securitate", lines: [{ label: "Ultima autentificare", value: "30 dec. 2026, 08:15" }, { label: "Stare cont", value: "Activ" }, { label: "Cont creat", value: "4 mar. 2026" }] },
    ],
    figures: [{ label: "Proprietăți asignate", value: self ? "0" : "18" }],
    switches: [{ id: "profile", label: "Ascunde profilul public", detail: "Numele și poza agentului nu apar pe site; pe oferte apare agenția.", on: s.hidden, ask: null }],
    access: self
      ? null
      : {
          note: "Utilizatorul trebuie să aprobe explicit. Accesul durează 24 de ore de la aprobare, iar cererea expiră în 48 de ore dacă nu primește răspuns.",
          state: s.access === "pending" ? "Cerere trimisă, în așteptarea acordului utilizatorului." : s.access === "live" ? "Acces aprobat de utilizator până la 3 ian. 2027, 10:00." : null,
          request:
            s.access === "none"
              ? { ...ask(`Ceri acces temporar la contul „${name}” (${agency})?`, null, "Trimite cererea", "Se trimite…"), label: "Acces temporar", reasonLabel: "Motivul accesului", reasonHint: "Minim 10 caractere. Motivul este vizibil utilizatorului și rămâne în jurnalul de audit.", reasonMin: 10, reasonMax: 500 }
              : null,
          site: s.access === "live" ? { label: "Intră în cont pe site", note: "Intrarea în contul utilizatorului se face pe site, unde banda de sus arată tot timpul în contul cui lucrezi.", url: `${SITE}/superadmin/users/${userId}` } : null,
        },
    reassign: self
      ? null
      : { label: "Mută proprietățile", note, empty: "Agenția nu are alt membru care să preia datele.", colleagues: ["Ana Exemplu", "Mara Test", "Paul Model"].map((colleague, i) => ({ id: id(2100 + i), name: colleague, ask: ask(`Muți tot ce are asignat „${name}” către „${colleague}”?`, note, "Realocă", "Se realocă…") })) },
    form: {
      title: "Editează contul",
      note: "Modificările se aplică imediat și se înregistrează în jurnalul de audit.",
      sections: [
        { title: "Cont", fields: [field("full_name", "Nume complet", name), field("email", "Email", self ? "sorin@example.com" : "dan@example.com", "Schimbarea emailului actualizează și datele de autentificare.", "email"), field("phone", "Telefon", self ? "" : s.phone, null, "phone"), field("job_title", "Funcție", self ? "" : "Agent imobiliar")] },
        ...(self
          ? []
          : [
              {
                title: "Agenție și rol",
                fields: [
                  field("role", "Rol", "agent", null, "choice", [{ value: "agent", label: "Agent" }, { value: "agency_admin", label: "Admin agenție" }]),
                  field("organizationId", "Agenție", id(1000), "Mutarea nu duce cu ea datele asignate — realocă-le înainte, în agenția veche.", "choice", [{ value: "none", label: "Fără agenție" }, { value: id(1000), label: AGENCY }, { value: id(1001), label: "Sud Demo Imobiliare" }, { value: id(1002), label: "Vest Test Residence" }]),
                ],
              },
            ]),
      ],
      save: "Salvează",
      busy: "Se salvează…",
    },
    deletion: { label: "Șterge utilizatorul", refusal: self ? "Un cont de superadmin nu poate fi șters." : null },
    site: [{ label: "Deschide contul pe site", note: "Poza de profil se schimbă pe site, din „Editează”.", url: `${SITE}/superadmin/users/${userId}` }],
  };
}

export const samplePlatformUser = (userId: string): UserCard => userCard(userId);

export function samplePlatformUserAct(input: UserActRequest): UserAct {
  const s = userState;
  let message = "Contul a fost actualizat.";
  if (input.action === "hide_profile") [s.hidden, message] = [true, "Profilul public a fost ascuns."];
  else if (input.action === "show_profile") [s.hidden, message] = [false, "Profilul public este din nou vizibil."];
  else if (input.action === "access") [s.access, message] = ["pending", "Cererea a fost trimisă. Utilizatorul o vede în aplicație."];
  else if (input.action === "reassign") message = "Realocare finalizată: 18 proprietăți, 7 lead-uri, 12 activități.";
  else {
    s.name = input.values?.["full_name"]?.trim() || s.name;
    s.phone = input.values?.["phone"] ?? s.phone;
  }
  return { done: true, message, card: userCard(input.id) };
}

/* Ștergere */
export function samplePlatformDeletion(kind: "user" | "organization", targetId: string): DeletionPlan {
  const user = kind === "user";
  const name = user ? userState.name : agencyState.name;
  return {
    kind,
    id: targetId,
    title: `${user ? "Șterge utilizatorul" : "Șterge agenția"} ${name}`,
    subtitle: user ? `${AGENCY} · Agent` : "Se șterg membrii agenției și conturile lor, conexiunile la portaluri, cheile, documentele și setările.",
    chips: user ? ["18 proprietăți", "7 lead-uri", "23 contacte", "12 activități"] : ["4 membri", "41 proprietăți", "19 lead-uri", "3 conexiuni portal"],
    refusal: null,
    hasData: true,
    question: "Ce faci cu proprietățile și lead-urile?",
    choices: [
      { value: "reassign", label: "Realocă altui utilizator", lines: [] },
      { value: "delete", label: "Șterge definitiv datele", lines: [`Se șterg ${user ? 18 : 41} proprietăți cu pozele lor (${user ? 214 : 502}), ${user ? 7 : 19} lead-uri și istoricul lor.`, "Portal Exemplu Unu: se retrag întâi 6", "Portal Exemplu Doi: se retrag întâi 4"] },
    ],
    destinationLabel: "Utilizatorul care preia datele",
    destinations: [
      ...(user ? [{ agency: AGENCY, users: [{ id: id(2100), name: "Ana Exemplu", note: null }, { id: id(2101), name: "Mara Test", note: null }] }] : []),
      { agency: "Sud Demo Imobiliare", users: [{ id: id(2200), name: "Ioana Marin", note: `Datele se mută în agenția Sud Demo Imobiliare. Anunțurile de pe portaluri ale agenției ${AGENCY} se retrag (10).` }, { id: id(2201), name: "Vlad Stoica", note: `Datele se mută în agenția Sud Demo Imobiliare. Anunțurile de pe portaluri ale agenției ${AGENCY} se retrag (10).` }] },
    ],
    lastMember: null,
    warning: "Acțiunea nu poate fi anulată.",
    confirm: {
      delete: ask(`Ștergi definitiv ${user ? "utilizatorul" : "agenția"} „${name}”?`, "Acțiunea nu poate fi anulată.", user ? "Șterge definitiv" : "Șterge agenția", "Se pornește…"),
      reassign: ask(`Realoci datele și ștergi definitiv ${user ? "utilizatorul" : "agenția"} „${name}”?`, "Acțiunea nu poate fi anulată.", user ? "Șterge definitiv" : "Realocă și șterge agenția", "Se pornește…"),
    },
  };
}

let jobReads = 0;
export function samplePlatformDeletionStart(): { jobId: string; message: string } {
  jobReads = 0;
  return { jobId: id(7000), message: "Ștergerea a pornit și rulează în fundal." };
}
/** A job that advances at every read and ends on the fourth; `?done` in checks is not needed. */
export function samplePlatformDeletionJob(jobId: string): DeletionJob {
  jobReads += 1;
  const done = Math.min(18, jobReads * 6);
  const finished = done >= 18;
  return {
    id: jobId,
    title: `Ștergere: ${userState.name}`,
    note: "Operația rulează în fundal; poți închide ecranul. Rezultatul apare în Jurnal audit.",
    state: finished ? { label: "Finalizat", tone: "good" } : { label: "În curs", tone: "waiting" },
    line: `${done} din 18 proprietăți · ${Math.min(10, jobReads * 4)} retrase`,
    progress: Math.round((done / 18) * 100),
    running: !finished,
    errors: [],
    manualTitle: "Retragere manuală necesară:",
    manual: finished ? [{ label: "HB-1042 · Portal Exemplu Doi", url: `${SITE}/anunt/1042` }] : [],
    done: finished ? `${userState.name} a fost șters definitiv.` : null,
  };
}

/* Stare agenții */
const NAMES = ["Agenția Exemplu", "Sud Demo Imobiliare", "Vest Test Residence", "Est Model Estate", "Nord Proba Estate", "Casa Exemplu Imobiliare", "Atelier Test Homes", "Centru Probă Imobiliare"];
const stateRows: AgencyStateRow[] = Array.from({ length: 38 }, (_, i) => {
  const kind = i % 5;
  return {
    id: id(1000 + i),
    name: i < NAMES.length ? (NAMES[i] ?? "") : `${NAMES[i % NAMES.length]} ${Math.floor(i / NAMES.length) + 1}`,
    state: kind === 3 ? { label: "Suspendată", tone: "bad" } : kind === 1 ? { label: "În probă", tone: "waiting" } : { label: "Activă", tone: "good" },
    place: `${["București", "Cluj-Napoca", "Iași", "Timișoara"][i % 4]} · creată la ${4 + (i % 20)} mar. 2026`,
    plan: `Plan ${["Pro", "Basic", "Unlimited", "Basic", "Solo"][kind]}`,
    seats: kind === 2 ? `${6 + i} · fără limită` : `${1 + (i % 5)}/${[10, 5, 0, 5, 1][kind]} locuri`,
    subscription: kind === 3 ? "Expirat la 12 dec. 2026" : kind === 1 ? "Perioadă de probă până la 20 ian. 2027 · 18 zile rămase" : "Abonament până la 14 iun. 2027 · 163 de zile rămase",
    trial: kind === 1 ? "Perioadă de probă" : null,
    changes: i % 3 === 0 ? "2 schimbări" : i % 3 === 1 ? "1 schimbare" : "0 schimbări",
    history:
      i % 3 === 2
        ? []
        : [
            { id: `h-${i}-1`, when: "28 dec. 2026, 10:15", label: "Plan schimbat: Basic → Pro", detail: null, by: "de Sorin Admin" },
            ...(i % 3 === 0 ? [{ id: `h-${i}-2`, when: "14 dec. 2026, 09:02", label: "Abonament setat", detail: "termen 12 luni · expiră la 14 dec. 2027", by: "de Sistem" }] : []),
          ],
  };
});
export const SAMPLE_STATE_TOTALS = [{ label: "Active", value: "23" }, { label: "În probă", value: "8" }, { label: "Expiră curând / în grație", value: "3" }, { label: "Suspendate sau expirate", value: "7" }];
export function samplePlatformAgencyStates(input: { search?: string; offset?: number }) {
  return { ...page(stateRows.filter((row) => has(`${row.name} ${row.place}`, input.search)), input.offset ?? 0, { title: "Nicio agenție găsită", description: "Schimbă textul căutat." }), totals: SAMPLE_STATE_TOTALS, historyEmpty: "Nicio schimbare înregistrată încă pentru această agenție." };
}

/* Jurnal audit */
const ACTIONS = ["organization.plan_changed", "user.deactivated", "organization.subscription_set", "user.profile_updated", "account.deletion_started", "organization.archived", "qa.reset", "user.public_profile_hidden"];
const auditRows: (AuditRow & { age: number })[] = Array.from({ length: 74 }, (_, i) => ({
  id: `log-${i}`,
  action: ACTIONS[i % ACTIONS.length] ?? "",
  entity: `${(ACTIONS[i % ACTIONS.length] ?? "").startsWith("user") ? "profiles" : "organizations"} · ${String(1000 + i * 37).padStart(8, "0")}`,
  actor: i % 7 === 6 ? "Sistem" : "Sorin Admin",
  agency: i % 9 === 8 ? "—" : (NAMES[i % NAMES.length] ?? ""),
  when: `${i < 6 ? "2 ian. 2027" : i < 30 ? `${31 - Math.floor(i / 5)} dec. 2026` : `${28 - (i % 20)} nov. 2026`}, ${String(8 + (i % 10)).padStart(2, "0")}:${String((i * 7) % 60).padStart(2, "0")}`,
  age: i < 6 ? 0 : i < 30 ? 5 : 40,
}));
export function samplePlatformAudit(input: { search?: string; period?: AuditPeriod; agencyId?: string; offset?: number }) {
  const limit = input.period === "today" ? 0 : input.period === "week" ? 7 : input.period === "month" ? 30 : Infinity;
  const rows = auditRows.filter((row) => row.age <= limit && has(`${row.action} ${row.entity}`, input.search) && (!input.agencyId || row.agency === AGENCY)).map(({ age: _age, ...row }) => row);
  return { ...page(rows, input.offset ?? 0, { title: "Niciun eveniment înregistrat", description: "Schimbă căutarea sau perioada." }), agency: input.agencyId ? AGENCY : null };
}

/* Elemente șterse */
let deletedProperties: DeletedRow[] = Array.from({ length: 34 }, (_, i) => {
  const agency = NAMES[i % NAMES.length] ?? "";
  const title = `${["Apartament 2 camere", "Garsonieră", "Casă individuală", "Teren intravilan"][i % 4]}, zona Exemplu ${i + 1}`;
  return {
    id: id(5000 + i),
    title: `HB-${2100 + i} · ${title}`,
    lines: [{ label: "Agenție", value: agency }, { label: "Șters de", value: PEOPLE[i % PEOPLE.length] ?? "—" }, { label: "Status anterior", value: i % 3 === 0 ? "Ciornă" : "Activ" }],
    when: `Șters pe ${30 - (i % 25)} dec. 2026, ${String(9 + (i % 9)).padStart(2, "0")}:20`,
    restore: ask(`Restabilești anunțul HB-${2100 + i} („${title}”, ${agency})?`, "Anunțul revine la statusul de dinainte, dar NU se republică automat pe portaluri.", "Restabilește", "Se restabilește…"),
  };
});
let deletedLeads: DeletedRow[] = Array.from({ length: 9 }, (_, i) => {
  const agency = NAMES[i % NAMES.length] ?? "";
  const name = `Client Exemplu ${i + 1}`;
  return {
    id: id(6000 + i),
    title: name,
    lines: [{ label: "Agenție", value: agency }, { label: "Proprietate", value: i % 2 ? `HB-${2000 + i} Apartament 3 camere` : "—" }, { label: "Etapa anterioară", value: i % 2 ? "Vizionare" : "Nou" }, { label: "Șters de", value: PEOPLE[i % PEOPLE.length] ?? "—" }],
    when: `Șters pe ${29 - i} dec. 2026, 11:05`,
    restore: ask(`Restabilești lead-ul ${name} (${agency})?`, "Lead-ul revine în etapa de dinainte și redevine vizibil în agenție.", "Restabilește", "Se restabilește…"),
  };
});
export function samplePlatformDeleted(input: { kind?: DeletedKind; search?: string; offset?: number }) {
  const leads = input.kind === "leads";
  const rows = (leads ? deletedLeads : deletedProperties).filter((row) => has(`${row.title} ${row.lines[0]?.value ?? ""}`, input.search));
  return {
    ...page(rows, input.offset ?? 0, leads ? { title: "Niciun lead șters", description: "Lead-urile șterse apar aici." } : { title: "Niciun anunț șters", description: "Anunțurile șterse apar aici." }),
    searchLabel: leads ? "Caută după client sau agenție" : "Caută după referință sau agenție",
    note: "Doar administratorul platformei poate restabili.",
  };
}
export function samplePlatformDeletedRestore(kind: DeletedKind, rowId: string): { done: boolean; message: string } {
  if (kind === "leads") deletedLeads = deletedLeads.filter((row) => row.id !== rowId);
  else deletedProperties = deletedProperties.filter((row) => row.id !== rowId);
  return { done: true, message: kind === "leads" ? "Lead-ul a fost restabilit." : "Anunțul a fost restabilit." };
}

/* Date de test */
let qaGone = false;
export function samplePlatformQa(): Qa {
  const name = "Agenția QA Demo";
  return {
    agency: qaGone ? null : { name, marks: ["DEMO / QA", "Activă", "plan pro"], lines: [{ label: "Creată la", value: "1 nov. 2026, 10:00" }, { label: "Ultimul seed", value: "28 dec. 2026, 09:30 · versiune 3" }] },
    empty: qaGone ? { title: "Nu există încă o agenție QA", description: "Agenția QA se creează și se populează de pe site, unde parolele conturilor demo se arată o singură dată." } : null,
    figures: qaGone
      ? []
      : [
          { label: "Utilizatori", value: "4 din 10 permiși" },
          { label: "Contacte", value: "60" },
          { label: "Proprietăți", value: "40 · 160 fotografii" },
          { label: "Cereri", value: "25" },
          { label: "Lead-uri", value: "45 · 130 evenimente în istoric" },
          { label: "Activități", value: "80" },
          { label: "Evenimente viitoare", value: "12" },
          { label: "Obiective · Notificări", value: "4 · 18" },
        ],
    accounts: qaGone ? [] : [["Admin Demo", "admin@demo.example · Manager", "Admin agenție"], ["Agent Demo Unu", "agent1@demo.example · Agent", "Agent"], ["Agent Demo Doi", "agent2@demo.example · Agent", "Agent"], ["Agent Demo Trei", "agent3@demo.example", "Agent"]].map(([n, detail, role]) => ({ name: n ?? "", detail: detail ?? "", role: role ?? "" })),
    accountsNote: "Conturi reale create prin autentificarea existentă (email confirmat automat). Se autentifică din pagina de login obișnuită.",
    actions: qaGone
      ? []
      : [
          {
            id: "reset",
            label: "Resetare date demo",
            danger: false,
            typed: null,
            ask: ask("Resetezi datele demo?", `Toate contactele, proprietățile, fotografiile, cererile, lead-urile, activitățile, obiectivele și notificările agenției ${name} vor fi șterse și regenerate de la zero. Conturile demo și parolele lor rămân neschimbate. Agențiile reale nu sunt afectate.`, "Da, resetează", "Se resetează…"),
            refusal: null,
          },
          {
            id: "purge",
            label: "Curăță agenția QA",
            danger: true,
            typed: "ȘTERGE",
            ask: ask("Ștergi complet agenția QA?", `Agenția ${name}, toate datele ei, fișierele din stocare și cele 4 conturi demo vor fi eliminate definitiv. Operațiunea este refuzată pentru orice agenție care nu are marcajul DEMO / QA. Scrie ȘTERGE pentru a confirma.`, "Șterge definitiv", "Se șterge…"),
            refusal: null,
          },
        ],
    site: [{ label: "Populare și parole, pe site", note: "„Populează date demo” și „Regenerează parolele” arată parolele conturilor demo o singură dată; ele nu se afișează în aplicație.", url: `${SITE}/superadmin/qa` }],
  };
}
export function samplePlatformQaAct(input: QaRequest): QaAct {
  if (input.action === "purge") qaGone = true;
  return { done: true, message: input.action === "purge" ? "Agenția „Agenția QA Demo” a fost ștearsă (4 conturi demo eliminate)." : "Datele demo au fost resetate și repopulate.", note: null, qa: samplePlatformQa() };
}
