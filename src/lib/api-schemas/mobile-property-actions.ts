// MB1 — formele operațiilor pentru acțiunile din fișa proprietății (aplicația de telefon). Numai adăugiri.
import { z } from "zod/v4";

export const OfferKind = z.enum(["client", "collaborator"]);
export const OfferChannelId = z.enum(["whatsapp", "email", "sms", "copy"]);
const Notice = z.object({ done: z.boolean(), message: z.string() });
export const ActionNotice = Notice;

export const PropertyActions = z.object({
  offer: z.object({ reason: z.string().nullable() }),
  collaborator: z.object({ reason: z.string().nullable() }),
  clone: z.boolean(),
  archive: z.object({ can: z.boolean(), archived: z.boolean() }),
  remove: z.object({ can: z.boolean(), question: z.string(), text: z.string(), confirm: z.string() }),
  agent: z.object({ name: z.string().nullable(), canChange: z.boolean() }),
  documents: z.number().nullable(),
  ownerReport: z.boolean(),
  /** MB2: serverul știe fila „Promovare”; lipsește la un server mai vechi, iar telefonul nu arată rândul. */
  promotion: z.boolean(),
});

export const OfferRecipient = z.object({
  key: z.string(),
  name: z.string(),
  detail: z.string(),
  phone: z.string().nullable(),
  email: z.string().nullable(),
  contactId: z.string().nullable(),
  leadId: z.string().nullable(),
  agentId: z.string().nullable(),
  message: z.string(),
});
export const OfferDraft = z.object({
  title: z.string(),
  reason: z.string().nullable(),
  note: z.string().nullable(),
  needsLink: z.boolean(),
  code: z.string().nullable(),
  link: z.string().nullable(),
  message: z.string(),
  handoff: z.string(),
  channels: z.array(z.object({ id: OfferChannelId, label: z.string() })),
  recipients: z.array(OfferRecipient),
});
export const OfferSend = z.object({
  id: z.uuid(),
  kind: OfferKind,
  channel: OfferChannelId,
  recipient: z.string().trim().max(320),
  message: z.string().trim().min(1).max(10000),
  sendKey: z.uuid(),
  contactId: z.uuid().nullable().optional(),
  leadId: z.uuid().nullable().optional(),
  code: z.string().regex(/^[a-f0-9]{48}$/).optional(),
  agentId: z.uuid().nullable().optional(),
  recipientName: z.string().trim().max(200).optional(),
});
export const OfferPlan = z.object({ message: z.string(), link: z.string(), phone: z.string().nullable(), url: z.string().nullable() });
export const CollaboratorLink = z.object({ code: z.string(), link: z.string(), message: z.string() });

export const ArchiveState = z.object({
  archived: z.boolean(),
  canArchive: z.boolean(),
  title: z.string(),
  note: z.string(),
  blocked: z.string().nullable(),
  blockers: z.array(z.object({ id: z.string(), name: z.string(), status: z.string(), blocks: z.boolean() })),
});
export const PropertyAgents = z.object({
  current: z.object({ id: z.string(), name: z.string() }).nullable(),
  agents: z.array(z.object({ id: z.string(), name: z.string() })),
  label: z.string(),
  note: z.string(),
  confirm: z.string(),
});
export const ReassignResult = Notice.extend({ warnings: z.array(z.string()) });

export const PropertyDocuments = z.object({
  documents: z.array(z.object({ id: z.string(), name: z.string(), detail: z.string() })),
  emptyTitle: z.string(),
  emptyNote: z.string(),
});
export const PortalStats = z.object({
  period: z.string(),
  empty: z.string(),
  portals: z.array(z.object({ id: z.string(), name: z.string(), figures: z.array(z.object({ label: z.string(), value: z.number() })) })),
});
export const OwnerReports = z.object({
  allowed: z.boolean(),
  hasOwner: z.boolean(),
  enabled: z.boolean(),
  title: z.string(),
  note: z.string(),
  generate: z.string(),
  empty: z.string(),
  reports: z.array(
    z.object({
      id: z.string(),
      period: z.string(),
      statusLabel: z.string(),
      tone: z.enum(["info", "success", "neutral", "warning"]),
      detail: z.string().nullable(),
      problem: z.string().nullable(),
      preview: z.string().nullable(),
      hasPdf: z.boolean(),
      canSend: z.boolean(),
    }),
  ),
});
export const OwnerReportLinks = z.object({ pdfUrl: z.string(), text: z.string(), phone: z.string().nullable() });
