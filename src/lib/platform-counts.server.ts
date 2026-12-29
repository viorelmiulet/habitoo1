// Cifrele platformei (cereri de înscriere și de abonament în așteptare, tichete nerezolvate), fără agențiile demo.
// Cel care cheamă a verificat deja rolul de superadmin. Folosit de meniul SuperAdmin de pe site și de aplicația de telefon.
import { collectCounts, type MenuCounts } from "@/lib/menu-counts";

export async function readPlatformCounts(): Promise<MenuCounts> {
  const { supabaseAdmin: admin } = await import("@/integrations/supabase/client.server");
  const { data: demo, error } = await admin.from("organizations").select("id").eq("is_demo", true);
  if (error) return {};
  const demoIds = (demo ?? []).map((row) => row.id);
  // Rândurile fără agenție (cererile de înscriere noi) rămân incluse, ca pe „Acasă platformă”.
  const real = <T extends { or: (filter: string) => T }>(query: T): T =>
    demoIds.length ? query.or(`organization_id.is.null,organization_id.not.in.(${demoIds.join(",")})`) : query;
  return collectCounts({
    registrations: () => real(admin.from("agency_registration_requests").select("id", { count: "exact", head: true }).eq("status", "pending")),
    subscriptions: () => real(admin.from("subscription_requests").select("id", { count: "exact", head: true }).eq("status", "pending")),
    tickets: () => real(admin.from("support_tickets").select("id", { count: "exact", head: true }).in("status", ["open", "in_progress"])),
  });
}
