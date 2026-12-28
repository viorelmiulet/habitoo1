// The „Mai mult” screen: what the app can do beyond the bottom bar, grouped as the site's menu groups them.
// Later steps only add rows here.
import type { IconName } from "@/components/app/Icon";

export interface MoreRow {
  key: string;
  label: string;
  /** One line on what the row opens. */
  detail: string;
  icon: IconName;
  pathname: "/whatsapp" | "/habi" | "/notifications" | "/calendar" | "/owner-listings" | "/collaboration" | "/developments" | "/acp" | "/studio" | "/floor-planner" | "/clips" | "/commissions" | "/reports" | "/goals" | "/contracts" | "/account" | "/notification-settings" | "/team" | "/agency-settings" | "/tickets";
  params?: Record<string, string>;
  /** Which unread count the row carries, when it has one. */
  badge?: "whatsapp" | "notifications";
}

export interface MoreGroup {
  /** The site's section name; the first group has none there either. */
  title: string | null;
  rows: MoreRow[];
}

export const MORE_TITLE = "Mai mult";

export const MORE_GROUPS: MoreGroup[] = [
  {
    title: null,
    rows: [
      { key: "whatsapp", label: "WhatsApp", detail: "Conversațiile tale cu clienții", icon: "chat", pathname: "/whatsapp", badge: "whatsapp" },
      { key: "habi", label: "Habi – asistentul AI", detail: "Întreabă și cere ajutor", icon: "sparkles", pathname: "/habi", params: { home: "1" } },
      { key: "notifications", label: "Notificări", detail: "Lead-uri, mesaje și portaluri", icon: "bell", pathname: "/notifications", badge: "notifications" },
    ],
  },
  {
    title: "Proprietăți",
    rows: [
      { key: "developments", label: "Ansambluri", detail: "Unități, portaluri și alocare", icon: "house", pathname: "/developments" },
      { key: "clips", label: "Clipurile mele", detail: "Clipurile generate și muzica lor", icon: "camera", pathname: "/clips" },
    ],
  },
  {
    title: "Organizare",
    rows: [
      { key: "calendar", label: "Calendar și activități", detail: "Vizionări, apeluri și sarcini", icon: "calendar", pathname: "/calendar" },
      { key: "contracts", label: "Contracte", detail: "Documente, semnături și PDF", icon: "note", pathname: "/contracts" },
    ],
  },
  {
    title: "Piață și marketing",
    rows: [
      { key: "collaboration", label: "Colaborare", detail: "Oferte partenere, propuneri și mesaje", icon: "building", pathname: "/collaboration" },
      { key: "owner-listings", label: "Anunțuri particulari", detail: "MAP Habitoo și Argus: anunțuri de la proprietari", icon: "doc", pathname: "/owner-listings" },
      { key: "acp", label: "ACP", detail: "Analiza comparativă de piață și raport", icon: "list", pathname: "/acp" },
      { key: "studio", label: "Studio AI", detail: "Îmbunătățire poză, video și imagini de marketing", icon: "sparkles", pathname: "/studio" },
      { key: "floor-planner", label: "Floor Planner", detail: "Plan 3D din schița apartamentului", icon: "house", pathname: "/floor-planner" },
    ],
  },
  {
    title: "Cont",
    rows: [
      { key: "commissions", label: "Comisioane", detail: "Listă, totaluri și rapoarte", icon: "card", pathname: "/commissions" },
      { key: "reports", label: "Rapoarte", detail: "Portofoliu, lead-uri și echipă", icon: "list", pathname: "/reports" },
      { key: "goals", label: "Obiective", detail: "Ținte lunare și progres", icon: "checkcircle", pathname: "/goals" },
      { key: "agency-settings", label: "Setări agenție", detail: "Datele agenției, sigla și numerotarea contractelor", icon: "building", pathname: "/agency-settings" },
      { key: "team", label: "Agenți", detail: "Echipa, invitații și activare", icon: "users", pathname: "/team" },
      { key: "tickets", label: "Tichetele mele", detail: "Conversațiile cu suportul Habitoo", icon: "chat", pathname: "/tickets" },
      { key: "account", label: "Cont", detail: "Profil, aspect și ieșire din cont", icon: "user", pathname: "/account" },
      { key: "notification-settings", label: "Setări notificări", detail: "Mementouri de vizionare", icon: "sliders", pathname: "/notification-settings" },
    ],
  },
];

/** „3” on a row, „99+” past that; nothing at zero or when the count is unknown. */
export function moreBadge(count: number | null | undefined): string | null {
  if (typeof count !== "number" || !Number.isFinite(count) || count <= 0) return null;
  return count > 99 ? "99+" : String(Math.floor(count));
}
