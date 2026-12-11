import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { commissionFallbackHint, type AgencyCommissionDefaults } from "@/lib/property-commission";

/** Sub câmpul de comision gol al unui anunț: ce comision implicit al agenției se folosește. */
export function PropertyCommissionHint({ commission, forSale, forRent, agency, className = "" }: {
  commission: string | null | undefined; forSale?: boolean | null; forRent?: boolean | null;
  agency: AgencyCommissionDefaults | null | undefined; className?: string;
}) {
  const hint = commissionFallbackHint({ commission, forSale, forRent }, agency);
  return hint ? <p data-commission-hint className={`text-[13px] text-muted-foreground ${className}`}>{hint}</p> : null;
}

/** HS2c — câmpul „Comision” de pe fișa unui anunț existent: același text liber ca la anunțul nou, cu indicația implicitului când e gol. */
export function PropertyCommissionField({ id, value, onChange, forSale, forRent, agency }: {
  id: string; value: string; onChange: (value: string) => void; forSale?: boolean | null; forRent?: boolean | null;
  agency: AgencyCommissionDefaults | null | undefined;
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>Comision</Label>
      <Input id={id} value={value} onChange={(e) => onChange(e.target.value)} placeholder="2%" />
      <PropertyCommissionHint commission={value} forSale={forSale} forRent={forRent} agency={agency} />
    </div>
  );
}
