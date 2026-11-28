import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/sonner";
import { DescriptionAiButton } from "@/components/app/ai/DescriptionAiButton";
import { generateListingDescription } from "@/lib/ai/description/description.functions";
import { descriptionFieldOptions, type DescriptionResult } from "@/lib/ai/description/schema";
import { getPropertyPortalTexts, savePropertyPortalTexts } from "@/lib/property-portal-texts.functions";
import { defaultPortalDescriptionLength, portalsWithoutOwnText, portalAiTextLimits, portalTextLimits, type PropertyPortalText } from "@/lib/property-portal-texts";
import { notifyProperstarFeedChanged } from "@/lib/portals/properstar-cache";
import { useAiFeatures } from "@/hooks/use-ai-features";

export type PortalTextTarget = { portalId: string; portalName: string };
type Drafts = Record<string, PropertyPortalText>;
type Proposal = { portal: PortalTextTarget; result: DescriptionResult; accepted: boolean; ignored: boolean };
const emptyText = (portalKey: string): PropertyPortalText => ({ portalKey, title: "", description: "" });
const avoidText = (text: { title: string; description: string }) => ({ title: text.title.slice(0, 120), description: text.description.slice(0, 6000) });

export function PropertyPortalTextsPanel({ propertyId, organizationId, portals, canManage, bulkOpen, onBulkOpenChange }: {
  propertyId: string;
  organizationId?: string;
  portals: PortalTextTarget[];
  canManage: boolean;
  bulkOpen: boolean;
  onBulkOpenChange: (open: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const { isEnabled, isLoading: aiLoading } = useAiFeatures();
  const aiAvailable = !aiLoading && isEnabled("ai_description");
  const load = useServerFn(getPropertyPortalTexts);
  const save = useServerFn(savePropertyPortalTexts);
  const generate = useServerFn(generateListingDescription);
  const query = useQuery({
    queryKey: ["property-portal-texts", organizationId, propertyId],
    queryFn: () => load({ data: { propertyId, ...(organizationId ? { organizationId } : {}) } }),
    enabled: portals.length > 0,
  });
  const [drafts, setDrafts] = useState<Drafts>({});
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const inFlight = useRef(false);
  useEffect(() => {
    if (!query.data) return;
    setDrafts(Object.fromEntries(query.data.texts.map(text => [text.portalKey, text])));
  }, [query.data]);
  useEffect(() => { setProposals([]); }, [propertyId]);

  const saved = useMemo<Drafts>(() => Object.fromEntries((query.data?.texts ?? []).map(text => [text.portalKey, text])), [query.data]);
  const selected = portals.map(portal => ({ portal, text: drafts[portal.portalId] ?? emptyText(portal.portalId) }));
  const targets = portalsWithoutOwnText(portals, drafts);
  const dirty = selected.filter(({ portal, text }) => {
    const before = saved[portal.portalId] ?? emptyText(portal.portalId);
    return text.title !== before.title || text.description !== before.description;
  });
  if (!portals.length) return null;

  const update = (portalKey: string, patch: Partial<PropertyPortalText>) => setDrafts(current => ({
    ...current, [portalKey]: { ...(current[portalKey] ?? emptyText(portalKey)), ...patch },
  }));
  const otherTexts = (except: string) => [
    ...(query.data ? [avoidText(query.data.general)] : []),
    ...Object.entries(drafts).filter(([key]) => key !== except).map(([, text]) => avoidText(text)),
  ];
  const generateAll = async () => {
    if (inFlight.current || !query.data || !targets.length || !aiAvailable) return;
    inFlight.current = true; setGenerating(true);
    const fields = query.data.fields;
    const selectedFields = descriptionFieldOptions(fields).filter(field => field.checked).map(field => field.key);
    const values = Object.fromEntries(selectedFields.flatMap(key => fields[key] != null ? [[key, fields[key]]] : []));
    const initial: Proposal[] = [];
    const avoid = [avoidText(query.data.general), ...Object.values(drafts).filter(text => text.title.trim() || text.description.trim()).map(avoidText)];
    for (const portal of targets) {
      const limits = portalTextLimits(portal.portalId);
      let result: DescriptionResult;
      try {
        result = await generate({ data: {
          fields: values, selected: selectedFields, images: [], tone: "professional", length: defaultPortalDescriptionLength(portal.portalId),
          portal: { id: portal.portalId, name: portal.portalName, ...portalAiTextLimits(portal.portalId), avoidTexts: avoid.map(avoidText) },
        } });
      } catch (error) {
        result = { ok: false, message: error instanceof Error ? error.message : "Textul nu a putut fi generat." };
      }
      initial.push({ portal, result, accepted: false, ignored: false });
      setProposals([...initial]);
      if (result.ok && result.valid) avoid.push(avoidText(result.content));
    }
    inFlight.current = false; setGenerating(false);
    void queryClient.invalidateQueries({ queryKey: ["ai-credits"] });
  };
  const accept = (proposal: Proposal) => {
    if (!proposal.result.ok || !proposal.result.valid) return;
    update(proposal.portal.portalId, { title: proposal.result.content.title, description: proposal.result.content.description });
    setProposals(current => current.map(item => item.portal.portalId === proposal.portal.portalId ? { ...item, accepted: true, ignored: false } : item));
  };
  const acceptAll = () => proposals.filter(item => item.result.ok && item.result.valid && !item.ignored).forEach(accept);
  const saveDirty = async () => {
    if (!dirty.length || saving) return;
    setSaving(true);
    try {
      const result = await save({ data: { propertyId, ...(organizationId ? { organizationId } : {}), texts: dirty.map(({ text }) => text) } });
      toast.success(result.queued.length ? `Texte salvate. Actualizarea a fost programată pentru ${result.queued.length} portal(uri).` : "Textele pe portaluri au fost salvate.");
      await queryClient.invalidateQueries({ queryKey: ["property-portal-texts", organizationId, propertyId] });
      notifyProperstarFeedChanged();
      void queryClient.invalidateQueries({ queryKey: ["property-publish-jobs"] });
      void queryClient.invalidateQueries({ queryKey: ["property-portals-selection"] });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Textele nu au putut fi salvate.");
    } finally { setSaving(false); }
  };

  return <section className="space-y-3 rounded-[14px] border border-border bg-card p-4" aria-labelledby="portal-texts-title">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h2 id="portal-texts-title" className="text-base font-bold">Titluri și descrieri diferite pe portaluri</h2><p className="mt-1 text-xs text-muted-foreground">Câmpurile goale folosesc textul general. Generarea și acceptarea nu salvează automat.</p></div>
      {canManage && aiAvailable && targets.length ? <Button type="button" variant="outline" size="sm" onClick={() => onBulkOpenChange(true)}><Sparkles className="size-4" />Generează pentru toate portalurile selectate</Button> : null}
    </div>
    {query.isLoading ? <p className="text-sm text-muted-foreground"><Loader2 className="inline size-4 animate-spin" /> Se încarcă textele…</p> : null}
    {query.error ? <p role="alert" className="text-sm text-destructive">Textele pe portaluri nu au putut fi încărcate.</p> : null}
    {query.data ? <div className="space-y-3">{selected.map(({ portal, text }) => {
      const limits = portalTextLimits(portal.portalId);
      return <details key={portal.portalId} className="rounded-[12px] border border-border p-3" open={Boolean(text.title || text.description)}>
        <summary className="cursor-pointer text-sm font-semibold">Titlu și descriere pentru {portal.portalName}</summary>
        <fieldset disabled={!canManage || saving} className="mt-3 space-y-3">
          <div className="flex justify-end"><DescriptionAiButton
            title={text.title} description={text.description} propertyId={propertyId}
            getValues={() => query.data?.fields ?? {}} buttonLabel="Generează cu AI" allowAppend={false}
            portal={{ id: portal.portalId, name: portal.portalName, ...portalAiTextLimits(portal.portalId), avoidTexts: otherTexts(portal.portalId) }}
            onApply={value => update(portal.portalId, value)}
          /></div>
          <div className="space-y-1"><div className="flex justify-between gap-2"><Label htmlFor={`portal-text-title-${portal.portalId}`}>Titlu propriu</Label><span className="text-xs text-muted-foreground">{text.title.length}/{limits.titleMax}</span></div>
            <Input id={`portal-text-title-${portal.portalId}`} value={text.title} maxLength={limits.titleMax} placeholder={query.data.general.title} onChange={event => update(portal.portalId, { title: event.target.value })} /></div>
          <div className="space-y-1"><div className="flex justify-between gap-2"><Label htmlFor={`portal-text-description-${portal.portalId}`}>Descriere proprie</Label><span className="text-xs text-muted-foreground">{text.description.length}/{limits.descriptionMax}</span></div>
            <Textarea id={`portal-text-description-${portal.portalId}`} rows={5} value={text.description} maxLength={limits.descriptionMax} placeholder={query.data.general.description || "Folosește descrierea generală"} onChange={event => update(portal.portalId, { description: event.target.value })} /></div>
        </fieldset>
      </details>;
    })}</div> : null}
    {canManage && dirty.length ? <div className="flex flex-wrap items-center gap-2"><Button type="button" disabled={saving} onClick={() => void saveDirty()}>{saving ? <Loader2 className="size-4 animate-spin" /> : null}{saving ? "Se salvează…" : `Salvează textele (${dirty.length})`}</Button><span className="text-xs text-muted-foreground">Portalurile deja publicate primesc o actualizare în fundal.</span></div> : null}

    <Dialog open={bulkOpen} onOpenChange={open => { if (!generating) onBulkOpenChange(open); }}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-4xl" aria-describedby="portal-bulk-description">
        <DialogHeader><DialogTitle>Generează pentru toate portalurile selectate</DialogTitle><DialogDescription id="portal-bulk-description">Se propun texte numai pentru portalurile fără text propriu. Fiecare portal consumă o generare; acceptarea nu salvează automat.</DialogDescription></DialogHeader>
        {!proposals.length ? <><p className="text-sm text-muted-foreground">Se folosesc câmpurile completate, cu prețul și adresa debifate implicit. Pentru poze și alte opțiuni, folosește generarea individuală.</p><Button type="button" disabled={generating || !targets.length} onClick={() => void generateAll()}>{generating ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}{generating ? "Se generează…" : `Generează ${targets.length} propuneri`}</Button></> : null}
        {proposals.length ? <div className="space-y-3">
          {proposals.map(proposal => <article key={proposal.portal.portalId} className="space-y-2 rounded-[12px] border border-border p-3">
            <h3 className="font-semibold">{proposal.portal.portalName}</h3>
            {proposal.result.ok ? <>
              <Input aria-label={`Titlu propus pentru ${proposal.portal.portalName}`} readOnly value={proposal.result.content.title} />
              <Textarea aria-label={`Descriere propusă pentru ${proposal.portal.portalName}`} readOnly rows={5} value={proposal.result.content.description} />
              {!proposal.result.valid ? <p role="alert" className="text-sm text-destructive">{proposal.result.warnings.join(" ")}</p> : null}
              <div className="flex gap-2"><Button type="button" size="sm" disabled={!proposal.result.valid || proposal.accepted} onClick={() => accept(proposal)}>{proposal.accepted ? "Acceptat în ciornă" : "Acceptă"}</Button><Button type="button" size="sm" variant="ghost" disabled={proposal.ignored} onClick={() => setProposals(current => current.map(item => item.portal.portalId === proposal.portal.portalId ? { ...item, ignored: true, accepted: false } : item))}>{proposal.ignored ? "Ignorat" : "Ignoră"}</Button></div>
            </> : <p role="alert" className="text-sm text-destructive">{proposal.result.message}</p>}
          </article>)}
          {generating ? <p className="text-sm text-muted-foreground"><Loader2 className="inline size-4 animate-spin" /> Se generează următorul portal…</p> : <div className="flex flex-wrap gap-2"><Button type="button" disabled={!proposals.some(item => item.result.ok && item.result.valid && !item.accepted && !item.ignored)} onClick={acceptAll}>Acceptă toate în ciornă</Button><Button type="button" variant="outline" onClick={() => onBulkOpenChange(false)}>Închide</Button></div>}
        </div> : null}
      </DialogContent>
    </Dialog>
  </section>;
}
