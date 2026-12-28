import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { InventoryItem } from "@/lib/contracts/templates";

export type InventoryTranslationRow = { name: string; condition: string; notes: string };
export type InventoryCorrection = {
  value: (index: number, field: "name" | "notes") => string | undefined;
  onChange: (index: number, field: "name" | "notes", text: string) => void;
  issue: (index: number, field: "name" | "notes") => string | undefined;
};

/**
 * Inventarul din pagina contractului: tabel pe ecrane late, carduri pe telefon.
 * BI4: la contractele bilingve traducerea stă sub textul românesc, într-un singur tabel.
 */
export function ContractInventoryView({
  items,
  showLocations,
  languageCode,
  translated,
  correction,
}: {
  items: readonly InventoryItem[];
  showLocations: boolean;
  languageCode?: string | undefined;
  /** Traducerea rândului, sau `null` când contractul nu este bilingv. */
  translated?: ((item: InventoryItem, index: number) => InventoryTranslationRow | null) | undefined;
  correction?: InventoryCorrection | undefined;
}) {
  const under = (item: InventoryItem, index: number, field: "name" | "notes") => {
    const found = translated?.(item, index);
    if (!found) return null;
    if (!correction) return <span lang={languageCode} className="block text-[13px] font-normal break-words text-muted-foreground">{found[field]}</span>;
    const problem = correction.issue(index, field);
    return (
      <span className="mt-1 block space-y-1 font-normal">
        <Input
          lang={languageCode}
          aria-label={`Traducerea pentru ${field === "name" ? "denumirea" : "observația"} din rândul ${index + 1}`}
          aria-invalid={problem ? true : undefined}
          value={correction.value(index, field) ?? found[field]}
          onChange={(event) => correction.onChange(index, field, event.target.value)}
          className={problem ? "h-11 border-destructive sm:h-10" : "h-11 sm:h-10"}
        />
        {problem ? <span role="alert" className="block text-[13px] text-destructive">{problem}</span> : null}
      </span>
    );
  };
  const condition = (item: InventoryItem, index: number) => translated?.(item, index)?.condition;
  return (
    <>
      <div className="hidden overflow-hidden rounded-[14px] border border-border md:block">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>Denumire</TableHead>
              <TableHead>Cant.</TableHead>
              <TableHead>Stare</TableHead>
              {showLocations ? <TableHead>Locație</TableHead> : null}
              <TableHead>Observații</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((item, index) => (
              <TableRow key={`${item.name}-${index}`} className="h-12">
                <TableCell className="font-semibold">{item.name}{under(item, index, "name")}</TableCell>
                <TableCell>{item.quantity}</TableCell>
                <TableCell>
                  {item.condition}
                  {condition(item, index) ? <span lang={languageCode} className="block text-[13px] text-muted-foreground">{condition(item, index)}</span> : null}
                </TableCell>
                {showLocations ? <TableCell>{item.location || "—"}</TableCell> : null}
                <TableCell>{item.notes || "—"}{item.notes.trim() ? under(item, index, "notes") : null}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <ul className="space-y-2 md:hidden">
        {items.map((item, index) => (
          <li key={`${item.name}-${index}`} className="min-h-12 min-w-0 rounded-[12px] border border-border bg-card p-3">
            <p className="text-sm font-semibold break-words">{item.name}</p>
            {under(item, index, "name")}
            <p className="text-[13px] text-muted-foreground break-words">{item.quantity} · {item.condition}{condition(item, index) ? ` / ${condition(item, index)}` : ""}{item.location ? ` · ${item.location}` : ""}</p>
            {item.notes ? <p className="text-[13px] text-muted-foreground break-words">{item.notes}</p> : null}
            {item.notes.trim() ? under(item, index, "notes") : null}
          </li>
        ))}
      </ul>
    </>
  );
}
