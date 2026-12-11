import { commissionFallbackHint, type AgencyCommissionDefaults } from "@/lib/property-commission";

/** Sub câmpul de comision gol al unui anunț: ce comision implicit al agenției se folosește. */
export function PropertyCommissionHint({ commission, forSale, forRent, agency, className = "" }: {
  commission: string | null | undefined; forSale?: boolean | null; forRent?: boolean | null;
  agency: AgencyCommissionDefaults | null | undefined; className?: string;
}) {
  const hint = commissionFallbackHint({ commission, forSale, forRent }, agency);
  return hint ? <p data-commission-hint className={`text-[13px] text-muted-foreground ${className}`}>{hint}</p> : null;
}
