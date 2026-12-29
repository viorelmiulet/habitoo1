import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, RefreshCw, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAiFeatures } from "@/hooks/use-ai-features";
import { supabase } from "@/integrations/supabase/client";
import { compressImage, signedUrls, MEDIA_BUCKET } from "@/lib/storage";
import { generateListingDescription } from "@/lib/ai/description/description.functions";
import { applyDescriptionPreview, descriptionFieldOptions, descriptionValueLabel, DESCRIPTION_MAX_PHOTOS, DESCRIPTION_IMAGE_EDGE, DESCRIPTION_TONES, type DescriptionInput, type DescriptionResult } from "@/lib/ai/description/schema";
import { defaultPortalDescriptionLength } from "@/lib/property-portal-texts";

type Props = { title: string; description: string; getValues: () => Record<string, unknown>; photos?: File[]; propertyId?: string; onApply: (value: { title: string; description: string }) => void; portal?: DescriptionInput["portal"]; buttonLabel?: string; allowAppend?: boolean };
const NO_PHOTOS: File[] = [];
async function prepareImage(file: File) {
  const { blob } = await compressImage(file, DESCRIPTION_IMAGE_EDGE, 0.78);
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return { mimeType: "image/jpeg" as const, base64: btoa(binary) };
}

export function DescriptionAiButton({ title, description, getValues, photos = NO_PHOTOS, propertyId, onApply, portal, buttonLabel = "Generează descriere cu AI", allowAppend = true }: Props) {
  const { isEnabled, isLoading } = useAiFeatures();
  const run = useServerFn(generateListingDescription);
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [fields, setFields] = useState<Record<string, unknown>>({});
  const [selected, setSelected] = useState<string[]>([]);
  const [excludedPhotos, setExcludedPhotos] = useState<string[]>([]);
  const [tone, setTone] = useState<DescriptionInput["tone"]>("professional");
  const [length, setLength] = useState<DescriptionInput["length"]>(portal ? defaultPortalDescriptionLength(portal.id) : "medium");
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const session = useRef(0);
  const [result, setResult] = useState<DescriptionResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [localPreviews, setLocalPreviews] = useState<string[]>([]);
  const latest = useRef({ title, description }); latest.current = { title, description };
  useEffect(() => {
    if (!open || propertyId) return;
    const urls = photos.slice(0, DESCRIPTION_MAX_PHOTOS).map(f => URL.createObjectURL(f));
    setLocalPreviews(urls);
    return () => urls.forEach(url => URL.revokeObjectURL(url));
  }, [open, propertyId, photos]);
  const gallery = useQuery({
    queryKey: ["description-ai-photos", propertyId], enabled: open && Boolean(propertyId) && isEnabled("ai_description"),
    queryFn: async () => {
      if (!propertyId) return [];
      const { data, error: e } = await supabase.from("property_images").select("id,storage_path,url,position").eq("property_id", propertyId).eq("is_confidential", false).order("position", { ascending: true }).limit(DESCRIPTION_MAX_PHOTOS);
      if (e) throw new Error("Fotografiile nu au putut fi încărcate.");
      const signed = await signedUrls(MEDIA_BUCKET, (data ?? []).flatMap(i => i.storage_path ? [i.storage_path] : []));
      return (data ?? []).flatMap(i => { const url = i.storage_path ? signed[i.storage_path] : i.url; return url ? [{ id: i.id, url }] : []; });
    },
  });
  if (isLoading || !isEnabled("ai_description")) return null;
  const options = descriptionFieldOptions(fields);
  const imageRows = propertyId ? gallery.data ?? [] : photos.slice(0, DESCRIPTION_MAX_PHOTOS).map((_, i) => ({ id: `local-${i}`, url: localPreviews[i] ?? "" }));
  const chosenImages = imageRows.filter(i => !excludedPhotos.includes(i.id));
  const invalidatePreview = () => { setResult(null); setError(null); };
  const generate = async () => {
    if (inFlight.current) return;
    inFlight.current = true; setBusy(true); setError(null);
    const generationSession = session.current;
    try {
      const files = propertyId ? await Promise.all(chosenImages.map(async (image, i) => {
        const response = await fetch(image.url, { signal: AbortSignal.timeout(8000) });
        if (!response.ok || !(response.headers.get("content-type") ?? "").startsWith("image/")) throw new Error("O fotografie nu este disponibilă. Exclude-o și încearcă din nou.");
        const blob = await response.blob();
        return new File([blob], `poza-${i}.jpg`, { type: blob.type });
      })) : photos.slice(0, DESCRIPTION_MAX_PHOTOS).filter((_, i) => !excludedPhotos.includes(`local-${i}`));
      const images = await Promise.all(files.map(prepareImage));
      const values = Object.fromEntries(selected.flatMap(k => fields[k] != null ? [[k, fields[k]]] : [])) as DescriptionInput["fields"];
      for (const [price, currency] of [["sale_price", "sale_currency"], ["rent_price", "rent_currency"]]) if (price && currency && selected.includes(price) && typeof fields[currency] === "string") values[currency] = fields[currency];
      const response = await run({ data: { fields: values, selected, images, tone, length, ...(portal ? { portal } : {}) } });
      if (session.current === generationSession) setResult(response);
    } catch (e) {
      if (session.current === generationSession) setError(e instanceof Error ? e.message : "Descrierea nu a putut fi generată.");
    } finally { inFlight.current = false; setBusy(false); void queryClient.invalidateQueries({ queryKey: ["ai-credits"] }); }
  };
  const preview = result?.ok ? result : null;
  const apply = (mode: "replace" | "append") => {
    if (!preview?.valid || busy) return;
    onApply(applyDescriptionPreview(latest.current, preview.content, mode));
    session.current++; setOpen(false); setResult(null);
  };
  return <>
    <Button type="button" variant="outline" size="sm" onClick={() => {
      session.current++; const values = getValues(); setFields(values); setSelected(descriptionFieldOptions(values).filter(f => f.checked).map(f => f.key));
      setExcludedPhotos([]); setResult(null); setError(null); setOpen(true);
    }}><Sparkles className="size-4" />{buttonLabel}</Button>
    <Dialog open={open} onOpenChange={value => { if (!busy) { session.current++; setOpen(value); } }}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-4xl" aria-describedby={undefined}>
        <DialogHeader><DialogTitle>{portal ? `Generează cu AI pentru ${portal.name}` : "Generează descriere cu AI"}</DialogTitle></DialogHeader>
        <fieldset disabled={busy} className="min-w-0 space-y-4">
          <section className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-medium">Câmpuri</h3><div className="flex gap-1"><Button type="button" size="sm" variant="ghost" onClick={() => { setSelected([]); invalidatePreview(); }}>Debifează tot</Button><Button type="button" size="sm" variant="ghost" onClick={() => { setSelected(options.map(f => f.key)); invalidatePreview(); }}>Bifează tot</Button></div></div>
            <div className="grid max-h-64 gap-2 overflow-y-auto sm:grid-cols-2">
              {options.map(field => <label key={field.key} className="flex min-w-0 items-start gap-2 rounded-control border border-border p-2 text-sm"><Checkbox aria-label={field.label} checked={selected.includes(field.key)} onCheckedChange={checked => { setSelected(s => checked ? [...s, field.key] : s.filter(k => k !== field.key)); invalidatePreview(); }} /><span className="min-w-0 break-words"><span className="font-medium">{field.label}:</span> {descriptionValueLabel(field.key, field.value)}</span></label>)}
            </div>
          </section>
          <section className="space-y-2"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-medium">Fotografii · {chosenImages.length}/{imageRows.length}</h3><div className="flex gap-1"><Button type="button" size="sm" variant="ghost" onClick={() => { setExcludedPhotos([]); invalidatePreview(); }}>Toate</Button><Button type="button" size="sm" variant="ghost" onClick={() => { setExcludedPhotos(imageRows.map(i => i.id)); invalidatePreview(); }}>Niciuna</Button></div></div>
            {propertyId && gallery.isLoading ? <Loader2 className="size-4 animate-spin" /> : null}
            {gallery.error ? <p role="alert" className="text-sm text-destructive">Fotografiile nu au putut fi încărcate.</p> : null}
            <div className="grid grid-cols-4 gap-2 sm:grid-cols-8">{imageRows.map((image, i) => <label key={image.id} className="relative block aspect-[4/3] overflow-hidden rounded-control border border-border"><img src={image.url} alt={`Fotografia ${i + 1}`} className="size-full object-cover" /><Checkbox className="absolute left-1 top-1 bg-background" aria-label={`Include fotografia ${i + 1}`} checked={!excludedPhotos.includes(image.id)} onCheckedChange={checked => { setExcludedPhotos(s => checked ? s.filter(id => id !== image.id) : [...s, image.id]); invalidatePreview(); }} /></label>)}</div>
          </section>
          <div className="grid gap-3 sm:grid-cols-2"><div className="space-y-1"><Label>Ton</Label><Select value={tone} onValueChange={v => { if (v === "professional" || v === "warm" || v === "premium") setTone(v); invalidatePreview(); }}><SelectTrigger aria-label="Ton"><SelectValue /></SelectTrigger><SelectContent>{Object.entries(DESCRIPTION_TONES).map(([key, label]) => <SelectItem key={key} value={key}>{label}</SelectItem>)}</SelectContent></Select></div>
            <div className="space-y-1"><Label>Lungime</Label><Select value={length} onValueChange={v => { if (v === "short" || v === "medium" || v === "long") setLength(v); invalidatePreview(); }}><SelectTrigger aria-label="Lungime"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="short">Scurtă · ~600 de caractere</SelectItem><SelectItem value="medium">Medie · ~1.200 de caractere</SelectItem><SelectItem value="long">Lungă · ~2.000 de caractere</SelectItem></SelectContent></Select></div></div>
        </fieldset>
        {error || result && !result.ok ? <p role="alert" className="text-sm text-destructive">{error ?? (result && !result.ok ? result.message : "")}</p> : null}
        {preview ? <section className="space-y-2 border-t border-border pt-3" aria-label="Previzualizare descriere">
          {!preview.valid ? <div role="alert" className="space-y-1 text-sm text-destructive"><p>Textul nu a trecut verificarea după regenerare.</p>{preview.warnings.map(w => <p key={w}>{w}</p>)}</div> : null}
          <Label htmlFor="description-ai-title">Titlu propus</Label><Input id="description-ai-title" readOnly value={preview.content.title} />
          <Label htmlFor="description-ai-body">Descriere propusă</Label><Textarea id="description-ai-body" readOnly value={preview.content.description} rows={8} />
          <div className="flex flex-wrap gap-2"><Button type="button" disabled={!preview.valid || busy} onClick={() => apply("replace")}>Înlocuiește</Button>{allowAppend ? <Button type="button" variant="outline" disabled={!preview.valid || busy} onClick={() => apply("append")}>Adaugă la final</Button> : null}<Button type="button" variant="ghost" disabled={busy} onClick={() => void generate()}>{busy ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}Regenerează</Button></div>
        </section> : <Button type="button" disabled={busy || !selected.length && !chosenImages.length || Boolean(propertyId && gallery.isLoading)} onClick={() => void generate()}>{busy ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}{busy ? "Se generează…" : "Generează"}</Button>}
      </DialogContent>
    </Dialog>
  </>;
}