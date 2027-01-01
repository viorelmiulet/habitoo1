import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ChevronDown, ChevronRight, MapPin, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  convertLegacyOwnerPlaces,
  indexOwnerPlaces,
  ownerPlaceLabel,
  ownerPlaceToken,
  parseOwnerPlaces,
  searchOwnerPlaces,
  serializeOwnerPlaces,
  toggleOwnerPlace,
  type OwnerPlaceNode,
} from "@/lib/owner-places";

type Props = {
  tree: OwnerPlaceNode[];
  value: string;
  onApply: (value: string) => void;
  loading?: boolean;
  error?: boolean;
  /** Buton propriu în locul câmpului „Localități și zone” (fără etichetele alegerilor); primește deschiderea ferestrei. */
  trigger?: (open: () => void) => ReactNode;
};

const fmt = (n: number) => new Intl.NumberFormat("ro-RO").format(n);
const INDENT = ["pl-0", "pl-7", "pl-14"] as const;

/** „Localități și zone” pe trei niveluri: Județ → Sector/Localitate → Cartier. Doar pentru Anunțuri particulari. */
export function OwnerPlacesPicker({ tree, value, onApply, loading = false, error = false, trigger }: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const index = useMemo(() => indexOwnerPlaces(tree), [tree]);
  // Linkurile vechi se convertesc la nodurile arborelui imediat ce acesta este încărcat.
  const selectedChoices = useMemo(() => convertLegacyOwnerPlaces(parseOwnerPlaces(value), tree), [value, tree]);
  const selected = selectedChoices.map(ownerPlaceToken);
  const results = useMemo(() => searchOwnerPlaces(tree, query), [tree, query]);
  const searching = query.trim().length > 0;

  const apply = (tokens: string[]) => onApply(serializeOwnerPlaces(tokens.flatMap((t) => parseOwnerPlaces(`[${t}]`))));
  const pickedBelow = (node: OwnerPlaceNode) =>
    picked.filter((t) => index.get(t)?.ancestors.includes(node.token)).length;
  const toggleExpanded = (token: string) =>
    setExpanded((prev) => { const next = new Set(prev); if (next.has(token)) next.delete(token); else next.add(token); return next; });

  const row = (node: OwnerPlaceNode, label: string, withToggle: boolean) => {
    const implied = (index.get(node.token)?.ancestors ?? []).some((t) => picked.includes(t));
    const isOpen = expanded.has(node.token);
    const below = implied ? 0 : pickedBelow(node);
    return (
      <div key={node.token} className={`flex min-h-11 items-center gap-2 border-b border-border text-sm ${withToggle ? INDENT[node.level - 1] : ""}`}>
        {withToggle ? (
          node.children.length ? (
            <Button
              type="button" variant="ghost" size="icon" className="size-9 shrink-0"
              aria-expanded={isOpen} aria-label={`${isOpen ? "Restrânge" : "Desfășoară"} ${node.label}`}
              onClick={() => toggleExpanded(node.token)}
            >
              {isOpen ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
            </Button>
          ) : <span className="size-9 shrink-0" aria-hidden />
        ) : null}
        <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 py-2">
          <Checkbox
            aria-label={label}
            checked={implied || picked.includes(node.token)}
            disabled={implied}
            onCheckedChange={() => setPicked((p) => toggleOwnerPlace(p, node))}
          />
          <span className="min-w-0 break-words">
            {label}
            {below > 0 ? <span className="ml-2 text-xs text-muted-foreground">{below} {below === 1 ? "bifat" : "bifate"}</span> : null}
          </span>
        </label>
        <span className="shrink-0 pr-1 tabular-nums text-muted-foreground">{fmt(node.count)}</span>
      </div>
    );
  };
  const branch = (nodes: OwnerPlaceNode[]): ReactNode =>
    nodes.map((node) => (
      <div key={node.token}>
        {row(node, node.label, true)}
        {expanded.has(node.token) ? branch(node.children) : null}
      </div>
    ));

  const openDialog = () => { setPicked(selected); setQuery(""); setOpen(true); };
  // Fereastra urmează alegerea curentă și dacă arborele sosește după deschidere (butonul propriu îl cere la nevoie).
  const selectedKey = selected.join("|");
  useEffect(() => { if (open && trigger) setPicked(selected); }, [selectedKey]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className={trigger ? "contents" : "min-w-0 space-y-2"}>
      {trigger ? trigger(openDialog) : <Button
        type="button" variant="outline" aria-label="Localități și zone" aria-haspopup="dialog"
        className="w-full justify-start font-normal"
        onClick={openDialog}
      >
        <MapPin className="size-4 shrink-0" />
        <span className="truncate">Localități și zone</span>
        {selected.length > 0 && <span className="ml-auto text-muted-foreground">{selected.length}</span>}
      </Button>}
      {!trigger && selected.length > 0 && (
        <div className="flex flex-wrap gap-1" aria-label="Localități și zone selectate">
          {selectedChoices.map((choice) => {
            const token = ownerPlaceToken(choice);
            const label = ownerPlaceLabel(choice, index);
            return (
              <span key={token} className="inline-flex max-w-full items-center gap-1 rounded border border-border bg-muted px-2 py-1 text-xs">
                <span className="min-w-0 break-words">{label}</span>
                <Button type="button" variant="ghost" size="icon" className="size-6 shrink-0" aria-label={`Șterge ${label}`} onClick={() => apply(selected.filter((t) => t !== token))}>
                  <X className="size-3" />
                </Button>
              </span>
            );
          })}
        </div>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent aria-describedby={undefined} className="flex h-dvh max-h-dvh w-screen max-w-none flex-col rounded-none p-4 sm:h-[min(80dvh,720px)] sm:w-full sm:max-w-2xl sm:rounded-lg">
          <DialogHeader className="shrink-0 pr-8"><DialogTitle>Localități și zone</DialogTitle></DialogHeader>
          <div className="relative shrink-0">
            <Search className="absolute left-3 top-3 size-4 text-muted-foreground" />
            <Input autoFocus aria-label="Caută localități și zone" placeholder="Caută județ, localitate, sector sau cartier" className="pl-9" value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto" data-testid="owner-places-list">
            {searching ? results.map((node) => row(node, node.path, false)) : branch(tree)}
            {searching && !results.length ? <p className="py-6 text-sm text-muted-foreground">Niciun rezultat</p> : null}
            {!searching && !tree.length ? (
              <p className="py-6 text-sm text-muted-foreground">
                {loading ? "Se încarcă localizările…" : error ? "Localizările nu pot fi încărcate acum. Reîncearcă." : "Nu există anunțuri localizate."}
              </p>
            ) : null}
          </div>
          <div className="flex shrink-0 items-center justify-between gap-2 border-t border-border pt-3">
            <Button type="button" variant="ghost" onClick={() => setPicked([])}>Șterge selecția</Button>
            <Button type="button" onClick={() => { apply(picked); setOpen(false); }}>Aplică{picked.length ? ` (${picked.length})` : ""}</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
