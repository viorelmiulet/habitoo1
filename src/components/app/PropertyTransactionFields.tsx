import { AiMark } from "@/components/app/ai/AiFieldMarks";
/**
 * Tipul tranzacției unei proprietăți: vânzare, închiriere sau ambele simultan.
 * Fiecare tranzacție activă are propriul preț și propria monedă, exact cum are
 * nevoie feedul public (`pretvanzare`/`monedavanzare`, `pretinchiriere`/`monedainchiriere`).
 */
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export const CURRENCY_OPTIONS = ["EUR", "RON", "USD"] as const;

import { emptyTransaction, hasTransactionSelection, plusVatPlacement, transactionPayload, type TransactionValue } from "@/lib/property-transaction";
import { PLUS_VAT_LABEL } from "@/lib/price-vat";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

export { emptyTransaction, hasTransactionSelection, transactionPayload, type TransactionValue };

/** Citește valorile din rândul existent al proprietății (compatibil cu datele vechi). */
export function transactionFromProperty(p: {
  for_sale?: boolean | null;
  for_rent?: boolean | null;
  sale_price?: number | null;
  sale_currency?: string | null;
  rent_price?: number | null;
  rent_currency?: string | null;
  transaction_kind?: string | null;
  price?: number | null;
  currency?: string | null;
  price_plus_vat?: boolean | null;
}): TransactionValue {
  const isRent = p.transaction_kind === "rent";
  const forSale = p.for_sale ?? !isRent;
  const forRent = p.for_rent ?? isRent;
  return {
    for_sale: forSale,
    for_rent: forRent,
    sale_price: p.sale_price ?? (isRent ? null : (p.price ?? null)),
    sale_currency: p.sale_currency ?? (isRent ? "EUR" : (p.currency ?? "EUR")),
    rent_price: p.rent_price ?? (isRent ? (p.price ?? null) : null),
    rent_currency: p.rent_currency ?? (isRent ? (p.currency ?? "EUR") : "EUR"),
    price_plus_vat: p.price_plus_vat === true,
  };
}

/**
 * TVA FINAL: butonul comutator „+ TVA”, imediat lângă preț. Apăsat = la preț se adaugă TVA; neapăsat (implicit) =
 * prețul afișat este cel final. Un buton obișnuit cu `aria-pressed`: Tab ajunge la el, Enter și Spațiu îl comută.
 */
export function PlusVatToggle({ id, pressed, onChange, disabled }: { id: string; pressed: boolean; onChange: (pressed: boolean) => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      id={id}
      aria-pressed={pressed}
      disabled={disabled}
      title={pressed ? "La preț se adaugă TVA" : "Prețul afișat este cel final"}
      onClick={() => onChange(!pressed)}
      className={cn(
        "inline-flex h-11 min-w-[44px] shrink-0 cursor-pointer items-center justify-center gap-1 whitespace-nowrap rounded-control border px-3 text-sm font-medium transition-colors",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50",
        pressed ? "border-gold bg-gold text-gold-foreground" : "border-input bg-surface text-foreground hover:bg-muted",
      )}
    >
      {pressed ? <Check aria-hidden="true" className="size-4 shrink-0" /> : null}
      {PLUS_VAT_LABEL}
    </button>
  );
}

type Props = {
  idPrefix?: string;
  value: TransactionValue;
  onChange: (next: TransactionValue) => void;
};

export function PropertyTransactionFields({ idPrefix = "tx", value, onChange }: Props) {
  const set = (patch: Partial<TransactionValue>) => onChange({ ...value, ...patch });
  const num = (v: string) => (v.trim() === "" ? null : Number(v));
  const vatAt = plusVatPlacement(value);
  const vatToggle = <PlusVatToggle id={`${idPrefix}-plus-vat`} pressed={value.price_plus_vat === true} onChange={(pressed) => set({ price_plus_vat: pressed })} />;

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Bifează cel puțin o variantă: de vânzare, de închiriere sau ambele simultan. Completează
        prețul pentru fiecare variantă bifată.
      </p>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-lg border p-4 space-y-3">
          <div className="flex items-center gap-2 text-sm font-medium">
            <Checkbox
              id={`${idPrefix}-for-sale`}
              checked={value.for_sale}
              onCheckedChange={(c) => set({ for_sale: c === true })}
            />
            <Label htmlFor={`${idPrefix}-for-sale`} className="cursor-pointer font-medium">
              De vânzare
            </Label>
          </div>
          <div className="grid gap-3 sm:grid-cols-[minmax(0,1.8fr)_minmax(0,1fr)]">
            <div className="space-y-2">
              <Label htmlFor={`${idPrefix}-sale-price`}>Preț vânzare<AiMark field="price" /></Label>
              <div className="flex items-center gap-2">
              <Input
                id={`${idPrefix}-sale-price`}
                type="number"
                inputMode="decimal"
                min="0"
                className="min-w-0 flex-1"
                disabled={!value.for_sale}
                value={value.sale_price ?? ""}
                onChange={(e) => set({ sale_price: num(e.target.value) })}
              />
              {vatAt === "sale" ? vatToggle : null}
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor={`${idPrefix}-sale-currency`}>Monedă</Label>
              <Select
                value={value.sale_currency ?? "EUR"}
                onValueChange={(v) => set({ sale_currency: v })}
                disabled={!value.for_sale}
              >
                <SelectTrigger id={`${idPrefix}-sale-currency`}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CURRENCY_OPTIONS.map((c) => (
                    <SelectItem key={c} value={c}>
                      {c}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>

        <div className="rounded-lg border p-4 space-y-3">
          <div className="flex items-center gap-2 text-sm font-medium">
            <Checkbox
              id={`${idPrefix}-for-rent`}
              checked={value.for_rent}
              onCheckedChange={(c) => set({ for_rent: c === true })}
            />
            <Label htmlFor={`${idPrefix}-for-rent`} className="cursor-pointer font-medium">
              De închiriere
            </Label>
          </div>
          <div className="grid gap-3 sm:grid-cols-[minmax(0,1.8fr)_minmax(0,1fr)]">
            <div className="space-y-2">
              <Label htmlFor={`${idPrefix}-rent-price`}>Chirie / lună<AiMark field="price" /></Label>
              <div className="flex items-center gap-2">
              <Input
                id={`${idPrefix}-rent-price`}
                type="number"
                inputMode="decimal"
                min="0"
                className="min-w-0 flex-1"
                disabled={!value.for_rent}
                value={value.rent_price ?? ""}
                onChange={(e) => set({ rent_price: num(e.target.value) })}
              />
              {vatAt === "rent" ? vatToggle : null}
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor={`${idPrefix}-rent-currency`}>Monedă</Label>
              <Select
                value={value.rent_currency ?? "EUR"}
                onValueChange={(v) => set({ rent_currency: v })}
                disabled={!value.for_rent}
              >
                <SelectTrigger id={`${idPrefix}-rent-currency`}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CURRENCY_OPTIONS.map((c) => (
                    <SelectItem key={c} value={c}>
                      {c}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
