import { createContext, useContext } from "react";
import type { HbGlyph } from "@/components/icons/HbIcon";

/** Desenul paginii curente, pentru antetul ei: numai pe paginile din meniu sau din filele lui. Modul mic, fără cadrul platformei. */
const PageGlyphContext = createContext<HbGlyph | null>(null);
export const PageGlyphProvider = PageGlyphContext.Provider;
export function usePageGlyph(): HbGlyph | null {
  return useContext(PageGlyphContext);
}
