// Imaginea de distribuire 1200×630 a unui articol de blog, făcută din coperta lui (SP3).
// Articolele cu copertă aleasă au imaginea gata, în public/assets/blog-og (vezi `scripts/share-images`).
// Pentru orice alt articol, și pentru unul al cărui titlu s-a schimbat de la ultima rulare a scriptului, SuperAdmin → Blog
// o desenează în browser, pe canvas, la fiecare salvare, după același model (`SHARE_MODEL`): fără niciun pas manual.
// Sursele sunt same-origin sau `data:`, deci canvasul nu e „tainted”.

import darkLogo from "@/assets/brand/habitoo-logo-dark-480.webp.asset.json";
import { HB_GLYPHS } from "@/components/icons/hb-glyphs";
import type { HbGlyph } from "@/components/icons/hb-glyphs";
import { blogCover } from "@/lib/marketing/blog-covers";
import type { CoverCard } from "@/lib/marketing/page-covers";

export const SHARE_W = 1200;
export const SHARE_H = 630;
/** Înălțimea cea mai mare a titlului, aceeași ca în `scripts/share-images/shoot.py`. */
export const SHARE_TITLE_MAX = 330;
const SHARE_SITE = "habitoo.ro";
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

const SANS = "Onest, system-ui, sans-serif";
const PAD = 17;
const ROW = 40;
type Measure = (s: string) => number;

/** Înălțimea unui card alb și rândurile notei lui, ca desenul și măsurarea să nu se despartă. */
function cardLayout(measure: Measure, content: CoverCard, width: number) {
  const note = content.note ? wrapLines(measure, content.note, width - PAD * 2, 3) : [];
  const rows = content.rows ?? [];
  const height = PAD + (content.title ? 22 : 0) + note.length * 20 + (content.title || note.length ? (rows.length ? 6 : 0) : 0) + rows.length * ROW + PAD - (rows.length ? 6 : 0);
  return { note, rows, height };
}

function drawCard(ctx: CanvasRenderingContext2D, content: CoverCard, x: number, y: number, w: number, icons: Map<HbGlyph, HTMLImageElement | null>, layout: ReturnType<typeof cardLayout>) {
  card(ctx, x, y, w, layout.height);
  let top = y + PAD;
  if (content.title) {
    ctx.fillStyle = "#0e1e2b";
    ctx.font = `600 17px ${SANS}`;
    ctx.fillText(content.title, x + PAD, top + 15, w - PAD * 2);
    top += 22;
  }
  ctx.fillStyle = "#50606e";
  ctx.font = `500 15px ${SANS}`;
  for (const line of layout.note) {
    ctx.fillText(line, x + PAD, top + 15);
    top += 20;
  }
  if ((content.title || layout.note.length) && layout.rows.length) top += 6;
  layout.rows.forEach((row, index) => {
    if (index) {
      ctx.fillStyle = "#e3e8ec";
      ctx.fillRect(x + PAD, top - 3, w - PAD * 2, 1);
    }
    const [from, to] = HB_GLYPHS[row.glyph];
    const fill = ctx.createLinearGradient(x + PAD, top, x + PAD + 30, top + 30);
    fill.addColorStop(0, from);
    fill.addColorStop(1, to);
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.roundRect(x + PAD, top + 2, 30, 30, 9);
    ctx.fill();
    const icon = icons.get(row.glyph);
    if (icon) ctx.drawImage(icon, x + PAD + 6, top + 8, 18, 18);
    ctx.fillStyle = "#0e1e2b";
    ctx.font = `500 15px ${SANS}`;
    const value = row.value ?? "";
    const valueWidth = value ? ctx.measureText(value).width + 12 : 0;
    ctx.fillText(row.text, x + PAD + 41, top + 22, w - PAD * 2 - 41 - valueWidth);
    if (value) {
      ctx.font = `600 15px ${SANS}`;
      ctx.fillText(value, x + w - PAD - ctx.measureText(value).width, top + 22);
    }
    top += ROW;
  });
}

/**
 * Imaginea unui articol salvat din SuperAdmin → Blog, după același model ca imaginile făcute de `scripts/share-images`
 * (`SHARE_MODEL`): fundal bleumarin, sigla reală, titlul în Onest, Habi standard auriu lângă adresa site-ului și, în dreapta,
 * coperta articolului (`blogCover`: cea aleasă pentru adresa lui sau cea făcută din categorie), cu eticheta „Exemplu”.
 */
export async function renderBlogShareImage(input: {
  title: string;
  slug?: string | null;
  /** Păstrat pentru apelurile existente; coperta se desenează, nu vine dintr-o poză. */
  coverUrl?: string | null;
  category?: string | null;
}): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = SHARE_W;
  canvas.height = SHARE_H;
  const ctx = canvas.getContext("2d")!;
  const category = input.category?.trim() || "Blog";
  const cover = blogCover({ slug: input.slug ?? "", title: input.title, category });
  const [top, bottom, paths] = HB_GLYPHS[cover.glyph];
  const rowGlyphs = [...new Set([...(cover.first.rows ?? []), ...(cover.second.rows ?? [])].map((row) => row.glyph))];
  const { habiStandaloneDataUrl } = await import("@/lib/habi/habi-standalone");
  // Fontul trebuie încărcat înainte de primul text; altfel canvasul scrie cu fontul sistemului.
  const fonts = document.fonts ? Promise.all([400, 500, 600].map((weight) => document.fonts.load(`${weight} 20px Onest`))).catch(() => []) : Promise.resolve([]);
  const [glyph, logo, habi, , ...rowIcons] = await Promise.all([
    loadImage(glyphSvgUrl(paths, bottom)),
    loadImage(BLOG_SHARE_LOGO),
    loadImage(habiStandaloneDataUrl()),
    fonts,
    ...rowGlyphs.map((key) => loadImage(glyphSvgUrl(HB_GLYPHS[key][2], HB_GLYPHS[key][1]))),
  ]);
  const icons = new Map(rowGlyphs.map((key, index) => [key, rowIcons[index] ?? null] as const));

  ctx.fillStyle = "#152432";
  ctx.fillRect(0, 0, SHARE_W, SHARE_H);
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
  // Cele două carduri albe ale copertei, ca pe site: primul sus, al doilea jos.
  ctx.font = `500 15px ${SANS}`;
  const measure: Measure = (s) => ctx.measureText(s).width;
  const w1 = cw * 0.62;
  const w2 = cw * 0.58;
  const first = cardLayout(measure, cover.first, w1);
  const second = cardLayout(measure, cover.second, w2);
  drawCard(ctx, cover.first, cx + cw * 0.07, cy + ch * 0.1, w1, icons, first);
  drawCard(ctx, cover.second, cx + cw * 0.17, cy + ch * 0.91 - second.height, w2, icons, second);
  // Eticheta „Exemplu”, ca pe site: ce scrie pe carduri nu sunt date reale.
  ctx.fillStyle = "rgba(14,30,43,.82)";
  ctx.beginPath();
  ctx.roundRect(cx + cw - 78, cy + 12, 66, 24, 8);
  ctx.fill();
  ctx.fillStyle = "#fff";
  ctx.font = `600 12px ${SANS}`;
  ctx.fillText("Exemplu", cx + cw - 69, cy + 28);

  if (logo) {
    const h = 58;
    ctx.drawImage(logo, 64, 56, Math.round((logo.naturalWidth / logo.naturalHeight) * h) || 190, h);
  }
  // Titlul, micșorat până încape; un cuvânt cu cratimă („AI-ul”) nu se rupe, fiindcă rândurile se taie numai la spații.
  const textWidth = cx - 64 - 48;
  let size = 60;
  let lines: string[] = [];
  ctx.fillStyle = "#e6eaee";
  for (; size >= 30; size -= 2) {
    ctx.font = `600 ${size}px ${SANS}`;
    lines = wrapLines((s) => ctx.measureText(s).width, input.title, textWidth, 9);
    if (lines.length * size * 1.12 <= SHARE_TITLE_MAX) break;
  }
  const block = lines.length * size * 1.12;
  lines.forEach((line, i) => ctx.fillText(line, 64, (SHARE_H - block) / 2 + size * 0.9 + i * size * 1.12 + 2));
  // Habi standard auriu și adresa site-ului, jos în stânga.
  const habiH = 76;
  const habiW = Math.round((habiH * 130) / 160);
  if (habi) ctx.drawImage(habi, 64, SHARE_H - 56 - habiH, habiW, habiH);
  ctx.fillStyle = "#d6a85a";
  ctx.font = `600 24px ${SANS}`;
  ctx.fillText(SHARE_SITE, 64 + (habi ? habiW + 14 : 0), SHARE_H - 56 - habiH / 2 + 8);

  return await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("PNG indisponibil"))), "image/png"),
  );
}
