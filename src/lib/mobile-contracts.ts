// Contractele în aplicația de telefon: forma datelor trimise telefonului și regulile care pe site stau în pagina
// contractului (ce părți pot primi link, când se poate anula, textul față în față la un contract bilingv).
// Modul pur. CNP-ul, seria și numărul actului nu trec niciodată prin aceste forme, nici mascate.
import { alignText, isBilingualContract, readStoredTranslation } from "@/lib/contracts/bilingual";
import { joinedNames } from "@/lib/contracts/co-parties";
import type { ContractDetail, ContractListRow } from "@/lib/contracts/core.server";
import { gdprNoticeAttached } from "@/lib/contracts/gdpr-notice";
import { contractLanguage } from "@/lib/contracts/languages";
import { printedContractNumber } from "@/lib/contracts/numbering";
import { FINAL_PDF_PENDING } from "@/lib/contracts/sign-document";
import { commaDiacritics } from "@/lib/contracts/printed";
import { RESERVATION_KIND } from "@/lib/contracts/reservation";
import { CONTRACT_KINDS, CONTRACT_STATUSES, INVENTORY_CONDITIONS, contractKindLabels, contractStatusLabels, contractStatusTone } from "@/lib/contracts/templates";
import { languageLabel, signatureSendRefusal, translationReview } from "@/lib/contracts/translation-edit";

export const MOBILE_CONTRACT_LIMIT = 300;
export const MOBILE_CONTRACT_TRANSLATION_STALE =
  "Traducerea acestui contract lipsește sau nu mai corespunde textului. Deschide contractul pe site și salvează din nou textul românesc ca să fie retradus.";
export const MOBILE_CONTRACT_SIGNERS_CHANGED = "Lista semnatarilor s-a schimbat. Reîncarcă contractul și alege din nou.";
export const MOBILE_CONTRACT_CANCEL_SIGNED = "Contractul este semnat de toate părțile și nu mai poate fi anulat.";
export const MOBILE_CONTRACT_CANCEL_DONE = "Contractul este deja anulat.";

type Tone = "neutral" | "success" | "warning" | "info" | "danger";
const tone = (status: string): Tone => contractStatusTone[status] ?? "neutral";
const record = (value: unknown) => (value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null);

/** Filtrele listei: tipurile și stările de pe site, cu numele lor. O valoare necunoscută nu filtrează nimic. */
/** RZ3: tipurile adăugate după lansare; apar în filtre numai pentru versiunea aplicației care spune că le cunoaște (`knows`). */
const LATER_KINDS: readonly string[] = [RESERVATION_KIND];
const laterKinds = (knows: readonly string[] | undefined) => LATER_KINDS.filter((kind) => knows?.includes(kind));

export const mobileContractChoices = (knows?: readonly string[]) => ({
  kinds: [...CONTRACT_KINDS, ...laterKinds(knows)].map((value) => ({ value: value as string, label: contractKindLabels[value] ?? value })),
  statuses: CONTRACT_STATUSES.map((value) => ({ value: value as string, label: contractStatusLabels[value] ?? value })),
});

export function mobileContractFilters(ask: { q?: string | undefined; status?: string | undefined; kind?: string | undefined; knows?: readonly string[] | undefined }) {
  const q = ask.q?.trim() ?? "";
  const kinds: readonly string[] = [...CONTRACT_KINDS, ...laterKinds(ask.knows)];
  return {
    ...(q ? { search: q } : {}),
    ...(ask.status && (CONTRACT_STATUSES as readonly string[]).includes(ask.status) ? { status: ask.status } : {}),
    ...(ask.kind && kinds.includes(ask.kind) ? { kind: ask.kind } : {}),
  };
}

/** „CT-2026-0004 · seria CM nr. 12”, ca sub titlul din lista de pe site. */
const numberLine = (number: string | null, series: string | null, docNumber: number | null) =>
  [number, docNumber != null ? printedContractNumber(series, docNumber) : null].filter(Boolean).join(" · ") || null;

export function toMobileContractSummary(row: ContractListRow) {
  return {
    id: row.id,
    title: commaDiacritics(row.title),
    kind: row.kind,
    kindLabel: contractKindLabels[row.kind] ?? row.kind,
    status: row.status,
    statusLabel: contractStatusLabels[row.status] ?? row.status,
    statusTone: tone(row.status),
    number: numberLine(row.number, row.docSeries, row.docNumber),
    clientName: row.clientName,
    propertyTitle: row.propertyTitle,
    createdAt: row.createdAt,
    signedAt: row.signedAt,
    partiesTotal: row.partiesTotal,
    partiesSigned: row.partiesSigned,
  };
}

export function toMobileContractList(rows: ContractListRow[], knows?: readonly string[]) {
  return { contracts: rows.map(toMobileContractSummary), ...mobileContractChoices(knows), truncated: rows.length >= MOBILE_CONTRACT_LIMIT };
}

/** Un rând de tabel din text („| a | b |”) devine „a · b”; linia de separare dispare. */
function readableLine(line: string): string | null {
  const text = line.trim();
  if (!text.startsWith("|")) return line;
  if (/^\|(\s*-+\s*\|)+$/.test(text)) return null;
  return text.split("|").slice(1, -1).map((cell) => cell.trim()).join(" · ");
}

type TextRow = { ro: string; translated: string | null };
const lines = (text: string) => text.replace(/\r\n/g, "\n").split("\n");

function textRows(pairs: readonly { ro: string; translated: string | null }[]): TextRow[] {
  const out: TextRow[] = [];
  for (const pair of pairs) {
    const ro = readableLine(pair.ro);
    if (ro === null) continue;
    const translated = pair.translated === null ? null : (readableLine(pair.translated) ?? "");
    // Rândurile goale consecutive se strâng într-unul singur.
    if (ro.trim() === "" && out.at(-1)?.ro === "") continue;
    out.push({ ro: ro.trim() === "" ? "" : ro, translated: ro.trim() === "" ? null : translated });
  }
  while (out.at(-1)?.ro === "") out.pop();
  while (out[0]?.ro === "") out.shift();
  return out;
}

// CR2: la afișare, ş/ţ cu sedilă din textul românesc devin ș/ț; textul salvat rămâne neschimbat.
const romanianOnly = (text: string) => textRows(lines(commaDiacritics(text)).map((ro) => ({ ro, translated: null })));

/** Părțile care pot primi link acum: nesemnate, cât contractul nu e anulat (ca bifele de pe site). */
export const mobileContractSendable = (detail: ContractDetail): string[] =>
  detail.contract.status === "cancelled" ? [] : detail.parties.filter((party) => !party.signedAt).map((party) => party.id);

/** `null` = se poate anula; pe site butonul apare doar cât contractul nu e anulat sau semnat complet. */
export function mobileContractCancelRefusal(status: string): string | null {
  if (status === "cancelled") return MOBILE_CONTRACT_CANCEL_DONE;
  if (status === "signed") return MOBILE_CONTRACT_CANCEL_SIGNED;
  return null;
}

export function toMobileContractDetail(detail: ContractDetail) {
  const { contract, parties } = detail;
  const data = contract.data;
  const bilingual = isBilingualContract(data);
  const translation = bilingual ? readStoredTranslation(data) : null;
  const language = contractLanguage(translation?.language);
  const bodyRows = translation ? alignText(translation.body.paragraphs, lines(contract.body), translation.labels) : null;
  const gdprBody = gdprNoticeAttached(data);
  const gdprRows = translation?.gdprNotice && gdprBody ? alignText(translation.gdprNotice.paragraphs, lines(gdprBody), translation.labels) : null;
  const review = translationReview(data);
  const editable = contract.status === "draft";
  const sendable = mobileContractSendable(detail);
  const refusal = signatureSendRefusal(data);

  const inventory = record(record(data)?.["inventory"]);
  const items = inventory?.["included"] === true && Array.isArray(inventory["items"]) ? (inventory["items"] as unknown[]) : null;
  const translatedItems = translation?.inventory?.items ?? [];

  // DP2: ca în lista de pe site, clientul este partea întreagă — ambele persoane când sunt două.
  const client = parties.find((party) => party.role !== "agent");
  return {
    ...toMobileContractSummary({
      id: contract.id, number: contract.number, docSeries: contract.docSeries, docNumber: contract.docNumber, kind: contract.kind, title: contract.title,
      status: contract.status, createdAt: contract.createdAt, signedAt: contract.signedAt, propertyId: contract.propertyId, propertyTitle: contract.propertyTitle,
      contactId: contract.contactId, clientName: client ? joinedNames(parties.filter((party) => party.role === client.role).map((party) => party.fullName)) : null,
      partiesTotal: parties.length, partiesSigned: parties.filter((party) => party.signedAt).length, deletionRequested: false,
    }),
    // CR4: cât documentul final lipsește, fișa o spune în locul stării (aplicația instalată arată textul primit).
    ...(contract.finalPending === true ? { statusLabel: FINAL_PDF_PENDING } : {}),
    sentAt: contract.sentAt,
    property: contract.propertyId ? { id: contract.propertyId, title: contract.propertyTitle, reference: contract.propertyReference } : null,
    contactId: contract.contactId,
    price: contract.price,
    currency: contract.currency,
    commission: contract.commission,
    durationDays: contract.durationDays,
    language: bilingual ? { code: language?.code ?? null, name: language?.name ?? null, label: languageLabel(translation?.language) ?? "Bilingv" } : null,
    translation: bilingual
      ? {
          verified: review !== null,
          verifiedByName: review?.verifiedByName ?? null,
          verifiedAt: review?.verifiedAt ?? null,
          // Pe site bifa se poate schimba doar cât contractul e ciornă și traducerea există.
          canVerify: editable && translation !== null,
          locked: !editable,
          problem: bodyRows ? null : MOBILE_CONTRACT_TRANSLATION_STALE,
        }
      : null,
    text: bodyRows ? textRows(bodyRows) : romanianOnly(contract.body),
    gdprNotice: gdprBody ? (gdprRows ? textRows(gdprRows) : romanianOnly(gdprBody)) : null,
    inventory: items
      ? items.flatMap((raw, index) => {
          const item = record(raw);
          if (!item) return [];
          const name = typeof item["name"] === "string" ? item["name"] : "";
          const condition = typeof item["condition"] === "string" ? item["condition"] : "";
          const notes = typeof item["notes"] === "string" ? item["notes"] : "";
          const found = translatedItems[index];
          const same = found && found.source.name === name && found.source.condition === condition && found.source.notes === notes ? found : null;
          return [{
            name, quantity: typeof item["quantity"] === "number" ? item["quantity"] : 1, condition, notes,
            translatedName: same?.name || null, translatedCondition: same?.condition || null, translatedNotes: same?.notes || null,
          }];
        })
      : null,
    parties: parties.map((party) => {
      const state = party.signedAt ? ("signed" as const) : party.hasPendingLink ? ("link" as const) : ("waiting" as const);
      return {
        id: party.id,
        roleLabel: party.roleLabel,
        fullName: commaDiacritics(party.fullName),
        email: party.email,
        phone: party.phone,
        state,
        stateLabel: state === "signed" ? "Semnat" : state === "link" ? "Link trimis" : "În așteptare",
        signedAt: party.signedAt,
        linkExpiresAt: state === "link" ? party.linkExpiresAt : null,
        canSend: sendable.includes(party.id),
        // MB5: „Semnează pe loc” — aceleași părți ca la trimitere, doar când serverul nu ar refuza cererea.
        canSignHere: sendable.includes(party.id) && refusal === null,
      };
    }),
    send: { possible: sendable.length > 0, refusal: sendable.length > 0 ? refusal : null },
    canCancel: mobileContractCancelRefusal(contract.status) === null,
    // MB4: ca pe site, inventarul se editează doar cât contractul e ciornă și are anexa.
    canEditInventory: editable && items !== null,
    inventoryConditions: [...INVENTORY_CONDITIONS] as string[],
  };
}
