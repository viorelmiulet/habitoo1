import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const view = readFileSync("src/components/app/PropertyPortalsCard.tsx", "utf8");
const rule = readFileSync("src/lib/portals/portal-tick.ts", "utf8");

describe("grila de publicare", () => {
  it("păstrează o singură intrare per portal, în ordinea existentă, cu 1/2/3 coloane", () => {
    expect(view).toContain('grid min-w-0 grid-cols-1 items-start gap-3 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4');
    // Ordinea afișată trece prin displayCellIndices (Imobiliare.ro ↔ VDI inversate intenționat).
    expect(view.match(/displayCellIndices\.map\(index =>/g)).toHaveLength(1);
    expect(view.indexOf('portal-facebook-catalog')).toBeLessThan(view.indexOf('portal-habitoo-collaboration'));
    expect(view.indexOf('portal-habitoo-collaboration')).toBeLessThan(view.indexOf('displayCellIndices.map(index =>'));
    expect(view).toContain('<PortalLogoStack portalId={cell.portalId} name={cell.portalName} size={32} />');
  });

  it("folosește aceleași selecții și blochează bifele în afara editării", () => {
    expect(view).toContain('checked={value}');
    expect(view).toContain('setChecked((prev) => ({ ...prev, [cell.portalId]: next === true }))');
    // Regula bifei e comună cu aplicația de telefon (portal-tick.ts).
    expect(view).toContain('editing: editing === true,\n                  canManage,');
    expect(rule).toContain('if (!input.editing) return "read_only";');
    expect(rule).toContain('if (!input.canManage) return "no_right";');
    expect(view).toContain('disabled={!editing || !canManage || !canEditFacebookCatalog || fb.isLoading}');
    expect(view).toContain('disabled={!editing || !canManage}');
  });

  it("ascunde bifa portalului neconectat și arată restricția de locuri pentru agentul responsabil", () => {
    expect(view).toContain('{cell.configured ? <Checkbox');
    expect(view).toContain('Agenția nu l-a conectat încă');
    expect(view).toContain('assignedTo === sessionUser?.userId');
    expect(view).toContain('portalNoSlots({ portalId: cell.portalId, value, selected: cell.selected, slot })');
    expect(rule).toContain('if (portalNoSlots(input)) return "no_slots";');
    expect(view).toContain('{portalSlotLine(slot)}');
    expect(rule).toContain('din ${slot.allocated} sloturi');
  });

  it("ține câmpurile de colaborare în cardul Colaborare Habitoo, stivuite și active doar în editare", () => {
    const card = view.indexOf('portal-habitoo-collaboration');
    const percent = view.indexOf('id="collab-percent"');
    const terms = view.indexOf('id="collab-terms"');
    const cells = view.indexOf('displayCellIndices.map(index =>');
    // Rândurile de portal vin după card; câmpurile sunt în interiorul lui.
    expect(card).toBeGreaterThan(-1);
    expect(percent).toBeGreaterThan(card);
    expect(terms).toBeGreaterThan(percent);
    expect(terms).toBeLessThan(cells);
    // Fără rând separat pe toată lățimea.
    expect(view).not.toContain('md:col-span-2 lg:col-span-3');
    // Stivuite vertical, într-o secțiune pliabilă „Detalii colaborare” cu săgeată.
    expect(view).toContain('aria-expanded={collabDetailsExpanded}');
    expect(view).toContain('id="collab-details"');
    expect(view).toContain('Detalii colaborare');
    expect(view).toContain('min-w-0 space-y-3');
    // Vizibile doar cu bifa bifată.
    expect(view.indexOf('{collabValue ? (')).toBeLessThan(percent);
    // Dezactivate în afara editării, ca bifa.
    expect(view.match(/disabled=\{!editing \|\| !canManage\}/g)).toHaveLength(3);
  });

  it("activează și editează textul propriu în card, fără lista separată de deasupra grilei", () => {
    expect(view).toContain("PropertyPortalTextEditor");
    expect(view).not.toContain("PropertyPortalTextsPanel");
    expect(view).not.toContain("Titluri și descrieri diferite pe portaluri");
    expect(view.lastIndexOf("PropertyPortalTextEditor")).toBeGreaterThan(view.indexOf("displayCellIndices.map(index =>"));
  });

  it("ascunde jurnalul detaliat pentru agenție și păstrează doar starea scurtă de eroare", () => {
    expect(view).toContain("showPortalJournal = false");
    expect(view).toContain("{showPortalJournal ? (");
    expect(view).toContain("Eroare la ultima publicare");
    expect(view).not.toContain("problem && failure?.requestId");
  });
});