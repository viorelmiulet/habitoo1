// The shapes screens work with. They mirror the CRM operations in lib/api.gen.ts; no React Native imports.
import type { GetMobileLeadOutput, GetMobileProfileOutput, GetMobilePropertyOutput, ListMobileLeadsOutput, ListMobilePropertiesOutput } from "./api.gen";

/** A property as every operation sends it: the summary. */
export type Property = NonNullable<GetMobileLeadOutput["property"]>;
/** A property in the Proprietăți list: the summary plus what its card shows (reference, floor, portals, new leads). */
export type PropertyListItem = ListMobilePropertiesOutput["properties"][number];
export type PropertyDetail = GetMobilePropertyOutput;
export type Lead = ListMobileLeadsOutput["leads"][number];
/** Leads per stage, sent with the first page; a stage without leads may be missing. */
export type StageCounts = NonNullable<ListMobileLeadsOutput["stageCounts"]>;
export type LeadDetail = GetMobileLeadOutput;
export type Note = LeadDetail["notes"][number];
export type Profile = GetMobileProfileOutput;
export type Stage = Lead["stage"];
export type Deal = Property["deal"];

/** The CRM's stages, in pipeline order, with the same names as on the site. */
export const STAGES: { value: Stage; label: string; plural: string }[] = [
  { value: "new", label: "Nou", plural: "Noi" },
  { value: "contacted", label: "Contactat", plural: "Contactați" },
  { value: "qualified", label: "Calificat", plural: "Calificați" },
  { value: "viewing", label: "Vizionare", plural: "La vizionare" },
  { value: "offer", label: "Ofertă", plural: "Cu ofertă" },
  { value: "negotiation", label: "Negociere", plural: "În negociere" },
  { value: "transaction", label: "Tranzacție", plural: "În tranzacție" },
  { value: "won", label: "Câștigat", plural: "Câștigați" },
  { value: "lost", label: "Pierdut", plural: "Pierduți" },
  // A stage added to the CRM after this version of the app was made.
  { value: "__unknown__", label: "Altă etapă", plural: "Alte etape" },
];

/** Stages an agent can move a lead to from the phone. "Pierdut" asks for a reason, which the site collects. */
export const PICKABLE_STAGES: Stage[] = ["new", "contacted", "qualified", "viewing", "offer", "negotiation", "transaction", "won"];

export function stageLabel(stage: Stage): string {
  return STAGES.find((s) => s.value === stage)?.label ?? "Altă etapă";
}

const STATUS_LABELS: Partial<Record<Property["status"], string>> = {
  draft: "ciornă",
  reserved: "rezervat",
  negotiation: "în negociere",
  sold: "vândut",
  rented: "închiriat",
  expired: "expirat",
};

/** A word for every status except the ordinary one, active. */
export function statusNote(status: Property["status"]): string | null {
  return STATUS_LABELS[status] ?? null;
}

/** "3 camere", "garsonieră", or null when the CRM has no room count. */
export function roomsLabel(rooms: number | null): string | null {
  if (rooms === null) return null;
  return rooms === 1 ? "garsonieră" : `${rooms} camere`;
}
