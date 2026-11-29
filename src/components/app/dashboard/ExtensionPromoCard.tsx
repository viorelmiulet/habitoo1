// „Habitoo Catch” pe Acasă: fără dispozitiv conectat, bannerul cu instalare din
// Chrome Web Store și conectare; cu extensia conectată, doar un buton mic verde.
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Check, ExternalLink, Puzzle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { listExtensionTokens } from "@/lib/extension.functions";
import { CHROME_EXTENSION_URL } from "@/components/marketing/chrome-extension-content";
import { cn } from "@/lib/utils";

export function ExtensionPromoCard({ className }: { className?: string }) {
  const list = useServerFn(listExtensionTokens);
  const q = useQuery({ queryKey: ["extension-tokens"], queryFn: () => list() });
  const connected = (q.data ?? []).length > 0;
  // Până se află starea nu arătăm nimic, ca bannerul să nu clipească la utilizatorii conectați.
  if (q.isLoading) return null;
  if (connected) {
    return (
      <div className={cn("flex", className)}>
        <Button asChild variant="outline" size="sm" className="h-8 gap-1.5 border-success/40 bg-success/10 text-success hover:bg-success/15 hover:text-success">
          <a href={CHROME_EXTENSION_URL} target="_blank" rel="noopener noreferrer" data-extension-state="connected">
            <Check className="size-4" aria-hidden /> Extensie conectată
          </a>
        </Button>
      </div>
    );
  }
  return (
    <section data-extension-state="disconnected" className={cn("rounded-2xl border border-gold/40 bg-gold-tint p-5 shadow-sm sm:p-6", className)}>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-gold-tint text-gold-dark">
            <Puzzle className="size-5" aria-hidden />
          </span>
          <div className="min-w-0">
            <h2 className="font-display text-base font-semibold">Habitoo Catch · extensia Chrome</h2>
            <p className="text-sm text-muted-foreground">
              Preia anunțuri de pe portaluri direct în CRM, cu proprietarul asociat automat ca contact.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button asChild size="sm">
            <a href={CHROME_EXTENSION_URL} target="_blank" rel="noopener noreferrer">
              <ExternalLink className="size-4" /> Instalează din Chrome Web Store
            </a>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link to="/app/extensie/conectare" search={{ nonce: undefined }}>Conectează extensia</Link>
          </Button>
        </div>
      </div>
    </section>
  );
}
