import { createContext, useContext } from "react";
import type { HbGlyph } from "@/components/icons/HbIcon";

/** Desenul paginii curente, pentru antetul ei: numai pe paginile din meniu sau din filele lui. Modul mic, fără cadrul platformei. */
const PageGlyphContext = createContext<HbGlyph | null>(null);
export const PageGlyphProvider = PageGlyphContext.Provider;
export function usePageGlyph(): HbGlyph | null {
  return useContext(PageGlyphContext);
}

/** Filele paginii curente, date de cadru și așezate de antet sub titlu (în model, acolo stau filtrele). */
export type PageTabs = { pathname: string; item: { label: string; to: unknown; tabs?: unknown } | undefined };
const PageTabsContext = createContext<PageTabs | null>(null);
export const PageTabsProvider = PageTabsContext.Provider;
export function usePageTabs(): PageTabs | null {
  return useContext(PageTabsContext);
}
