import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { ExternalLink, Loader2, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useAiFeatures } from "@/hooks/use-ai-features";
import { generateDevelopmentDescription } from "@/lib/ai/development-description/development-description.functions";
import { DESCRIPTION_LENGTHS, DESCRIPTION_TONES, developmentDescriptionFieldOptions, developmentDescriptionValueLabel, type DevelopmentDescriptionResult, type DevelopmentResearchFact } from "@/lib/ai/development-description/schema";
import { developmentDescriptionCreditCost } from "@/lib/ai/development-description/description-cost";
import { developmentPhotos } from "@/lib/developments";
import { compressImage } from "@/lib/storage";

type FieldOptions = ReturnType<typeof developmentDescriptionFieldOptions>;
type Attachment = { mimeType: "image/jpeg"; base64: string; src: string };

async function attachmentFromUrl(url: string): Promise<Attachment | null> {
  try {
    const response = await fetch(url);
    if (!response.ok) return null;
    const blob = await response.blob();
    if (!/^image\/(jpeg|png|webp)$/i.test(blob.type)) return null;
    const { blob: compressed } = await compressImage(new File([blob], "development-photo", { type: blob.type }));
    const buffer = new Uint8Array(await compressed.arrayBuffer());
    let binary = "";
    for (let index = 0; index < buffer.length; index += 0x8000) binary += String.fromCharCode(...buffer.subarray(index, index + 0x8000));
    return { mimeType: "image/jpeg", base64: btoa(binary), src: URL.createObjectURL(compressed) };
  } catch { return null; }
}

export function DevelopmentDescriptionAiButton({ description, getValues, onApply, developmentId, organizationId }: {
  description: string;
  getValues: () => Record<string, unknown>;
  onApply: (description: string) => void;
  developmentId?: string;
  organizationId?: string;
}) {
  const { isLoading: featuresLoading, isEnabled } = useAiFeatures();
  const generate = useServerFn(generateDevelopmentDescription);
  const [open, setOpen] = useState(false);
  const [options, setOptions] = useState<FieldOptions>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [images, setImages] = useState<Attachment[]>([]);
  const [imagesLoading, setImagesLoading] = useState(false);
  const [includedImages, setIncludedImages] = useState<number[]>([]);
  const [tone, setTone] = useState<"professional" | "warm" | "premium">("professional");
  const [length, setLength] = useState<"short" | "medium" | "long">("medium");
  const [research, setResearch] = useState(true);
  const [hasRun, setHasRun] = useState(false);
  const [researchFacts, setResearchFacts] = useState<DevelopmentResearchFact[]>([]);
  const [excludedFacts, setExcludedFacts] = useState<Set<number>>(new Set());
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Extract<DevelopmentDescriptionResult, { ok: true }> | null>(null);

  async function openDialog() {
    const nextOptions = developmentDescriptionFieldOptions(getValues());
    setOptions(nextOptions);
    setSelected(nextOptions.filter(option => option.checked).map(option => option.key));
    setResult(null); setError(null); setResearch(true); setHasRun(false); setResearchFacts([]); setExcludedFacts(new Set());
    setImages([]); setIncludedImages([]); setOpen(true);
    if (!developmentId) return;
    setImagesLoading(true);
    try {
      const photos = await developmentPhotos(developmentId);
      const urls = photos.slice(0, 20).map(photo => photo.src).filter((src): src is string => Boolean(src));
      const loaded = (await Promise.all(urls.map(attachmentFromUrl))).filter((image): image is Attachment => Boolean(image));
      setImages(loaded); setIncludedImages(loaded.map((_, index) => index));
    } catch { setError("Fotografiile nu au putut fi încărcate. Poți genera din câmpuri sau încerca din nou."); }
    finally { setImagesLoading(false); }
  }

  async function run() {
    setPending(true); setError(null);
    const raw = getValues();
    const allowed = new Set([...options.map(option => option.key), "developer_website"]);
    const fields = Object.fromEntries(Object.entries(raw).filter(([key, value]) => allowed.has(key) && (typeof value === "string" || typeof value === "number" || typeof value === "boolean" || Array.isArray(value) && value.every(item => typeof item === "string"))));
    const researchMode = hasRun && research && researchFacts.length > 0 ? "reuse" : "search";
    const acceptedFacts = researchFacts.filter((_, index) => !excludedFacts.has(index));
    try {
      const response = await generate({ data: {
        ...(organizationId ? { organizationId } : {}), fields, selected,
        images: includedImages.map(index => images[index]).filter((image): image is Attachment => Boolean(image)).map(({ mimeType, base64 }) => ({ mimeType, base64 })),
        tone, length, research, researchMode, researchFacts: researchMode === "reuse" ? acceptedFacts : [],
      } });
      if (!response.ok) { setError(response.message); return; }
      setResult(response); setHasRun(true); setResearchFacts(response.researchFacts); setExcludedFacts(new Set());
    } catch { setError("Descrierea nu a putut fi generată. Încearcă din nou."); }
    finally { setPending(false); }
  }
  function apply(mode: "replace" | "append") {
    if (!result) return;
    onApply(mode === "replace" ? result.content.description : [description.trimEnd(), result.content.description].filter(Boolean).join("\n\n"));
    setOpen(false);
  }
  const credits = developmentDescriptionCreditCost(research);
  if (featuresLoading || !isEnabled("ai_description")) return null;

  return <>
    <Button type="button" variant="outline" size="sm" onClick={() => void openDialog()}><Sparkles className="size-4" />Generează descriere cu AI</Button>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="flex max-h-[90dvh] max-w-4xl flex-col overflow-hidden">
        <DialogHeader><DialogTitle>Generează descrierea ansamblului</DialogTitle><DialogDescription>Alege faptele și fotografiile folosite. Sursele publice rămân separate, iar descrierea se schimbă numai după aprobarea ta.</DialogDescription></DialogHeader>
        <div className="min-h-0 flex-1 space-y-6 overflow-y-auto pr-1">
          <section className="space-y-3"><div className="flex items-center justify-between"><h3 className="text-sm font-medium">Câmpuri folosite</h3><div className="flex gap-2"><Button type="button" variant="ghost" size="sm" onClick={() => setSelected(options.map(option => option.key))}>Bifează tot</Button><Button type="button" variant="ghost" size="sm" onClick={() => setSelected([])}>Debifează tot</Button></div></div>
            <div className="grid gap-3 sm:grid-cols-2">{options.map(option => <label key={option.key} className="flex items-start gap-3 rounded-md border border-border p-3"><Checkbox checked={selected.includes(option.key)} onCheckedChange={checked => setSelected(current => checked === true ? [...new Set([...current, option.key])] : current.filter(key => key !== option.key))} /><span className="min-w-0 text-sm"><span className="block font-medium">{option.label}</span><span className="block truncate text-xs text-muted-foreground">{developmentDescriptionValueLabel(option.value)}</span></span></label>)}</div>
          </section>
          <section className="space-y-3"><div className="flex items-center gap-2"><h3 className="text-sm font-medium">Fotografii folosite</h3><span className="text-xs text-muted-foreground">Maximum 20</span></div>
            {imagesLoading ? <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />Se pregătesc fotografiile…</p> : images.length ? <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{images.map((image, index) => <label key={image.src} className="space-y-2 rounded-md border border-border p-2"><img src={image.src} alt={`Fotografia ${index + 1}`} className="aspect-[4/3] w-full rounded object-cover" /><span className="flex items-center gap-2 text-xs"><Checkbox checked={includedImages.includes(index)} onCheckedChange={checked => setIncludedImages(current => checked === true ? [...current, index].sort() : current.filter(item => item !== index))} />Fotografia {index + 1}</span></label>)}</div> : <p className="text-sm text-muted-foreground">{developmentId ? "Nu există fotografii disponibile." : "Fotografiile pot fi folosite după salvarea și încărcarea lor în ansamblu."}</p>}
          </section>
          <section className="space-y-3 rounded-md border border-border p-4"><div className="flex items-start justify-between gap-4"><div><Label htmlFor="development-ai-research">Caută informații publice despre ansamblu</Label><p className="mt-1 text-xs text-muted-foreground">Gemini caută conceptul, arhitectura, dotările și vecinătățile. Prețurile, contactele și portalurile sunt eliminate.</p></div><Switch id="development-ai-research" checked={research} onCheckedChange={setResearch} /></div></section>
          <div className="grid gap-4 sm:grid-cols-2"><div className="space-y-2"><Label>Ton</Label><Select value={tone} onValueChange={value => setTone(value as typeof tone)}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{Object.entries(DESCRIPTION_TONES).map(([key, label]) => <SelectItem key={key} value={key}>{label}</SelectItem>)}</SelectContent></Select></div><div className="space-y-2"><Label>Lungime</Label><Select value={length} onValueChange={value => setLength(value as typeof length)}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{Object.entries(DESCRIPTION_LENGTHS).map(([key, count]) => <SelectItem key={key} value={key}>{key === "short" ? "Scurt" : key === "medium" ? "Mediu" : "Lung"} · circa {count} caractere</SelectItem>)}</SelectContent></Select></div></div>
          {!result && !pending ? <Button type="button" disabled={imagesLoading} onClick={() => void run()}><Sparkles className="size-4" />Generează · {credits} credite</Button> : null}
          {pending ? <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />{research && !hasRun ? "Se cercetează și se generează descrierea…" : "Se generează descrierea…"}</p> : null}
          {error ? <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">{error}</p> : null}
          {result ? <section className="space-y-4"><h3 className="text-sm font-medium">Previzualizare</h3><Textarea aria-label="Descriere propusă" readOnly rows={10} value={result.content.description} />
            {result.researchFacts.length ? <div className="space-y-3 rounded-md border border-border p-4"><h4 className="text-sm font-medium">Informații găsite pe internet</h4><p className="text-xs text-muted-foreground">Verifică sursele. Debifează o informație și regenerează pentru a o exclude.</p>{result.researchFacts.map((fact, index) => <div key={`${fact.text}-${index}`} className="flex items-start gap-3 rounded-md bg-muted/40 p-3"><Checkbox aria-label={`Folosește informația ${index + 1}`} checked={!excludedFacts.has(index)} onCheckedChange={checked => setExcludedFacts(current => { const next = new Set(current); if (checked === true) next.delete(index); else next.add(index); return next; })} /><div className="min-w-0 text-sm"><p>{fact.text}</p><div className="mt-2 flex flex-wrap gap-2">{fact.sources.map((source, sourceIndex) => <a key={source.url} href={source.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-primary underline underline-offset-2">{source.title || `Sursa ${sourceIndex + 1}`}<ExternalLink className="size-3" /></a>)}</div></div></div>)}</div> : null}
            {result.warnings.length ? <div className="rounded-md border border-warning/40 bg-warning/10 p-3 text-sm text-warning-foreground"><p className="font-medium">Verifică textul înainte de aplicare.</p><ul className="mt-1 list-disc pl-5">{result.warnings.map(warning => <li key={warning}>{warning}</li>)}</ul></div> : null}
          </section> : null}
        </div>
        {result ? <DialogFooter className="flex-col gap-2 sm:flex-row"><Button type="button" variant="outline" disabled={pending} onClick={() => void run()}><Sparkles className="size-4" />Regenerează · {credits} credite</Button><Button type="button" variant="outline" onClick={() => apply("append")}>Adaugă la final</Button><Button type="button" onClick={() => apply("replace")}>Înlocuiește</Button></DialogFooter> : null}
      </DialogContent>
    </Dialog>
  </>;
}
