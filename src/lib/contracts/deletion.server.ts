// CR6: ștergerea, restaurarea și cererile de ștergere ale contractelor — nucleul comun de pe server.
// Fiecare scriere este o operație a bazei de date, chemată cu clientul apelantului: drepturile se decid acolo
// (administratorul activ al agenției șterge, restaurează și răspunde; agentul cu acces doar cere și retrage).
// Contractele șterse nu se mai văd prin regulile obișnuite; „Contracte șterse” le citește aici, numai pentru administrator.
import { CONTRACT_NOT_FOUND, contractAdmin, type ContractCtx } from "@/lib/contracts/access";
import { joinedNames } from "@/lib/contracts/co-parties";
import {
  DELETED_DOCUMENT_MISSING, DELETED_LIST_ADMIN_ONLY, DELETION_FAILED, DELETION_REASON_SHORT, reasonAccepted,
  type ContractDeletionInfo, type DeletedContractRow, type DeletionRequestView,
} from "@/lib/contracts/deletion";

const BUCKET = "contract-documents";
type RpcError = { message?: string; code?: string } | null;

/** Propozițiile scrise de baza de date pentru utilizator ajung la el; orice altă eroare rămâne generală. */
function said(error: RpcError): never {
  const message = error?.message ?? "";
  const ours = error?.code === "P0001" || error?.code === "42501" || error?.code === "P0002";
  throw new Error(ours && message && !/permission denied|violates|relation|function/i.test(message) ? message : DELETION_FAILED);
}

type Rpc = (name: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: RpcError }>;
const rpc = (ctx: ContractCtx): Rpc => (name, args) => (ctx.supabase.rpc as unknown as Rpc)(name, args);

export async function deleteContractCore(ctx: ContractCtx, data: { id: string; reason?: string | undefined }) {
  const { error } = await rpc(ctx)("delete_contract", { _contract_id: data.id, _reason: data.reason?.trim() || null });
  if (error) said(error);
  return { ok: true as const };
}

export async function restoreContractCore(ctx: ContractCtx, id: string) {
  const { error } = await rpc(ctx)("restore_contract", { _contract_id: id });
  if (error) said(error);
  return { ok: true as const };
}

export async function requestContractDeletionCore(ctx: ContractCtx, data: { id: string; reason: string }) {
  if (!reasonAccepted(data.reason)) throw new Error(DELETION_REASON_SHORT);
  const { data: requestId, error } = await rpc(ctx)("request_contract_deletion", { _contract_id: data.id, _reason: data.reason.trim() });
  if (error) said(error);
  return { ok: true as const, requestId: String(requestId) };
}

export async function withdrawContractDeletionCore(ctx: ContractCtx, requestId: string) {
  const { error } = await rpc(ctx)("withdraw_contract_deletion_request", { _request_id: requestId });
  if (error) said(error);
  return { ok: true as const };
}

export async function decideContractDeletionCore(ctx: ContractCtx, data: { requestId: string; approve: boolean; note?: string | undefined }) {
  const { error } = await rpc(ctx)("decide_contract_deletion_request", { _request_id: data.requestId, _approve: data.approve, _note: data.note?.trim() || null });
  if (error) said(error);
  return { ok: true as const };
}

type RequestRow = {
  id: string; contract_id: string; status: DeletionRequestView["status"]; reason: string; requested_by: string; created_at: string;
  decided_by: string | null; decided_at: string | null; decision_note: string | null;
};

async function names(ids: (string | null)[]): Promise<Map<string, string>> {
  const wanted = [...new Set(ids.filter((id): id is string => Boolean(id)))];
  if (wanted.length === 0) return new Map();
  const db = await contractAdmin();
  const { data } = await db.from("profiles").select("id,full_name,email").in("id", wanted);
  return new Map((data ?? []).map((p) => [p.id, p.full_name?.trim() || p.email || "Utilizator"]));
}

/** Contractele din listă care au o cerere de ștergere deschisă, citite cu drepturile apelantului. */
export async function openDeletionRequests(ctx: ContractCtx, contractIds: string[]): Promise<Set<string>> {
  if (contractIds.length === 0) return new Set();
  const { data } = await (ctx.supabase as unknown as { from(table: string): any }).from("contract_deletion_requests")
    .select("contract_id").in("contract_id", contractIds).eq("status", "open");
  return new Set(((data ?? []) as { contract_id: string }[]).map((row) => row.contract_id));
}

/** Ce vede fișa despre ștergere: dreptul apelantului, cererea deschisă și ultimul răspuns la o cerere a lui. */
export async function contractDeletionInfo(ctx: ContractCtx, contract: { id: string; organization_id: string }): Promise<ContractDeletionInfo> {
  try {
    const [{ data: admin }, { data: rows }] = await Promise.all([
      rpc(ctx)("contract_deletion_admin", { _org: contract.organization_id }),
      (ctx.supabase as unknown as { from(table: string): any }).from("contract_deletion_requests")
        .select("id,contract_id,status,reason,requested_by,created_at,decided_by,decided_at,decision_note")
        .eq("contract_id", contract.id).order("created_at", { ascending: false }).limit(20) as PromiseLike<{ data: RequestRow[] | null }>,
    ]);
    const list = rows ?? [];
    const who = await names(list.flatMap((row) => [row.requested_by, row.decided_by]));
    const view = (row: RequestRow): DeletionRequestView => ({
      id: row.id, status: row.status, reason: row.reason, requestedById: row.requested_by,
      requestedByName: who.get(row.requested_by) ?? "Utilizator", createdAt: row.created_at,
      decidedByName: row.decided_by ? (who.get(row.decided_by) ?? null) : null, decidedAt: row.decided_at, decisionNote: row.decision_note,
      mine: row.requested_by === ctx.userId,
    });
    const open = list.find((row) => row.status === "open");
    const latest = list[0];
    return {
      canDelete: admin === true,
      open: open ? view(open) : null,
      lastAnswer: !open && latest && latest.status === "refused" && latest.requested_by === ctx.userId ? view(latest) : null,
    };
  } catch {
    return { canDelete: false, open: null, lastAnswer: null };
  }
}

/** Agenția apelantului, numai dacă este administratorul ei activ. */
async function adminOrg(ctx: ContractCtx): Promise<string> {
  const { data: profile } = await ctx.supabase.from("profiles").select("organization_id").eq("id", ctx.userId).maybeSingle();
  const orgId = profile?.organization_id;
  if (!orgId) throw new Error(DELETED_LIST_ADMIN_ONLY);
  const { data: admin } = await rpc(ctx)("contract_deletion_admin", { _org: orgId });
  if (admin !== true) throw new Error(DELETED_LIST_ADMIN_ONLY);
  return orgId;
}

/** „Contracte șterse”: numai pentru administratorul agenției, numai contractele agenției lui. */
export async function listDeletedContractsCore(ctx: ContractCtx): Promise<DeletedContractRow[]> {
  const orgId = await adminOrg(ctx);
  const db = await contractAdmin();
  const { data: rows, error } = await db.from("contracts").select("*")
    .eq("organization_id", orgId).not("deleted_at", "is", null).order("deleted_at", { ascending: false }).limit(300);
  if (error) throw new Error(DELETION_FAILED);
  const contracts = (rows ?? []) as unknown as (Record<string, unknown> & {
    id: string; title: string; kind: string; status: string; number: string | null; doc_series: string | null; doc_number: number | null;
    created_at: string; document_path: string | null; signed_document_path: string | null;
    deleted_at: string; deleted_by: string | null; deletion_requested_by: string | null; deletion_reason: string | null; doc_number_released: boolean;
  })[];
  if (contracts.length === 0) return [];
  const [{ data: parties }, who] = await Promise.all([
    db.from("contract_parties").select("contract_id,signed_at,full_name,role").in("contract_id", contracts.map((c) => c.id)).order("sign_order"),
    names(contracts.flatMap((c) => [c.deleted_by, c.deletion_requested_by])),
  ]);
  return contracts.map((c) => {
    const own = (parties ?? []).filter((p) => p.contract_id === c.id);
    const client = own.find((p) => p.role !== "agent");
    return {
      id: c.id, title: c.title, kind: c.kind, status: c.status, number: c.number, docSeries: c.doc_series, docNumber: c.doc_number,
      numberReleased: c.doc_number_released === true, createdAt: c.created_at, deletedAt: c.deleted_at,
      deletedByName: c.deleted_by ? (who.get(c.deleted_by) ?? null) : null,
      requestedByName: c.deletion_requested_by ? (who.get(c.deletion_requested_by) ?? null) : null,
      reason: c.deletion_reason,
      partiesSigned: own.filter((p) => p.signed_at).length, partiesTotal: own.length,
      clientName: client ? joinedNames(own.filter((p) => p.role === client.role).map((p) => p.full_name)) : null,
      hasDocument: Boolean(c.signed_document_path ?? c.document_path),
    };
  });
}

/** PDF-ul păstrat al unui contract șters: numai administratorul, din „Contracte șterse”. Adresa trăiește 10 minute. */
export async function deletedContractDocumentUrlCore(ctx: ContractCtx, id: string) {
  const orgId = await adminOrg(ctx);
  const db = await contractAdmin();
  const { data: contract } = await db.from("contracts").select("*").eq("id", id).eq("organization_id", orgId).not("deleted_at", "is", null).maybeSingle();
  if (!contract) throw new Error(CONTRACT_NOT_FOUND);
  const path = contract.signed_document_path ?? contract.document_path;
  if (!path || !path.startsWith(`${orgId}/${contract.id}/`)) throw new Error(DELETED_DOCUMENT_MISSING);
  const { data: signed } = await db.storage.from(BUCKET).createSignedUrl(path, 600);
  if (!signed?.signedUrl) throw new Error(DELETED_DOCUMENT_MISSING);
  await db.from("audit_logs").insert({
    organization_id: orgId, actor_id: ctx.userId, action: "contract.deleted_document_opened", entity: "contracts", entity_id: id, created_by: ctx.userId,
  } as never);
  return { url: signed.signedUrl };
}
