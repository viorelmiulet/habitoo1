import { Building2 } from "lucide-react";
import { cn } from "@/lib/utils";

/** Coperțile sunt 16:9 (1600×900), ca rama `aspect-video`; atributele doar rezervă locul. */
export const BLOG_COVER_WIDTH = 1600;
export const BLOG_COVER_HEIGHT = 900;

export function BlogCover({ src, alt, eager = false, className }: { src: string | null; alt: string; eager?: boolean; className?: string }) {
  if (!src) return <div role="img" aria-label={alt} className={cn("flex aspect-video items-center justify-center bg-gradient-to-br from-gold-tint via-background to-gold/35 ds-cover-fallback", className)}><Building2 className="size-12 text-gold" aria-hidden /></div>;
  return <img src={src} alt={alt} width={BLOG_COVER_WIDTH} height={BLOG_COVER_HEIGHT} decoding="async" loading={eager ? "eager" : "lazy"} className={cn("aspect-video w-full object-cover", className)} />;
}
