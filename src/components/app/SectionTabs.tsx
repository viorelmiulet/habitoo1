import { Link } from "@tanstack/react-router";
import type { NavItem } from "@/components/app/AppSidebar";
import { activeTab } from "@/components/app/sidebar-navigation";
import { usePageTabs } from "@/components/app/page-glyph";

/** Filele pe care cadrul le-a dat paginii curente; antetul le așază sub iconiță și titlu. */
export function PageSectionTabs() {
  const page = usePageTabs();
  if (!page) return null;
  return <SectionTabs pathname={page.pathname} item={page.item as NavItem | undefined} />;
}

// Fila curentă o hotărăște `activeTab`; potrivirea exactă nu lasă „Analize salvate” marcată și pe „Analiză nouă”.
const EXACT_TAB = { exact: true, includeSearch: false } as const;

/**
 * Filele din capul paginii: paginile care erau submeniuri (Contacte și Cereri, Calendar și Activități…),
 * cu adresele lor neschimbate. Apar numai pe paginile care sunt chiar una dintre file.
 */
export function SectionTabs({ pathname, item }: { pathname: string; item: NavItem | undefined }) {
  const { tabs, current, shown } = activeTab(pathname, item);
  if (!shown || !item) return null;
  return (
    <nav aria-label={`Secțiunile din ${item.label}`} className="hb-tabs" data-section-tabs>
      {tabs.map((tab) => (
        <Link key={String(tab.to)} to={tab.to} activeOptions={EXACT_TAB} data-tour={`nav:${String(tab.to)}`} aria-current={tab === current ? "page" : undefined}>
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
