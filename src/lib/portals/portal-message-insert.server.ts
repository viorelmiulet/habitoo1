/**
 * Înregistrarea o singură dată a unui mesaj de portal care are identificator extern.
 *
 * Indexul unic `portal_messages_portal_external_key` este parțial (`WHERE external_message_id IS NOT NULL`), iar
 * baza de date refuză `ON CONFLICT` pe coloanele unui index parțial. De aceea: inserare simplă, iar codul 23505
 * înseamnă „deja salvat” și se citește rândul existent.
 */
type Admin = (typeof import("@/integrations/supabase/client.server"))["supabaseAdmin"];

export type PortalMessageOnce = { id: string; lead_id: string | null };

export async function insertPortalMessageOnce(
  admin: Admin,
  row: {
    organization_id: string;
    portal: string;
    property_id: string | null;
    external_message_id: string;
    sender_name: string | null;
    sender_email: string | null;
    sender_phone: string | null;
    body: string | null;
    sent_at: string;
  },
): Promise<PortalMessageOnce | null> {
  const inserted = await admin.from("portal_messages").insert(row).select("id, lead_id").maybeSingle();
  if (!inserted.error) return inserted.data ?? null;
  if (inserted.error.code !== "23505") return null;
  const { data } = await admin
    .from("portal_messages")
    .select("id, lead_id")
    .eq("portal", row.portal)
    .eq("organization_id", row.organization_id)
    .eq("external_message_id", row.external_message_id)
    .maybeSingle();
  return data ?? null;
}
