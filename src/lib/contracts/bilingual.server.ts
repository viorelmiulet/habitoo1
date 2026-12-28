/**
 * BI4: valorile cunoscute ale unui contract (părți, agenție, agent, imobil), citite pe server
 * ca să fie înlocuite cu marcaje înainte ca un paragraf schimbat să fie trimis la tradus.
 * Nu se scriu nicăieri și nu ajung în jurnale.
 */
import type { KnownValues } from "./translation-edit";

type ContractRow = { id: string; organization_id: string; property_id: string | null; created_by?: string | null; data: unknown };

const roDate = (iso: string | null | undefined) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? "");
  return match ? `${match[3]}.${match[2]}.${match[1]}` : null;
};

export async function contractKnownValues(contract: ContractRow): Promise<KnownValues> {
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const { decryptPii } = await import("@/lib/contracts/crypto.server");
  const [{ data: parties }, { data: org }, { data: property }, { data: profile }] = await Promise.all([
    db.from("contract_parties").select("*").eq("contract_id", contract.id),
    db.from("organizations")
      .select("name,legal_name,cui,trade_registry_number,material_address,material_phone,material_email,material_website,phone,email,legal_representative")
      .eq("id", contract.organization_id).maybeSingle(),
    contract.property_id
      ? db.from("properties").select("title,reference,address,city,county,street,street_number").eq("id", contract.property_id).maybeSingle()
      : Promise.resolve({ data: null }),
    contract.created_by
      ? db.from("profiles").select("full_name,phone,email").eq("id", contract.created_by).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  const snapshot = contract.data && typeof contract.data === "object" && !Array.isArray(contract.data) ? contract.data as Record<string, unknown> : {};
  const nested = (key: string) => {
    const value = snapshot[key];
    return value && typeof value === "object" && !Array.isArray(value)
      ? Object.values(value as Record<string, unknown>).filter((item): item is string => typeof item === "string") : [];
  };
  const names = [
    ...(parties ?? []).map((party) => party.full_name), org?.name, org?.legal_name, org?.legal_representative, profile?.full_name,
  ];
  const values = [
    ...(parties ?? []).flatMap((party) => [
      decryptPii(party.cnp_enc), decryptPii(party.id_series_enc), decryptPii(party.id_number_enc), party.id_issuer,
      party.address, party.phone, party.email, party.birth_place, party.id_issued_on, roDate(party.id_issued_on),
      party.birth_date, roDate(party.birth_date), party.expires_at, roDate(party.expires_at),
    ]),
    org?.cui, org?.trade_registry_number, org?.material_address, org?.material_phone, org?.material_email, org?.material_website,
    org?.phone, org?.email, profile?.phone, profile?.email,
    property?.title, property?.reference, property?.address, property?.city, property?.county, property?.street, property?.street_number,
    ...nested("agency"), ...nested("exclusiveProperty"), ...nested("rental"),
    ...(Array.isArray(snapshot["viewingProperties"]) ? (snapshot["viewingProperties"] as Record<string, unknown>[]).flatMap((row) =>
      [row?.["reference"], row?.["address"]].filter((item): item is string => typeof item === "string")) : []),
  ];
  return { values, names };
}
