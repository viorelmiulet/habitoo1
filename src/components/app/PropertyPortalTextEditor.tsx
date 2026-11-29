import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/sonner";
import { DescriptionAiButton } from "@/components/app/ai/DescriptionAiButton";
import { getPropertyPortalTexts, savePropertyPortalTexts } from "@/lib/property-portal-texts.functions";
import { defaultPortalDescriptionLength, portalAiTextLimits, portalTextLimits, type PropertyPortalText } from "@/lib/property-portal-texts";
import { notifyProperstarFeedChanged } from "@/lib/portals/properstar-cache";

export type PortalTextTarget = { portalId: string; portalName: string };
const emptyText = (portalKey: string): PropertyPortalText => ({ portalKey, title: "", description: "", enabled: false });
const avoidText = (text: { title: string; description: string }) => ({ title: text.title.slice(0, 120), description: text.description.slice(0, 6000) });

/** Editorul unui singur portal; generarea și modificarea rămân ciorne până la salvare. */
export function PropertyPortalTextEditor({ propertyId, organizationId, portal, disabled }: {
  propertyId: string;
  organizationId?: string;
  portal: PortalTextTarget;
  disabled: boolean;
}) {
  const queryClient = useQueryClient();
  const load = useServerFn(getPropertyPortalTexts);
  const save = useServerFn(savePropertyPortalTexts);
  const queryKey = ["property-portal-texts", organizationId, propertyId] as const;
  const query = useQuery({ queryKey, queryFn: () => load({ data: { propertyId, ...(organizationId ? { organizationId } : {}) } }) });
  const [draft, setDraft] = useState<PropertyPortalText>(() => emptyText(portal.portalId));
  const [saving, setSaving] = useState(false);
  const saved = useMemo(() => query.data?.texts.find(text => text.portalKey === portal.portalId) ?? emptyText(portal.portalId), [query.data, portal.portalId]);
  useEffect(() => { setDraft(saved); }, [saved]);
  useEffect(() => { setDraft(emptyText(portal.portalId)); }, [propertyId, portal.portalId]);

  if (query.isLoading) return <p className="mt-3 text-xs text-muted-foreground"><Loader2 className="inline size-3 animate-spin" /> Se încarcă textul portalului…</p>;
  if (query.error || !query.data) return <p role="alert" className="mt-3 text-xs text-destructive">Textul portalului nu a putut fi încărcat.</p>;

  const limits = portalTextLimits(portal.portalId);
  const dirty = draft.enabled !== saved.enabled || draft.title !== saved.title || draft.description !== saved.description;
  const hasText = Boolean(draft.title.trim() || draft.description.trim());
  const otherTexts = [
    avoidText(query.data.general),
    ...query.data.texts.filter(text => text.portalKey !== portal.portalId).map(avoidText),
  ];
  const update = (patch: Partial<PropertyPortalText>) => setDraft(current => ({ ...current, ...patch }));
  const saveDraft = async () => {
    if (!dirty || saving || disabled) return;
    setSaving(true);
    try {
      const result = await save({ data: { propertyId, ...(organizationId ? { organizationId } : {}), texts: [draft] } });
      toast.success(result.queued.length ? `Text salvat. Actualizarea pentru ${portal.portalName} a fost programată.` : "Textul portalului a fost salvat.");
      await queryClient.invalidateQueries({ queryKey });
      notifyProperstarFeedChanged();
      void queryClient.invalidateQueries({ queryKey: ["property-publish-jobs"] });
      void queryClient.invalidateQueries({ queryKey: ["property-portals-selection"] });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Textul portalului nu a putut fi salvat.");
    } finally { setSaving(false); }
  };
  const saveButton = dirty ? <Button type="button" size="sm" disabled={saving || disabled} onClick={() => void saveDraft()}>
    {saving ? <Loader2 className="size-4 animate-spin" /> : null}{saving ? "Se salvează…" : "Salvează textul"}
  </Button> : null;

  return <section aria-label={`Text propriu pentru ${portal.portalName}`} className="relative z-20 mt-3 space-y-3 border-t border-border pt-3">
    <label className="flex cursor-pointer items-center gap-2 text-xs font-medium" htmlFor={`portal-text-enabled-${portal.portalId}`}>
      <Checkbox id={`portal-text-enabled-${portal.portalId}`} checked={draft.enabled} disabled={disabled || saving} onCheckedChange={checked => update({ enabled: checked === true })} />
      Titlu și descriere diferite
    </label>
    {!draft.enabled ? <div className="flex flex-wrap items-center gap-2">
      <p className="min-w-0 flex-1 text-xs text-muted-foreground">{hasText ? "Se trimite textul anunțului. Textul personalizat rămâne salvat." : "Portalul primește titlul și descrierea anunțului."}</p>
      {saveButton}
    </div> : null}
    {draft.enabled ? <fieldset disabled={disabled || saving} className="min-w-0 space-y-3">
      <div className="flex justify-end"><DescriptionAiButton
        title={draft.title} description={draft.description} propertyId={propertyId}
        getValues={() => query.data?.fields ?? {}} buttonLabel="Generează cu AI" allowAppend={false}
        portal={{
          id: portal.portalId, name: portal.portalName, ...portalAiTextLimits(portal.portalId), avoidTexts: otherTexts,
          sourceDescription: query.data!.general.description, locationPrecise: query.data!.locationPrecise,
          ...(query.data!.development ? { development: query.data!.development } : {}),
        }}
        onApply={value => update(value)}
      /></div>
      <div className="space-y-1"><div className="flex justify-between gap-2"><Label htmlFor={`portal-text-title-${portal.portalId}`}>Titlu propriu</Label><span className="text-xs text-muted-foreground">{draft.title.length}/{limits.titleMax}</span></div>
        <Input id={`portal-text-title-${portal.portalId}`} value={draft.title} maxLength={limits.titleMax} placeholder={query.data.general.title} onChange={event => update({ title: event.target.value })} /></div>
      <div className="space-y-1"><div className="flex justify-between gap-2"><Label htmlFor={`portal-text-description-${portal.portalId}`}>Descriere proprie</Label><span className="text-xs text-muted-foreground">{draft.description.length}/{limits.descriptionMax}</span></div>
        <Textarea id={`portal-text-description-${portal.portalId}`} rows={5} value={draft.description} maxLength={limits.descriptionMax} placeholder={query.data.general.description || "Folosește descrierea generală"} onChange={event => update({ description: event.target.value })} /></div>
      <div className="flex flex-wrap items-center gap-2">{saveButton}<span className="text-xs text-muted-foreground">Generarea nu salvează automat. Lungime recomandată: {defaultPortalDescriptionLength(portal.portalId) === "short" ? "scurtă" : "medie"}.</span></div>
    </fieldset> : null}
  </section>;
}
