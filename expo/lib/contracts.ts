// Contracte pe telefon: regulile ecranelor (filtre, texte, ce se poate apăsa). Pur, fără rețea.
// Datele vin de la server gata calculate cu regulile site-ului; aici stau doar cuvintele și starea ecranului.
// CNP-ul, seria și numărul actului nu ajung pe telefon; adresa PDF-ului și linkurile de semnare se țin doar pe ecran.
import type { GetMobileContractOutput, ListMobileContractsOutput, SendMobileContractForSignatureOutput } from "./api.gen";
import type { OwnerProblem, OwnerProblemKind } from "./owner-listings";

export type ContractSummary = ListMobileContractsOutput["contracts"][number];
export type ContractChoice = ListMobileContractsOutput["kinds"][number];
export type ContractList = ListMobileContractsOutput;
export type ContractDetail = GetMobileContractOutput;
export type ContractParty = ContractDetail["parties"][number];
export type ContractTextRow = ContractDetail["text"][number];
export type ContractLink = SendMobileContractForSignatureOutput["links"][number];

export interface ContractFilters {
  q: string;
  status: string | null;
  kind: string | null;
}
export const NO_CONTRACT_FILTERS: ContractFilters = { q: "", status: null, kind: null };

/** How many filters narrow the list; the search text is not one of them. */
export const activeContractFilters = (filters: ContractFilters) => (filters.status ? 1 : 0) + (filters.kind ? 1 : 0);
export const clearContractFilters = (filters: ContractFilters): ContractFilters => ({ ...filters, status: null, kind: null });
export const contractsNarrowed = (filters: ContractFilters) => activeContractFilters(filters) > 0 || filters.q.trim() !== "";

/** The types added after the first release that this version knows; only then does the CRM list them among the filters. */
export const CONTRACT_KNOWS: string[] = ["reservation"];

/** What the server is asked for: only what is set. */
export function contractFilterInput(filters: ContractFilters): { q?: string; status?: string; kind?: string } {
  const q = filters.q.trim();
  return { ...(q ? { q } : {}), ...(filters.status ? { status: filters.status } : {}), ...(filters.kind ? { kind: filters.kind } : {}) };
}

export function filtersLabel(active: number): string {
  return active === 0 ? "Filtre" : active === 1 ? "Filtre, un filtru activ" : `Filtre, ${active} filtre active`;
}

/** „Contract de închiriere” → „Închiriere”, for a pill; other names stay whole. */
export function shortKind(label: string): string {
  const rest = /^Contract de (.+)$/.exec(label.trim())?.[1];
  return rest ? rest.charAt(0).toLocaleUpperCase("ro-RO") + rest.slice(1) : label;
}

const MONTHS = ["ian", "feb", "mar", "apr", "mai", "iun", "iul", "aug", "sep", "oct", "nov", "dec"];
const two = (n: number) => String(n).padStart(2, "0");
const de = (count: number) => (count % 100 === 0 || count % 100 >= 20 ? "de " : "");

/** „20 dec”, with the year when it is not this one. Empty for a date that cannot be read. */
export function contractDate(iso: string | null | undefined, now: Date): string {
  const at = iso ? new Date(iso) : null;
  if (!at || Number.isNaN(at.getTime())) return "";
  return `${at.getDate()} ${MONTHS[at.getMonth()]}${at.getFullYear() === now.getFullYear() ? "" : ` ${at.getFullYear()}`}`;
}

/** „20 dec, 10:05”. */
export function contractDateTime(iso: string | null | undefined, now: Date): string {
  const day = contractDate(iso, now);
  if (!day || !iso) return "";
  const at = new Date(iso);
  return `${day}, ${two(at.getHours())}:${two(at.getMinutes())}`;
}

/** „1 din 2 semnături”, „o semnătură din una” never: with one party it reads „Nesemnat” / „Semnat”. */
export function contractSignatures(signed: number, total: number): string {
  if (total <= 0) return "Fără semnatari";
  if (total === 1) return signed >= 1 ? "Semnat" : "Nesemnat";
  return `${signed} din ${total} ${de(total)}semnături`;
}

/** The second line of a card: type, client, property — only what the contract has. */
export function contractCardLine(contract: Pick<ContractSummary, "kindLabel" | "clientName" | "propertyTitle">): string {
  return [contract.kindLabel, contract.clientName, contract.propertyTitle].filter(Boolean).join(" · ");
}

export function contractsTotal(count: number, truncated: boolean): string {
  if (count === 0) return "Niciun contract";
  if (truncated) return `Primele ${count} ${de(count)}contracte`;
  return count === 1 ? "Un contract" : `${count} ${de(count)}contracte`;
}
export const CONTRACTS_TRUNCATED_NOTE = "Lista arată cele mai noi contracte. Caută după titlu sau alege un filtru ca să ajungi la cele mai vechi.";

export type ContractTone = "good" | "waiting" | "info" | "bad" | "quiet";
/** The colour of a status dot. A tone this build does not know reads as quiet. */
export function contractTone(tone: string): ContractTone {
  return tone === "success" ? "good" : tone === "warning" ? "waiting" : tone === "info" ? "info" : tone === "danger" ? "bad" : "quiet";
}
export const partyTone = (state: string): ContractTone => (state === "signed" ? "good" : state === "link" ? "waiting" : "quiet");

/** „1.450,5”: punct la mii, virgulă la zecimale. */
function money(value: number): string {
  const [whole = "0", part] = String(Math.round(value * 100) / 100).split(".");
  return `${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ".")}${part ? `,${part}` : ""}`;
}

/** The rows of the details card, in the order of the site's page; only what the contract has. */
export function contractFacts(contract: ContractDetail, now: Date): { label: string; value: string }[] {
  const rows: ({ label: string; value: string } | null)[] = [
    { label: "Tip", value: contract.kindLabel },
    contract.number ? { label: "Număr", value: contract.number } : null,
    contract.language ? { label: "Limbi", value: contract.language.label } : null,
    contract.clientName ? { label: "Client", value: contract.clientName } : null,
    contract.price !== null ? { label: "Preț", value: [money(contract.price), contract.currency].filter(Boolean).join(" ") } : null,
    contract.commission?.trim() ? { label: "Comision", value: contract.commission.trim() } : null,
    contract.durationDays !== null && contract.durationDays > 0 ? { label: "Durată", value: contract.durationDays === 1 ? "o zi" : `${contract.durationDays} ${de(contract.durationDays)}zile` } : null,
    { label: "Creat", value: contractDateTime(contract.createdAt, now) },
    contract.sentAt ? { label: "Trimis la semnat", value: contractDateTime(contract.sentAt, now) } : null,
    contract.signedAt ? { label: "Semnat complet", value: contractDateTime(contract.signedAt, now) } : null,
    { label: "Semnături", value: contractSignatures(contract.partiesSigned, contract.partiesTotal) },
  ];
  return rows.filter((row): row is { label: string; value: string } => row !== null && row.value !== "");
}

/** What a party's row says under the name: when it signed, or until when its link works. */
export function partyNote(party: Pick<ContractParty, "state" | "signedAt" | "linkExpiresAt">, now: Date): string | null {
  if (party.state === "signed") return party.signedAt ? `Semnat la ${contractDateTime(party.signedAt, now)}` : null;
  if (party.state === "link" && party.linkExpiresAt) return `Link valabil până la ${contractDateTime(party.linkExpiresAt, now)}`;
  return null;
}

/* ----- Traducerea (contract bilingv): textele paginii de pe site ----- */

export const TRANSLATION_CHECK = "Am verificat traducerea";
export const TRANSLATION_LOCKED_NOTE = "După trimiterea la semnat, textul și traducerea nu mai pot fi schimbate.";

export function translationNote(translation: NonNullable<ContractDetail["translation"]>, now: Date): string {
  if (translation.verified) return `Verificată de ${translation.verifiedByName ?? "agent"}${translation.verifiedAt ? ` la ${contractDateTime(translation.verifiedAt, now)}` : ""}.`;
  if (!translation.locked) return "Citește traducerea și bifează. Fără bifă, contractul nu poate fi trimis la semnat. Orice schimbare a textului sau a traducerii o anulează.";
  return "Traducerea nu a fost verificată.";
}

/** „Română, cu traducerea în engleză sub fiecare paragraf.” */
export function bilingualTextNote(language: ContractDetail["language"]): string | null {
  if (!language) return null;
  return language.name ? `Română, cu traducerea în ${language.name.toLocaleLowerCase("ro-RO")} sub fiecare paragraf.` : "Română, cu traducerea sub fiecare paragraf.";
}

/* ----- Trimiterea la semnat ----- */

export const SEND_LABEL = "Trimite la semnat";
export const SEND_PICK_NOTE = "Bifează părțile care primesc link de semnare.";
export const LINKS_TITLE = "Linkuri de semnare";
export const LINKS_NOTE = "Valabile 7 zile, o singură dată. Se văd doar acum: după ce închizi ecranul nu mai pot fi afișate, dar poți crea altele.";

/** The parties ticked now that can still receive a link: a reload can take one away. */
export const sendSelection = (contract: ContractDetail, selected: readonly string[]) =>
  contract.parties.filter((party) => party.canSend && selected.includes(party.id)).map((party) => party.id);

export interface SendState {
  /** The button is on screen: some party can still receive a link. */
  visible: boolean;
  disabled: boolean;
  /** Why it cannot be pressed, in the site's words when the server says why. */
  note: string | null;
  alert: boolean;
}
export function sendState(contract: ContractDetail, selected: readonly string[], sending: boolean): SendState {
  if (!contract.send.possible) return { visible: false, disabled: true, note: null, alert: false };
  if (contract.send.refusal) return { visible: true, disabled: true, note: contract.send.refusal, alert: true };
  const chosen = sendSelection(contract, selected).length;
  return { visible: true, disabled: sending || chosen === 0, note: chosen === 0 ? SEND_PICK_NOTE : null, alert: false };
}

export const linkNote = (link: Pick<ContractLink, "email">) => (link.email ? `Trimis pe email la ${link.email}` : "Fără email — trimite manual");
/** What goes into the share sheet for one signer: the title and the link, nothing else. */
export const linkShareText = (title: string, link: Pick<ContractLink, "url">) => `${title}\n${link.url}`;

/* ----- „Semnează pe loc” (MB5): clientul semnează pe telefonul agentului ----- */

export const SIGN_HERE_LABEL = "Semnează pe loc";
export const HANDOVER_NOTE = "Citește documentul, semnează cu degetul și bifează acordul. La semnarea pe loc linkul nu se trimite pe email.";
export const HANDOVER_OPEN = "Deschide documentul";
export const HANDOVER_OPENING = "Se pregătește documentul…";
export const HANDBACK_TITLE = "Dă telefonul înapoi agentului";
export const HANDBACK_NOTE = "Agentul verifică dacă semnătura a fost înregistrată.";
export const HANDBACK_DONE = "Am primit telefonul";
export const SIGN_HERE_FAILED = "Pagina de semnare nu a putut fi deschisă. Încearcă din nou.";

/** The button is drawn only when the server says this party can sign now; an older server sends nothing, so no button. */
export const canSignHere = (contract: Pick<ContractDetail, "send">, party: Pick<ContractParty, "canSignHere">) => party.canSignHere === true && !contract.send.refusal;
export const handoverTitle = (party: Pick<ContractParty, "fullName">) => `Dă telefonul lui ${party.fullName}`;
export const handoverRole = (party: Pick<ContractParty, "roleLabel">) => `Semnează în calitate de ${party.roleLabel.toLowerCase()}`;

/** What the agent is told once the phone is back, from the contract as the server now has it. */
export function signHereOutcome(contract: Pick<ContractDetail, "parties"> | null, partyId: string): { signed: boolean; message: string } {
  const party = contract?.parties.find((p) => p.id === partyId);
  if (!party) return { signed: false, message: "Reîncarcă contractul ca să vezi cine a semnat." };
  if (party.state !== "signed") return { signed: false, message: `${party.fullName} nu a semnat încă. Poți relua cu „${SIGN_HERE_LABEL}”.` };
  const left = contract!.parties.filter((p) => p.state !== "signed").length;
  return { signed: true, message: left === 0 ? `${party.fullName} a semnat. Au semnat toate părțile.` : `${party.fullName} a semnat. ${left === 1 ? "Mai are de semnat o persoană." : `Mai au de semnat ${left} ${de(left)}persoane.`}` };
}

/* ----- PDF și anulare ----- */

export const PDF_OPEN = "Deschide PDF";
export const PDF_SHARE = "Distribuie PDF";
export const pdfNote = (minutes: number) => `Adresa PDF-ului este temporară: merge ${minutes} ${de(minutes)}minute.`;
export const CANCEL_LABEL = "Anulează contractul";
export const CANCEL_QUESTION = "Anulezi documentul?";
export const CANCEL_NOTE = "Linkurile de semnare active vor fi invalidate. Documentul rămâne în listă cu starea „Anulat”.";
export const CANCEL_CONFIRM = "Anulează documentul";

/* ----- Probleme la încărcare ----- */

export function contractProblem(kind: OwnerProblemKind, what: "list" | "contract", serverMessage?: string | null): OwnerProblem {
  switch (kind) {
    case "offline":
      return { kind, title: "Fără internet", message: "Verifică conexiunea și încearcă din nou.", retry: true };
    case "access":
      return { kind, title: "Nu ai acces", message: serverMessage?.trim() || "Contul agenției nu are acces la contracte.", retry: false };
    case "session":
      return { kind, title: "Sesiunea a expirat", message: "Ieși din cont și intră din nou.", retry: false };
    case "gone":
      return { kind, title: "Contractul nu există", message: serverMessage?.trim() || "Contractul nu există sau nu ai acces la el.", retry: false };
    case "preview":
      return { kind, title: "Indisponibil aici", message: "Datele agenției nu sunt disponibile în această previzualizare.", retry: false };
    default:
      return {
        kind,
        title: what === "list" ? "Contractele nu au putut fi încărcate" : "Contractul nu a putut fi încărcat",
        message: serverMessage?.trim() || "Încearcă din nou peste câteva momente.",
        retry: true,
      };
  }
}
