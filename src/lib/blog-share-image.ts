// Imaginea de distribuire 1200×630 a unui articol de blog, făcută din coperta lui (SP3).
// Articolele cu copertă aleasă au imaginea gata, în public/assets/blog-og (vezi `scripts/share-images`).
// Pentru un articol nou, SuperAdmin → Blog o desenează în browser, pe canvas, la salvare: fundalul bleumarin,
// sigla, titlul și coperta făcută singură din categorie, ca pe site. Sursele sunt same-origin, deci canvasul nu e „tainted”.

import darkLogo from "@/assets/brand/habitoo-logo-dark-480.webp.asset.json";
import { HB_GLYPHS } from "@/components/icons/hb-glyphs";
import { blogCategoryGlyph } from "@/lib/marketing/blog-covers";

export const SHARE_W = 1200;
export const SHARE_H = 630;
export const BLOG_SHARE_LOGO = darkLogo.url;

/** URL-ul public al imaginii de distribuire; `v` invalidează cache-ul rețelelor. */
export function blogShareImageUrl(siteUrl: string, postId: string, updatedAt: string) {
  const v = new Date(updatedAt).getTime() || 0;
  return `${siteUrl}/api/public/blog-og/${postId}.png?v=${v}`;
}

/** Unde trimite ruta de distribuire când imaginea salvată lipsește: imaginea blogului, făcută tot dintr-o copertă. */
export function blogShareFallbackUrl(siteUrl: string) {
  return `${siteUrl}/assets/page-og/blog.jpg`;
}

/** Calea din bucketul `blog-media` unde se salvează imaginea. */
export function blogShareImagePath(postId: string) {
  return `og/${postId}.png`;
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export function wrapLines(
  measure: (s: string) => number,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (measure(next) <= maxWidth || !line) line = next;
    else {
      lines.push(line);
      line = w;
    }
  }
  if (line) lines.push(line);
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    let last = kept[maxLines - 1]!;
    while (last && measure(`${last}…`) > maxWidth) last = last.replace(/\s*\S+$/, "");
    kept[maxLines - 1] = `${last}…`;
    return kept;
  }
  return lines;
}

/** Desenul unei categorii ca imagine SVG de sine stătătoare, în culorile copertei (alb pe fundalul colorat). */
export function glyphSvgUrl(paths: string, bottom: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="480" height="480"><style>.a{fill:#fff}.b{fill:#fff;fill-opacity:.6}.k{fill:${bottom}}.sa,.sb{fill:none;stroke:#fff;stroke-width:2}</style>${paths}</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function card(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,.35)";
  ctx.shadowBlur = 30;
  ctx.shadowOffsetY = 16;
  ctx.fillStyle = "#fff";
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 18);
  ctx.fill();
  ctx.restore();
}

export async function renderBlogShareImage(input: {
  title: string;
  /** Păstrat pentru apelurile existente; coperta se desenează din categorie, nu dintr-o poză. */
  coverUrl?: string | null;
  category?: string | null;
}): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = SHARE_W;
  canvas.height = SHARE_H;
  const ctx = canvas.getContext("2d")!;
  const sans = "Manrope, system-ui, sans-serif";
  const category = input.category?.trim() || "Blog";
  const [top, bottom, paths] = HB_GLYPHS[blogCategoryGlyph(category)];
  ctx.fillStyle = "#152432";
  ctx.fillRect(0, 0, SHARE_W, SHARE_H);

  const [glyph, logo] = await Promise.all([loadImage(glyphSvgUrl(paths, bottom)), loadImage(BLOG_SHARE_LOGO)]);
  // Coperta, în dreapta: aceleași proporții ca pe site (1,28), cu desenul mare tăiat la margine.
  const cw = 540;
  const ch = Math.round(cw / 1.28);
  const cx = SHARE_W - cw - 60;
  const cy = Math.round((SHARE_H - ch) / 2);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(cx, cy, cw, ch, 34);
  ctx.clip();
  const fill = ctx.createLinearGradient(cx, cy, cx + cw, cy + ch);
  fill.addColorStop(0, top);
  fill.addColorStop(1, bottom);
  ctx.fillStyle = fill;
  ctx.fillRect(cx, cy, cw, ch);
  if (glyph) {
    ctx.globalAlpha = 0.3;
    ctx.drawImage(glyph, cx + cw * 0.31, cy + ch * 0.05, cw * 0.88, cw * 0.88);
    ctx.globalAlpha = 1;
  }
  ctx.restore();
  // Cele două carduri albe: categoria cu titlul articolului, apoi „Articol pe blog”.
  const c1 = { x: cx + cw * 0.07, y: cy + ch * 0.1, w: cw * 0.62 };
  ctx.font = `600 15px ${sans}`;
  const note = wrapLines((s) => ctx.measureText(s).width, input.title, c1.w - 34, 3);
  card(ctx, c1.x, c1.y, c1.w, 52 + note.length * 20);
  ctx.fillStyle = "#0e1e2b";
  ctx.font = `800 17px ${sans}`;
  ctx.fillText(category, c1.x + 17, c1.y + 32);
  ctx.fillStyle = "#50606e";
  ctx.font = `600 15px ${sans}`;
  note.forEach((line, i) => ctx.fillText(line, c1.x + 17, c1.y + 54 + i * 20));
  const c2 = { x: cx + cw * 0.17, y: cy + ch * 0.91 - 54, w: cw * 0.58 };
  card(ctx, c2.x, c2.y, c2.w, 54);
  ctx.fillStyle = "#0e1e2b";
  ctx.font = `600 15px ${sans}`;
  ctx.fillText("Articol pe blog", c2.x + 17, c2.y + 33);
  // Eticheta „Exemplu”, ca pe site: ce scrie pe carduri nu sunt date reale.
  ctx.fillStyle = "rgba(14,30,43,.82)";
  ctx.beginPath();
  ctx.roundRect(cx + cw - 78, cy + 12, 66, 24, 8);
  ctx.fill();
  ctx.fillStyle = "#fff";
  ctx.font = `800 12px ${sans}`;
  ctx.fillText("Exemplu", cx + cw - 69, cy + 28);

  if (logo) {
    const h = 58;
    ctx.drawImage(logo, 64, 56, Math.round((logo.naturalWidth / logo.naturalHeight) * h) || 190, h);
  }
  // Titlul, micșorat până încape în cel mult cinci rânduri.
  const textWidth = cx - 64 - 48;
  let size = 60;
  let lines: string[] = [];
  ctx.fillStyle = "#e6eaee";
  for (; size >= 30; size -= 2) {
    ctx.font = `800 ${size}px ${sans}`;
    lines = wrapLines((s) => ctx.measureText(s).width, input.title, textWidth, 9);
    if (lines.length * size * 1.12 <= 350) break;
  }
  const block = lines.length * size * 1.12;
  lines.forEach((line, i) => ctx.fillText(line, 64, (SHARE_H - block) / 2 + size * 0.9 + i * size * 1.12 + 16));
  ctx.fillStyle = "#d6a85a";
  ctx.font = `800 24px ${sans}`;
  ctx.fillText("habitoo.ro", 64, SHARE_H - 62);

  return await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("PNG indisponibil"))), "image/png"),
  );
}
