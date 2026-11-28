import { useEffect, useState } from "react";
import { Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { portalTextDismissedKey, portalTextSuggestionKey, shouldShowPortalTextSuggestion } from "@/lib/property-portal-texts";
import { useAiFeatures } from "@/hooks/use-ai-features";

export function markPropertyForPortalTextSuggestion(propertyId: string): void {
  try { sessionStorage.setItem(portalTextSuggestionKey(propertyId), "1"); } catch { /* Sugestia rămâne opțională. */ }
}

export function PortalTextSuggestionBanner({ propertyId, userId, selectedPortalCount, onGenerate }: { propertyId: string; userId?: string; selectedPortalCount: number; onGenerate: () => void }) {
  const { isEnabled, isLoading } = useAiFeatures();
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!userId) return;
    let marked = false, dismissed = false;
    try {
      marked = sessionStorage.getItem(portalTextSuggestionKey(propertyId)) === "1";
      dismissed = localStorage.getItem(portalTextDismissedKey(propertyId, userId)) === "1";
    } catch { /* Storage indisponibil: bannerul nu blochează nimic. */ }
    setVisible(shouldShowPortalTextSuggestion(marked, dismissed, selectedPortalCount));
  }, [propertyId, userId, selectedPortalCount]);
  if (!visible || isLoading || !isEnabled("ai_description")) return null;
  const dismiss = () => {
    if (userId) try { localStorage.setItem(portalTextDismissedKey(propertyId, userId), "1"); } catch { /* Doar ascundere locală. */ }
    setVisible(false);
  };
  return <section aria-label="Sugestie texte pe portaluri" className="flex flex-wrap items-center gap-3 rounded-[14px] border border-gold/40 bg-gold-tint p-4">
    <Sparkles className="size-5 shrink-0 text-gold-dark" aria-hidden />
    <p className="min-w-0 flex-1 text-sm font-medium text-warning-foreground">Folosește titluri și descrieri diferite pe portaluri — ajută la vizibilitate și evită conținutul duplicat</p>
    <Button type="button" size="sm" onClick={() => { setVisible(false); onGenerate(); }}>Generează cu AI</Button>
    <Button type="button" size="sm" variant="ghost" onClick={dismiss}><X className="size-4" />Nu acum</Button>
  </section>;
}
