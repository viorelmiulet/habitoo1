import { useEffect, useState } from "react";
import { Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";

export const SHARE_LABEL = "Distribuie";
export const SHARE_COPIED_LABEL = "Link copiat";

/** The phone's own share sheet when the browser has one; otherwise copies the link. `true` only when the link was copied. */
export async function shareArticle(url: string, title: string, nav: Pick<Navigator, "share" | "clipboard"> = navigator): Promise<boolean> {
  if (typeof nav.share === "function") {
    try { await nav.share({ title, url }); return false; }
    catch (error) { if (error instanceof Error && error.name === "AbortError") return false; }
  }
  try { await nav.clipboard.writeText(url); return true; } catch { return false; }
}

export function ArticleShare({ url, title }: { url: string; title: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2500);
    return () => clearTimeout(timer);
  }, [copied]);
  return (
    <Button type="button" variant="outline" className="min-h-11 shrink-0 rounded-full" onClick={() => { void shareArticle(url, title).then((done) => { if (done) setCopied(true); }); }}>
      <Share2 aria-hidden /> <span aria-live="polite">{copied ? SHARE_COPIED_LABEL : SHARE_LABEL}</span>
    </Button>
  );
}
