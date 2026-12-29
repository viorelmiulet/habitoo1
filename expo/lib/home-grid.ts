// The grid of Acasă: everything the app does beyond the bottom bar, one icon each, under the site's menu sections.
// A function added to the phone gets an item here. No React Native imports: the rules run under `bun test`.

export interface GridItem {
  key: string;
  /** The short name under the icon: one or two words, each on its own line at most. */
  label: string;
  /** The full name, for a screen reader. */
  name: string;
  /** Its drawing and colours are in lib/home-icons.ts, by `key`. */
  pathname: "/habi" | "/calendar" | "/owner-listings" | "/collaboration" | "/developments" | "/acp" | "/studio" | "/floor-planner" | "/clips" | "/commissions" | "/reports" | "/goals" | "/contracts" | "/notification-settings" | "/team" | "/agency-settings" | "/tickets";
  params?: Record<string, string>;
}

export interface GridGroup {
  /** The site's section name. */
  title: string;
  items: GridItem[];
}

/** Habi stands first, before the groups. */
export const GRID_LEAD: GridItem = { key: "habi", label: "Habi", name: "Habi – asistentul AI", pathname: "/habi", params: { home: "1" } };

/** Notificările stay on the bell and the account on the initials, so neither is repeated here. */
export const GRID_GROUPS: GridGroup[] = [
  {
    title: "Proprietăți",
    items: [
      { key: "developments", label: "Ansambluri", name: "Ansambluri", pathname: "/developments" },
      { key: "clips", label: "Clipurile mele", name: "Clipurile mele", pathname: "/clips" },
    ],
  },
  {
    title: "Organizare",
    items: [
      { key: "calendar", label: "Calendar", name: "Calendar și activități", pathname: "/calendar" },
      { key: "contracts", label: "Contracte", name: "Contracte", pathname: "/contracts" },
    ],
  },
  {
    title: "Piață și marketing",
    items: [
      { key: "collaboration", label: "Colaborare", name: "Colaborare", pathname: "/collaboration" },
      { key: "owner-listings", label: "Anunțuri particulari", name: "Anunțuri particulari", pathname: "/owner-listings" },
      { key: "acp", label: "ACP", name: "ACP – analiza comparativă de piață", pathname: "/acp" },
      { key: "studio", label: "Studio AI", name: "Studio AI", pathname: "/studio" },
      { key: "floor-planner", label: "Floor Planner", name: "Floor Planner", pathname: "/floor-planner" },
    ],
  },
  {
    title: "Cont",
    items: [
      { key: "commissions", label: "Comisioane", name: "Comisioane", pathname: "/commissions" },
      { key: "reports", label: "Rapoarte", name: "Rapoarte", pathname: "/reports" },
      { key: "goals", label: "Obiective", name: "Obiective", pathname: "/goals" },
      { key: "agency-settings", label: "Setări agenție", name: "Setări agenție", pathname: "/agency-settings" },
      { key: "team", label: "Agenți", name: "Agenți", pathname: "/team" },
      { key: "tickets", label: "Tichetele mele", name: "Tichetele mele", pathname: "/tickets" },
      { key: "notification-settings", label: "Setări notificări", name: "Setări notificări", pathname: "/notification-settings" },
    ],
  },
];

export interface GridRights {
  /** The agency's administrator, who alone sees „Agenți” and „Setări agenție”, as in the site's menu. */
  isAdmin: boolean | null | undefined;
  /** What the CRM said about the AI functions; null until it answers, and a missing field (an older server) hides nothing. */
  ai: { studioEnabled?: boolean | null; floorPlannerEnabled?: boolean | null } | null | undefined;
}

/** Whether an item is shown to this agent: the same rules the „Mai mult” list had. */
export function gridItemShown(key: string, rights: GridRights): boolean {
  if (key === "team" || key === "agency-settings") return rights.isAdmin === true;
  if (key === "studio") return rights.ai?.studioEnabled !== false;
  if (key === "floor-planner") return rights.ai?.floorPlannerEnabled !== false;
  return true;
}

/** The groups as this agent sees them, in order; a group left without items is not shown. */
export function homeGrid(rights: GridRights): GridGroup[] {
  return GRID_GROUPS.map((group) => ({ ...group, items: group.items.filter((item) => gridItemShown(item.key, rights)) })).filter((group) => group.items.length > 0);
}

/** The space between two icons on a row, in points, and between two rows, as in the approved model. */
export const GRID_GAP = 6;
export const GRID_ROW_GAP = 14;
/** The size the names are written at, before the phone's text size is applied. */
export const GRID_LABEL_SIZE = 12;
/** The room the longest word of a name („Comisioane”, „particulari”) takes at that size, measured with a margin. */
export const GRID_WORD_WIDTH = 70;

/** Each icon's width when `columns` of them share `width` points. */
export function gridCellWidth(width: number, columns: number): number {
  // To the half point, as the 82.5 of the model at four on a 384-point screen; never wider than the row allows.
  return Math.floor(((width - GRID_GAP * (columns - 1)) / columns) * 2) / 2;
}

/**
 * How many icons stand on a row: four, or fewer when the longest word of a name would not fit under its icon, as
 * with a large text size chosen in the phone's settings (3, then 2, at the largest sizes 1). `width` is the room
 * inside the page margins; `fontScale` is the phone's text size, 1 when untouched.
 */
export function gridColumns(width: number, fontScale: number | null | undefined): number {
  const scale = typeof fontScale === "number" && Number.isFinite(fontScale) && fontScale > 0 ? fontScale : 1;
  for (let columns = 4; columns > 1; columns--) {
    if (gridCellWidth(width, columns) >= GRID_WORD_WIDTH * scale) return columns;
  }
  return 1;
}
