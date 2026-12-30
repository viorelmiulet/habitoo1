import { MyHabi, useHabiCopy } from "@/components/habi/habi-look-context";
import { Fragment } from "react";
import { Link, useRouterState, type LinkProps } from "@tanstack/react-router";
import { cn } from "@/lib/utils";
import { HbIcon, type HbGlyph } from "@/components/icons/HbIcon";
import sidebarMark from "@/assets/habitoo-mark-light.png.asset.json";
import { VersionTag } from "@/components/VersionTag";
import { HABITOO_VERSION_LABEL } from "@/lib/release";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { CurrentUser } from "@/hooks/use-session";
import { nextTheme, THEME_OPTIONS } from "@/components/app/ThemeSwitch";
import { useTheme } from "@/hooks/use-theme";
import { activeNavigationId, navItemId } from "@/components/app/sidebar-navigation";
import { openAssistant, useAssistantAvailable, useAssistantOpen } from "@/components/app/ai-bubble/assistant-store";

/** Rândul „Habi” stă imediat sub această intrare a meniului agenției. */
export const HABI_AFTER = "/app";

/** O filă din capul paginii: paginile care erau submeniuri, cu adresele neschimbate. */
export type NavTab = { label: string; to: LinkProps["to"]; exact?: boolean };
export type NavItem = {
  label: string;
  to: LinkProps["to"];
  /** Desenul din modelul aprobat (`HB_GLYPHS`); în același meniu nu se repetă. */
  icon: HbGlyph;
  exact?: boolean;
  /** Ancora din pagină, când intrarea duce la o secțiune a unei pagini care are și intrarea ei. */
  hash?: string;
  /** Ancora veche a ghidurilor (`group:…`), păstrată pe intrarea care a înlocuit grupul. */
  tour?: string;
  tabs?: NavTab[];
};
export type NavGroup = { title?: string; items: NavItem[] };
export type ShellVariant = "agency" | "platform";

const SETTINGS_TO = "/app/settings";
const ACP_TO = "/app/acp";

/** Meniul agenției: grupurile, ordinea și denumirile din modelul aprobat. */
export const agencyNav: NavGroup[] = [
  { items: [
    { label: "Acasă", to: "/app", icon: "hom", exact: true },
    { label: "WhatsApp", to: "/app/whatsapp", icon: "wha" },
  ] },
  { title: "Vânzări", items: [
    { label: "Proprietăți", to: "/app/properties", icon: "pro", tour: "group:Portofoliu" },
    { label: "Ansambluri", to: "/app/developments", icon: "ans" },
    { label: "Lead-uri", to: "/app/leads", icon: "lea" },
    { label: "Clienți", to: "/app/contacts", icon: "cli", tour: "group:Clienți", tabs: [
      { label: "Contacte", to: "/app/contacts" },
      { label: "Cereri", to: "/app/requests" },
    ] },
    { label: "Matching", to: "/app/matching", icon: "mat", tabs: [
      { label: "Potriviri noi", to: "/app/potriviri-noi" },
      { label: "Matching", to: "/app/matching" },
    ] },
    { label: "Clipurile mele", to: "/app/clipurile-mele", icon: "clip" },
  ] },
  { title: "Organizare", items: [
    { label: "Calendar", to: "/app/calendar", icon: "cal", tabs: [
      { label: "Calendar", to: "/app/calendar" },
      { label: "Activități", to: "/app/activities" },
    ] },
    { label: "Contracte", to: "/app/contracts", icon: "con" },
  ] },
  { title: "Piață și marketing", items: [
    { label: "Colaborare", to: "/app/collaboration", icon: "col" },
    { label: "Anunțuri particulari", to: "/app/anunturi-particulari", icon: "own" },
    { label: "ACP", to: ACP_TO, icon: "acp", tabs: [
      { label: "Analiză nouă", to: "/app/acp/new" },
      { label: "Analize salvate", to: "/app/acp", exact: true },
    ] },
    { label: "Studio AI", to: "/app/ai-media", icon: "stu" },
    { label: "Floor Planner", to: "/app/floor-planner", icon: "pln" },
  ] },
  { title: "Cont", items: [
    { label: "Comisioane", to: "/app/comisioane", icon: "com" },
    { label: "Rapoarte", to: "/app/reports", icon: "rap" },
    { label: "Obiective", to: "/app/goals", icon: "obi" },
    { label: "Agenți", to: "/app/team", icon: "usr" },
    { label: "Tichetele mele", to: "/app/support", icon: "tic" },
    { label: "Setări agenție", to: SETTINGS_TO, icon: "set", tabs: [
      { label: "Setări agenție", to: SETTINGS_TO },
      { label: "Notificări", to: "/app/notifications" },
      { label: "Abonament", to: "/abonament" },
    ] },
  ] },
];

/** Agenții își păstrează profilul și notificările, fără administrarea agenției și fără abonament. */
export const agentNav: NavGroup[] = agencyNav.map((group) => ({
  ...group,
  items: group.items
    .filter((item) => item.to !== "/app/team")
    .map((item) =>
      item.to === SETTINGS_TO
        ? { ...item, label: "Profilul meu", tabs: [
            { label: "Profilul meu", to: SETTINGS_TO },
            { label: "Notificări", to: "/app/notifications" },
          ] }
        : item,
    ),
}));

/** Navigația agenției, filtrată în funcție de rol. */
export function agencyNavFor(isAdmin: boolean): NavGroup[] {
  return isAdmin ? agencyNav : agentNav;
}

/**
 * „Date piață” este zona de administrare a datelor de piață: apare, ca filă la ACP,
 * doar pentru SuperAdmin. Ceilalți utilizatori nu o văd, iar pagina însăși îi
 * trimite înapoi la ACP (SuperadminGate).
 */
export const marketDataNavItem: NavTab = { label: "Date piață", to: "/app/acp/date-piata" };

export function withMarketDataNav(groups: NavGroup[], isSuperadmin: boolean): NavGroup[] {
  if (!isSuperadmin) return groups;
  return groups.map((group) => ({
    ...group,
    items: group.items.map((item) =>
      item.to === ACP_TO ? { ...item, tabs: [...(item.tabs ?? []), marketDataNavItem] } : item,
    ),
  }));
}

/** Ancora secțiunii „Cereri de înscriere” din pagina Agenții. */
export const REGISTRATION_REQUESTS_HASH = "cereri-inscriere";

/** Meniul SuperAdmin: toate paginile de până acum, sub grupurile din modelul aprobat. */
export const superadminNav: NavGroup[] = [
  { items: [{ label: "Acasă platformă", to: "/superadmin", icon: "hom", exact: true }] },
  { title: "Agenții", items: [
    { label: "Cereri de înscriere", to: "/superadmin/agencies", hash: REGISTRATION_REQUESTS_HASH, icon: "inb" },
    { label: "Cereri abonament", to: "/superadmin/cereri-abonament", icon: "abo" },
    { label: "Agenții", to: "/superadmin/agencies", icon: "age" },
    { label: "Stare agenții", to: "/superadmin/stare-agentii", icon: "rap" },
    { label: "Utilizatori", to: "/superadmin/users", icon: "usr" },
    { label: "Tichete", to: "/superadmin/support", icon: "tic" },
  ] },
  { title: "Portaluri", items: [
    { label: "Portaluri", to: "/superadmin/portals", icon: "por" },
    { label: "Portaluri cu feed", to: "/superadmin/portaluri-feed", icon: "fee" },
    { label: "Portaluri API", to: "/superadmin/portaluri-api", icon: "api" },
    { label: "Setări portaluri", to: "/superadmin/setari-portaluri", icon: "sli" },
    { label: "Jurnal portaluri", to: "/superadmin/portal-logs", icon: "jur" },
    { label: "Importuri IMMOFLUX", to: "/superadmin/importuri-immoflux", icon: "col" },
  ] },
  { title: "Comunicare", items: [
    { label: "Email", to: "/superadmin/mail", icon: "env" },
    { label: "Campanii email", to: "/superadmin/campanii-email", icon: "cam" },
    { label: "Newsletter", to: "/superadmin/comunicari", icon: "meg" },
    { label: "Reclame", to: "/superadmin/reclame", icon: "rec" },
    { label: "Blog", to: "/superadmin/blog", icon: "blo" },
    { label: "Noutăți", to: "/superadmin/noutati", icon: "nou" },
    { label: "Muzică video", to: "/superadmin/muzica", icon: "muz" },
  ] },
  { title: "Sistem", items: [
    { label: "Funcții AI", to: "/superadmin/ai-features", icon: "habi" },
    { label: "Nomenclator localități", to: "/superadmin/nomenclator", icon: "pin" },
    { label: "Date de test", to: "/superadmin/qa", icon: "eps" },
    { label: "Jurnal audit", to: "/superadmin/audit", icon: "sca" },
    { label: "Elemente șterse", to: "/superadmin/deleted", icon: "cos" },
  ] },
];

/** Etichetă (path → label) pentru breadcrumbs, derivată din navigație; filele au numele lor. */
export const navLabelByPath: Record<string, string> = Object.fromEntries(
  [...agencyNav, ...superadminNav]
    .flatMap((g) => g.items)
    .filter((item) => !item.hash)
    .flatMap((item) => [[String(item.to), item.label] as const, ...(item.tabs ?? []).map((tab) => [String(tab.to), tab.label] as const)])
    .concat([[String(marketDataNavItem.to), marketDataNavItem.label] as const]),
);

const EXACT_LINK = { exact: true, includeHash: true, includeSearch: false } as const;

function CollapsedTip({ label, collapsed, children }: { label: string; collapsed: boolean; children: React.ReactElement }) {
  if (!collapsed) return children;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent side="right" sideOffset={10}>
        {label}
      </TooltipContent>
    </Tooltip>
  );
}

/** Butonul „Temă” din josul meniului: schimbă între tema luminoasă și cea întunecată, ca în model. */
function ThemeButton({ iconOnly }: { iconOnly: boolean }) {
  const { resolved, setPreference } = useTheme();
  const active = THEME_OPTIONS.find((option) => option.value === resolved);
  const next = THEME_OPTIONS.find((option) => option.value === nextTheme(resolved));
  return (
    <button
      type="button"
      onClick={() => setPreference(nextTheme(resolved))}
      aria-label={`Schimbă tema. Acum: ${active?.label ?? ""}. Treci la ${next?.label ?? ""}`}
    >
      <svg viewBox="0 0 24 24" aria-hidden>
        <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="2" />
        <path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor" />
      </svg>
      {iconOnly ? null : <span> Temă</span>}
    </button>
  );
}

export function AppSidebar({
  groups,
  onNavigate,
  collapsed = false,
  narrow = false,
  onToggleCollapse,
  variant = "agency",
  badges,
}: {
  groups: NavGroup[];
  onNavigate?: () => void;
  collapsed?: boolean;
  /** Între 768 și 1020 px meniul e restrâns automat: fără „Restrânge”, cu „Temă” ca iconiță. */
  narrow?: boolean;
  onToggleCollapse?: () => void;
  variant?: ShellVariant;
  user?: CurrentUser;
  /** Numerele reale, pe adresa intrării; zero sau lipsă înseamnă fără insignă. */
  badges?: Partial<Record<string, number>>;
}) {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const hash = useRouterState({ select: (state) => state.location.hash });
  const homeTo: LinkProps["to"] = variant === "platform" ? "/superadmin" : "/app";
  const activeId = activeNavigationId(pathname, hash, groups);
  const mini = collapsed || narrow;
  // „Habi” nu e o pagină: deschide panoul de conversație. Apare doar cât bula raportează asistentul pornit pe agenție.
  const habi = useAssistantAvailable() && variant === "agency";
  const habiOpen = useAssistantOpen();
  // Numele ales de utilizator pentru asistent; „Habi” când nu a ales unul.
  const habiCopy = useHabiCopy();

  return (
    <div data-collapsed={mini ? "true" : "false"} className="hb-menu">
      <Link to={homeTo} onClick={onNavigate} aria-label={`${HABITOO_VERSION_LABEL} — acasă`} className="hb-brand">
        <img src="/favicon.png" alt="" className="dark:hidden" loading="eager" decoding="async" />
        <img src={sidebarMark.url} alt="" className="hidden dark:block" loading="eager" decoding="async" />
        {mini ? null : <span>habitoo</span>}
        {mini ? null : <VersionTag />}
      </Link>

      <nav data-tour="main-navigation" aria-label="Navigare principală" className="hb-nav">
        {groups.map((group, index) => (
          <Fragment key={group.title ?? index}>
            {group.title ? <h3>{group.title}</h3> : null}
            {group.items.map((item) => {
              const id = navItemId(item);
              const active = id === activeId;
              const count = badges?.[id];
              const badge = typeof count === "number" && Number.isFinite(count) && count > 0 ? (count > 99 ? "99+" : String(count)) : null;
              const tabTargets = (item.tabs ?? []).map((tab) => `nav:${String(tab.to)}`).join(" ");
              const row = (
                <CollapsedTip key={id} collapsed={mini} label={item.label}>
                  <Link
                    to={item.to}
                    {...(item.hash ? { hash: item.hash } : {})}
                    // Rândul activ îl hotărăște meniul (`activeId`); potrivirea exactă nu lasă „Acasă” marcat pe orice pagină de sub el.
                    activeOptions={EXACT_LINK}
                    data-tour={item.tour ?? `nav:${id}`}
                    data-nav-targets={[item.tour ? `nav:${id}` : "", tabTargets].filter(Boolean).join(" ") || undefined}
                    data-nav-row
                    data-tour-key={item.icon}
                    aria-label={mini ? (badge ? `${item.label}, ${badge}` : item.label) : undefined}
                    aria-current={active ? "page" : undefined}
                    onClick={onNavigate}
                    className="hb-n hb-h"
                  >
                    <HbIcon key={active ? "on" : "off"} glyph={item.icon} size="s" go={active} />
                    {mini ? null : <span>{item.label}</span>}
                    {badge && !mini ? <em className="hb-badge">{badge}</em> : null}
                  </Link>
                </CollapsedTip>
              );
              return habi && id === HABI_AFTER ? (
                <Fragment key={id}>
                  {row}
                  <CollapsedTip collapsed={mini} label={habiCopy.menu}>
                    <button
                      type="button"
                      data-habi-row
                      data-tour="nav:habi"
                      data-tour-key="habi"
                      aria-label={habiCopy.open}
                      aria-haspopup="dialog"
                      aria-expanded={habiOpen}
                      onClick={() => {
                        onNavigate?.();
                        openAssistant();
                      }}
                      className="hb-n hb-h"
                    >
                      <span className="hb-ic-habi" aria-hidden><MyHabi full={false} still /></span>
                      {mini ? null : <span>{habiCopy.menu}</span>}
                    </button>
                  </CollapsedTip>
                </Fragment>
              ) : row;
            })}
          </Fragment>
        ))}
      </nav>

      {onToggleCollapse || !onNavigate ? (
        <div className="hb-foot">
          {onToggleCollapse && !narrow ? (
            <button type="button" onClick={onToggleCollapse} aria-label={collapsed ? "Extinde meniul" : "Restrânge meniul"} aria-expanded={!collapsed}>
              {collapsed ? "›" : <span>‹ Restrânge</span>}
            </button>
          ) : null}
          {collapsed && !narrow ? null : <ThemeButton iconOnly={narrow} />}
        </div>
      ) : null}
    </div>
  );
}
