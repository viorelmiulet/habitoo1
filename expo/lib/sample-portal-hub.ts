// Made-up answers for the portal screens in sample-data mode (screenshots and checks without an account).
// No real portal, agency or person is named here; nothing is activated, scheduled, published or withdrawn.
import type { GetMobilePropertyPortalsOutput } from "./api.gen";
import type { BulkActivity, BulkState, HubDetail, HubList, HubRow, Republish } from "./portal-hub";

export const SAMPLE_NOTE = "În modul de exemplu nu se schimbă nimic.";

const row = (id: string, name: string, stateLabel: string, stateTone: HubRow["stateTone"], kind: HubRow["kind"], hint: string | null): HubRow => ({ id, name, logos: [], stateLabel, stateTone, kind, hint });

const ROWS: HubRow[] = [
  row("exemplu-unu", "Portal Exemplu Unu", "Activ", "good", "direct", null),
  row("exemplu-doi", "Portal Exemplu Doi", "Neactivat", "quiet", "direct", "Se activează pe loc"),
  row("exemplu-trei", "Portal Exemplu Trei", "Neactivat", "quiet", "confirmation", "Cu confirmarea portalului"),
  row("exemplu-patru", "Portal Exemplu Patru", "Solicitat", "waiting", "notice", "Cu cerere către portal"),
  row("exemplu-cinci", "Portal Exemplu Cinci", "Refuzat", "bad", "confirmation", "Cu confirmarea portalului"),
  row("exemplu-sase", "Portal Exemplu Șase", "Neactivat", "quiet", "site", "Se configurează pe site"),
  row("exemplu-sapte", "Portal Exemplu Șapte", "Eroare", "bad", "site", null),
];

export function samplePortalList(): HubList {
  return { intro: "Portalurile cu activare directă se activează de aici. Cheile, parolele și conectarea conturilor se fac pe site.", portals: ROWS };
}

const action = (id: HubDetail["actions"][number]["id"], label: string, over: Partial<HubDetail["actions"][number]> = {}): HubDetail["actions"][number] => ({ id, label, style: "primary", question: null, questionDetail: null, confirmLabel: null, needsConsent: false, disabled: null, ...over });
const empty = { blocks: [], steps: [], rules: [], consent: null, missing: [], figures: null, actions: [], links: [] };

export function samplePortalDetail(id: string): HubDetail {
  const base = ROWS.find((item) => item.id === id) ?? ROWS[1]!;
  if (base.id === "exemplu-trei") {
    return {
      ...base, ...empty,
      blocks: [{ title: `Ai nevoie de un cont verificat pe ${base.name}`, text: "Îți faci contul acolo, accepți Termenii lor și ceri verificarea firmei. Folosește același CUI ca în Habitoo.\n\nCUI în Habitoo: RO00000000", tone: "plain" }],
      rules: [{ label: "Anunțuri", text: "Cel mult 50 de anunțuri active pentru un cont nou." }, { label: "București", text: "Sectorul este obligatoriu." }],
      consent: `Am cont de agenție pe ${base.name}, am cerut verificarea firmei și sunt de acord ca Habitoo să trimită acolo anunțurile pe care le aleg.`,
      actions: [action("request", "Cere activarea", { needsConsent: true })],
      links: [{ label: `Creează cont pe ${base.name}`, url: "https://www.exemplu.ro/cont" }],
    };
  }
  if (base.id === "exemplu-patru") {
    return {
      ...base, ...empty,
      blocks: [{ title: null, text: `Când soliciți activarea, trimitem datele agenției către ${base.name}, care te contactează pentru condițiile comerciale. Anunțurile tale apar pe portal după ce ${base.name} confirmă și echipa Habitoo aprobă activarea.`, tone: "plain" }],
      actions: [action("request", "Cerere trimisă", { disabled: "Cerere trimisă" })],
    };
  }
  if (base.id === "exemplu-cinci") {
    return {
      ...base, ...empty,
      blocks: [
        { title: `${base.name} nu a confirmat contul`, text: "Motivul primit: CUI-ul din cont nu este același cu cel din Habitoo.", tone: "bad" },
        { title: null, text: "Corectează datele, apoi trimite din nou cererea. Nu s-a trimis niciun anunț.", tone: "plain" },
      ],
      consent: `Am cont de agenție pe ${base.name}, am cerut verificarea firmei și sunt de acord ca Habitoo să trimită acolo anunțurile pe care le aleg.`,
      actions: [action("request", "Cere din nou activarea", { needsConsent: true })],
      links: [{ label: "Datele firmei", url: "https://www.exemplu.ro/setari" }],
    };
  }
  if (base.kind === "site") {
    return {
      ...base, ...empty,
      blocks: [{ title: null, text: "Portalul primește anunțurile cu cheia contului tău de agenție.", tone: "plain" }, { title: null, text: "Acest portal se configurează pe site: acolo introduci datele de acces sau conectezi contul.", tone: "plain" }],
      missing: base.id === "exemplu-sase" ? ["Cheie API", "ID agenție"] : ["Conectarea contului"],
      links: [{ label: "Deschide pe site", url: "https://www.exemplu.ro/portaluri" }],
    };
  }
  const activated = base.stateTone === "good";
  return {
    ...base, ...empty,
    blocks: [{ title: null, text: "Portalul preia singur anunțurile pe care le bifezi. Nu cere cheie și nu are cont de conectat.", tone: "plain" }],
    actions: activated
      ? [action("deactivate", "Dezactivează", { style: "danger", question: "Dezactivezi portalul pentru agenție?", questionDetail: "Agenția nu va mai putea publica pe acest portal, iar trimiterile reale către el se opresc. Dezactivarea nu retrage automat anunțurile publicate.", confirmLabel: "Dezactivează" })]
      : [action("activate", "Activează portalul")],
  };
}

type Card = GetMobilePropertyPortalsOutput["portals"][number];
const card = (id: string, name: string, over: Partial<Card>): Card => ({ id, name, logos: [], selected: false, state: "not_selected", stateLabel: "Nepublicat", stateTone: "inactive", configured: true, error: null, warning: null, publicUrl: null, missing: [], scheduled: false, lock: null, slots: null, schedule: null, canSchedule: false, canManageSchedule: false, resend: null, ...over });

export function samplePropertyPortals(): GetMobilePropertyPortalsOutput {
  return {
    extras: [],
    blocked: null,
    missing: null,
    scheduling: { button: "Publicare programată", note: "Ora României. Cel puțin 5 minute de acum, cel mult 90 de zile.", save: "Programează", change: "Schimbă ora", publishNow: "Publică acum", cancel: "Anulează programarea", date: "2027-01-03", time: "08:00", minDate: "2027-01-02", maxDate: "2027-04-02" },
    storiaRenew: { label: "Prelungire automată", value: true, note: "Implicit: setarea agenției (dezactivată)", reset: "Revino la setarea agenției" },
    portals: [
      card("exemplu-unu", "Portal Exemplu Unu", { selected: true, state: "published", stateLabel: "Publicat", stateTone: "published" }),
      card("exemplu-doi", "Portal Exemplu Doi", { scheduled: true, lock: "Publicare programată: 03.01.2027, 08:00.", schedule: { at: "2027-01-03T06:00:00.000Z", label: "Programat: 03.01.2027, 08:00", date: "2027-01-03", time: "08:00" }, canManageSchedule: true }),
      card("exemplu-trei", "Portal Exemplu Trei", { canSchedule: true }),
      card("exemplu-patru", "Portal Exemplu Patru", { selected: true, state: "error", stateLabel: "Refuzat", stateTone: "error", error: "Portalul a refuzat anunțul: lipsește suprafața utilă.", resend: "Retrimite" }),
    ],
  };
}

export function sampleBulkState(count: number, enabled: boolean): BulkState {
  const verb = enabled ? "se publică" : "se retrag";
  const done = enabled ? "publicate" : "retrase";
  return {
    title: enabled ? "Publică pe portaluri" : "Retrage de pe portaluri",
    description: `Alege portalurile pentru cele ${count} anunțuri selectate.`,
    portals: [
      { id: "exemplu-unu", name: "Portal Exemplu Unu", logos: [], selectable: true, change: Math.max(1, count - 1), line: `${Math.max(1, count - 1)} ${verb} · 1 sunt deja ${done}`, ineligible: null, slots: enabled ? `Locuri: 8 → ${8 + Math.max(1, count - 1)} din 20` : `Locuri: 8 → ${Math.max(0, 8 - Math.max(1, count - 1))} din 20`, exceeded: null, promotion: enabled },
      { id: "exemplu-doi", name: "Portal Exemplu Doi", logos: [], selectable: true, change: count, line: `${count} ${verb}`, ineligible: enabled ? "1 nu este eligibil și se omite: fără fotografii" : null, slots: null, exceeded: null, promotion: false },
      { id: "exemplu-sase", name: "Portal Exemplu Șase", logos: [], selectable: false, change: 0, line: "Neconfigurat", ineligible: null, slots: null, exceeded: null, promotion: false },
    ],
    blocked: null,
    warning: enabled ? null : "Retragerea scoate anunțul de pe portal. Dacă îl publici din nou, poate primi un anunț nou pe portal, cu alt link.",
    promoteLabel: "și promovează",
  };
}

export function sampleBulkActivity(enabled: boolean, finished: boolean): BulkActivity {
  const word = enabled ? "publicate" : "retrase";
  return {
    latest: "2027-01-02T10:05:00.000Z",
    active: !finished,
    note: finished ? null : "Rulează în fundal. Poți continua să lucrezi.",
    actions: [
      {
        enabled,
        title: finished ? (enabled ? "Publicare terminată" : "Retragere terminată") : enabled ? "Publicare pe portaluri" : "Retragere de pe portaluri",
        line: finished ? `3 din 3 ${word}` : `2 din 3 ${word}`,
        active: !finished,
        total: 3,
        finished: finished ? 3 : 2,
        failed: 1,
        portals: [
          { id: "exemplu-doi", line: `Portal Exemplu Doi: 2 ${word}, 1 eșuat`, bad: true, reasons: ["1 eșuat: Portalul nu a răspuns la timp."] },
          { id: "exemplu-unu", line: `Portal Exemplu Unu: 2 ${word}, 1 sărit`, bad: false, reasons: [enabled ? "1 sărit: Era deja publicat." : "1 sărit: Era deja retras."] },
        ],
      },
    ],
    listings: [
      { id: "s1", title: "HB-1003 · Casă cu grădină", lines: [{ portal: "Portal Exemplu Doi", text: "Portal Exemplu Doi: eșuat – Portalul nu a răspuns la timp.", tone: "bad" }, { portal: "Portal Exemplu Unu", text: `Portal Exemplu Unu: ${enabled ? "publicat" : "retras"}`, tone: "good" }] },
      { id: "s2", title: "HB-1002 · Garsonieră centrală", lines: [{ portal: "Portal Exemplu Unu", text: `Portal Exemplu Unu: sărit – ${enabled ? "Era deja publicat." : "Era deja retras."}`, tone: "quiet" }, { portal: "Portal Exemplu Doi", text: `Portal Exemplu Doi: ${enabled ? "publicat" : "retras"}`, tone: "good" }] },
      { id: "s3", title: "HB-1001 · Apartament 3 camere", lines: [{ portal: "Portal Exemplu Unu", text: `Portal Exemplu Unu: ${enabled ? "publicat" : "retras"}`, tone: "good" }, { portal: "Portal Exemplu Doi", text: finished ? `Portal Exemplu Doi: ${enabled ? "publicat" : "retras"}` : "Portal Exemplu Doi: în așteptare", tone: finished ? "good" : "waiting" }] },
    ],
  };
}

export function sampleRepublish(scope: "mine" | "all", running: boolean): Republish {
  const all = scope === "all";
  return {
    title: "Republică anunțurile",
    description: "Retrimite pe portaluri anunțurile deja publicate, cu datele actuale, și reîncearcă o dată anunțurile selectate a căror publicare a fost respinsă. Nu retrage și nu folosește promovări plătite.",
    feeds: "Portalurile cu feed preiau automat modificările, nu e nevoie de republicare.",
    scope,
    scopes: [{ id: "mine", label: "Anunțurile mele" }, { id: "all", label: "Toate anunțurile agenției" }],
    summary: `${all ? 46 : 12} anunțuri pe 2 portaluri vor fi republicate`,
    developments: null,
    lines: [{ id: "exemplu-unu", name: "Portal Exemplu Unu", value: all ? "28 de anunțuri" : "8 anunțuri" }, { id: "exemplu-patru", name: "Portal Exemplu Patru", value: all ? "18 anunțuri + 3 reîncercat" : "4 anunțuri + 1 reîncercat" }],
    blocked: running ? "O republicare rulează deja pentru agenție." : null,
    canStart: !running,
    startLabel: "Republică",
    activeBatchId: running ? "lot-exemplu" : null,
    batch: running
      ? {
          id: "lot-exemplu", done: false, title: "Republicare în curs…", stalled: null,
          summary: "7 reușite · 1 erori · 1 deja în curs · 3 în așteptare (din 12)", developments: null,
          sections: [{ title: "Erori", bad: true, lines: ["HB-1003 · Portal Exemplu Patru: Lipsește suprafața utilă."] }, { title: "Deja în curs de sincronizare", bad: false, lines: ["HB-1002 · Portal Exemplu Unu: Se sincronizează deja; sărit."] }],
          canStop: null, again: null,
        }
      : null,
  };
}
