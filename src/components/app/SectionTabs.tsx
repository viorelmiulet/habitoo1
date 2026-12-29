import { Link } from "@tanstack/react-router";
import type { NavItem } from "@/components/app/AppSidebar";
import { activeTab } from "@/components/app/sidebar-navigation";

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
        <Link key={String(tab.to)} to={tab.to} data-tour={`nav:${String(tab.to)}`} aria-current={tab === current ? "page" : undefined}>
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
