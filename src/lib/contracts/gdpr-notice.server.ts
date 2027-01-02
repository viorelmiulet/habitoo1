/**
 * CT2: nota de informare GDPR pentru ciornele de închiriere și de comodat făcute înainte ca nota să se anexeze la
 * aceste tipuri. Rulează la reîmprospătarea ciornei (facerea PDF-ului, deci și „Trimite la semnat”), scrie numai
 * cât contractul este încă ciornă și nu atinge textul contractului.
 */
import { gdprNoticeAgencyGaps } from "@/lib/contracts/agency-readiness";
import { buildGdprNoticeSnapshot, draftNeedsGdprNotice, gdprNoticeTemplate } from "@/lib/contracts/gdpr-notice";
import { roDate } from "@/lib/contracts/printed";
import { contractTemplateVars } from "@/lib/contracts/template-vars";

type Row = Record<string, unknown>;
type Result<T> = PromiseLike<{ data: T | null; error?: unknown }>;
type Db = { from(table: string): any }; // eslint-disable-line @typescript-eslint/no-explicit-any
type DraftContract = { id: string; organization_id: string; kind: string; status: string; data: unknown };

export type DraftNoticeDeps = { decrypt: (value: string | null | undefined) => string | null; today: () => string };

export async function ensureDraftGdprNotice<C extends DraftContract>(db: Db, contract: C, deps: DraftNoticeDeps): Promise<C> {
  if (!draftNeedsGdprNotice(contract)) return contract;
  const orgId = contract.organization_id;
  const [{ data: org }, { data: templates }, { data: parties }] = await Promise.all([
    db.from("organizations")
      .select("name,legal_name,cui,company_vat_payer,trade_registry_number,material_address,registered_address,registered_seat,city,county,phone,email,legal_representative,legal_representative_title")
      .eq("id", orgId).maybeSingle() as Result<Row>,
    db.from("contract_templates").select("id,kind,organization_id,is_active,body")
      .eq("kind", "gdpr_notice").or(`organization_id.is.null,organization_id.eq.${orgId}`) as Result<{ id: string; kind: string; organization_id: string | null; is_active: boolean | null; body: string }[]>,
    db.from("contract_parties").select("*").eq("contract_id", contract.id).order("sign_order") as Result<Row[]>,
  ]);
  const text = (value: unknown) => (typeof value === "string" && value ? value : undefined);
  const people = (parties ?? []).map((party) => ({
    role: String(party["role"] ?? ""), fullName: String(party["full_name"] ?? ""),
    address: text(party["address"]), phone: text(party["phone"]), email: text(party["email"]),
  }));
  const client = people.find((party) => party.role !== "agent") ?? people[0];
  if (!client) return contract;
  const data = contract.data && typeof contract.data === "object" && !Array.isArray(contract.data) ? contract.data as Row : {};
  const vars = contractTemplateVars({ kind: contract.kind, org: org as never, client, parties: people, price: null, currency: "EUR", commission: null, viewingProperties: [] });
  const snapshot = buildGdprNoticeSnapshot({
    kind: contract.kind, templates: templates ?? [], orgId,
    parties: (parties ?? []).map((party) => ({
      role: String(party["role"] ?? ""), cnp: deps.decrypt(party["cnp_enc"] as string | null),
      idSeries: deps.decrypt(party["id_series_enc"] as string | null), idNumber: deps.decrypt(party["id_number_enc"] as string | null),
    })),
    vars: { ...vars, "contract.data": text(data["signingDate"]) ?? deps.today() },
  });
  if (!snapshot) return contract;
  // Nota tipărește datele agenției: cât lipsesc, ciorna rămâne fără notă, ca să nu iasă o notă cu rânduri goale.
  if (gdprNoticeAgencyGaps(org as never, gdprNoticeTemplate(contract.kind, templates ?? [], orgId).body).length) return contract;
  const next = { ...data, gdprNotice: snapshot };
  const { data: written } = await (db.from("contracts").update({ data: next }).eq("id", contract.id).eq("status", "draft").select("id") as Result<Row[]>);
  return (written ?? []).length ? { ...contract, data: next } : contract;
}

export const realDraftNoticeDeps = async (): Promise<DraftNoticeDeps> => {
  const { decryptPii } = await import("@/lib/contracts/crypto.server");
  return { decrypt: (value) => decryptPii(value ?? null), today: () => roDate() };
};
