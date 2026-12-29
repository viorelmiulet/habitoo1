/**
 * CR2: ce oprește sau însoțește un contract nou, citit o dată la deschiderea ferestrei „Document nou” (site) și a
 * formularului de pe telefon. Aceeași regulă ca la creare (`agency-readiness.ts`), fără valorile agenției în răspuns.
 */
import { contractAdmin, contractOrgContext, type ContractCtx } from "@/lib/contracts/access";
import {
  agencyDataGaps, agencyDataRefusal, COMPANY_INACTIVE_WARNING, COMPANY_STRUCK_OFF_CREATE, companyInactive, companyStruckOff,
} from "@/lib/contracts/agency-readiness";
import { GDPR_NOTICE_KIND, GDPR_NOTICE_STANDARD_BODY, pickGdprTemplate } from "@/lib/contracts/gdpr-notice";

export type ContractReadiness = {
  /** Firma radiată: nu se creează niciun contract. */
  blocked: string | null;
  /** Firma inactivă fiscal: se poate continua. */
  warning: string | null;
  /** Pe șablon: propoziția care oprește crearea când lipsesc date ale agenției tipărite de acel tip. */
  templates: Record<string, string>;
};

export async function contractReadinessCore(ctx: ContractCtx): Promise<ContractReadiness> {
  const { orgId, isAdmin } = await contractOrgContext(ctx);
  const db = await contractAdmin();
  const [{ data: org }, { data: templates }] = await Promise.all([
    db.from("organizations")
      .select("legal_name,cui,trade_registry_number,registered_address,registered_seat,material_address,city,county,legal_representative,legal_representative_title,company_status")
      .eq("id", orgId).maybeSingle(),
    db.from("contract_templates").select("id,kind,organization_id,is_active,body").or(`organization_id.is.null,organization_id.eq.${orgId}`),
  ]);
  const all = templates ?? [];
  const gdprBody = pickGdprTemplate(all, orgId)?.body ?? GDPR_NOTICE_STANDARD_BODY;
  const refusals: Record<string, string> = {};
  for (const template of all) {
    if (template.kind === GDPR_NOTICE_KIND || template.is_active === false) continue;
    const refusal = agencyDataRefusal(agencyDataGaps({ kind: template.kind, org, templateBody: template.body, gdprBody }), isAdmin);
    if (refusal) refusals[template.id] = refusal;
  }
  return {
    blocked: companyStruckOff(org) ? COMPANY_STRUCK_OFF_CREATE : null,
    warning: companyInactive(org) ? COMPANY_INACTIVE_WARNING : null,
    templates: refusals,
  };
}
