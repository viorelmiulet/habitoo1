import type { NavGroup, NavItem } from "./AppSidebar";
import type { AiFeatureKey, AiFeatureMap } from "@/lib/ai/features/keys";
import { MENU_COUNT_TARGET, type MenuCounts } from "@/lib/menu-counts";

function pathMatches(pathname: string, target: string, exact?: boolean) {
  return exact ? pathname === target : pathname === target || pathname.startsWith(`${target}/`);
}

/** Intrarea e activă pe pagina ei și pe paginile filelor ei (fostele submeniuri). */
export function itemIsActive(pathname: string, item: NavItem) {
  return (
    pathMatches(pathname, String(item.to), item.exact) ||
    (item.tabs ?? []).some((tab) => pathMatches(pathname, String(tab.to), tab.exact))
  );
}

/** Cheia unei intrări: adresa ei, plus ancora când două intrări duc la aceeași pagină. */
export function navItemId(item: Pick<NavItem, "to" | "hash">): string {
  return item.hash ? `${String(item.to)}#${item.hash}` : String(item.to);
}

/** Cea mai lungă adresă (a intrării sau a unei file) care se potrivește cu pagina. */
function matchLength(pathname: string, item: NavItem): number {
  return [{ to: item.to, exact: item.exact }, ...(item.tabs ?? [])]
    .filter((entry) => pathMatches(pathname, String(entry.to), entry.exact))
    .reduce((longest, entry) => Math.max(longest, String(entry.to).length), 0);
}

/** Intrarea activă a meniului; o intrare cu ancoră e activă numai cât ancora e în adresă. */
export function activeNavigationId(pathname: string, hash: string, groups: NavGroup[]): string | undefined {
  const anchor = hash.replace(/^#/, "");
  const best = groups
    .flatMap((group) => group.items)
    .filter((item) => itemIsActive(pathname, item) && (!item.hash || item.hash === anchor))
    .sort((left, right) => matchLength(pathname, right) - matchLength(pathname, left) || Number(Boolean(right.hash)) - Number(Boolean(left.hash)))[0];
  return best ? navItemId(best) : undefined;
}

export function activeNavigationPath(pathname: string, groups: NavGroup[]) {
  return groups
    .flatMap((group) => group.items)
    .filter((item) => itemIsActive(pathname, item))
    .sort((left, right) => matchLength(pathname, right) - matchLength(pathname, left))[0]?.to;
}

/** Fila activă a unei intrări și dacă pagina curentă este una dintre filele ei (numai atunci se arată). */
export function activeTab(pathname: string, item: NavItem | undefined) {
  const tabs = item?.tabs ?? [];
  const path = pathname.length > 1 ? pathname.replace(/\/$/, "") : pathname;
  const current = tabs.find((tab) => String(tab.to) === path);
  return { tabs, current, shown: Boolean(current) && tabs.length > 1 };
}

/** Intrarea de meniu a paginii curente (cu filele ei), sau nimic pe paginile din afara meniului. */
export function activeNavigationItem(pathname: string, hash: string, groups: NavGroup[]): NavItem | undefined {
  const id = activeNavigationId(pathname, hash, groups);
  return id ? groups.flatMap((group) => group.items).find((item) => navItemId(item) === id) : undefined;
}

/** Toate adresele la care duce meniul: intrările și filele lor. */
export function reachablePaths(groups: NavGroup[]): string[] {
  return [...new Set(groups.flatMap((group) => group.items).flatMap((item) => [String(item.to), ...(item.tabs ?? []).map((tab) => String(tab.to))]))];
}

/**
 * Insignele meniului, pe cheia intrării: numai numere întregi mai mari ca zero.
 * Zero, lipsă sau o valoare stricată (cererea a eșuat) înseamnă fără insignă.
 */
export function menuBadges(counts: Partial<Record<string, number | null | undefined>>): Partial<Record<string, number>> {
  const out: Partial<Record<string, number>> = {};
  for (const [key, value] of Object.entries(counts)) {
    if (typeof value === "number" && Number.isFinite(value) && value >= 1) out[key] = Math.floor(value);
  }
  return out;
}

/** Insignele meniului din cifrele încărcate; o cifră lipsă (eroare) sau zero nu dă insignă. */
export function shellBadges(input: { whatsapp?: number | undefined; counts?: MenuCounts | undefined }): Partial<Record<string, number>> {
  const counts = input.counts ?? {};
  return menuBadges({
    "/app/whatsapp": input.whatsapp,
    ...Object.fromEntries((Object.keys(MENU_COUNT_TARGET) as (keyof MenuCounts)[]).map((key) => [MENU_COUNT_TARGET[key], counts[key]])),
  });
}

/** Adresele la care se ajunge din bara de sus: „+ Adaugă” și meniul contului. */
export const ADD_PROPERTY_TO = "/app/properties/new";
export const ADD_DEVELOPMENT_TO = "/app/developments/new";
export const CRM_HOME_TO = "/app";
export const PLATFORM_HOME_TO = "/superadmin";
export const PROFILE_TO = "/app/settings";

/** Ce deschide bara de sus pentru un rol: adăugarea unei proprietăți, profilul și, la SuperAdmin, trecerea între CRM și platformă. */
export function topbarPaths(input: { variant: "agency" | "platform"; isSuperadmin: boolean; canAddDevelopment?: boolean }): string[] {
  const out: string[] = [PROFILE_TO];
  if (input.variant === "agency") {
    out.push(ADD_PROPERTY_TO);
    if (input.canAddDevelopment) out.push(ADD_DEVELOPMENT_TO);
  }
  if (input.isSuperadmin) out.push(input.variant === "platform" ? CRM_HOME_TO : PLATFORM_HOME_TO);
  return out;
}

/** Ruta fiecărei funcții AI activabile per agenție. */
export const AI_NAV_FEATURE: Record<string, AiFeatureKey> = {
  "/app/ai-media": "ai_media",
  "/app/floor-planner": "ai_floor_planner",
};

/**
 * Ascunde intrările AI neactivate pentru agenție; un grup rămas gol dispare.
 * Restul navigației nu este atins.
 */
export function filterAiNavigation(groups: NavGroup[], features: AiFeatureMap): NavGroup[] {
  return groups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => {
        const key = AI_NAV_FEATURE[String(item.to)];
        return !key || features[key] === true;
      }),
    }))
    .filter((group) => group.items.length > 0);
}
