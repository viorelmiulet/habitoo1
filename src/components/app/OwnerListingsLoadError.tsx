import { Button } from "@/components/ui/button";

export function OwnerListingsLoadError({ error, onRetry, onClear }: {
  error: Error | null;
  onRetry: () => void;
  onClear: () => void;
}) {
  return (
    <div role="alert" className="space-y-3 border-l-2 border-destructive pl-4">
      <p className="text-destructive">{error?.message ?? "Anunțurile nu pot fi încărcate acum."}</p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" onClick={onRetry}>Reîncearcă</Button>
        <Button type="button" variant="ghost" onClick={onClear}>Șterge filtrele</Button>
      </div>
    </div>
  );
}