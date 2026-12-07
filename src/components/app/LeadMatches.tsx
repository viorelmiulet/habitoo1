import { WhatsappIcon } from "@/components/icons/WhatsappIcon";
import { WhatsappLink } from "@/components/app/whatsapp/WhatsappLink";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, ExternalLink, Mail, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { MultiOfferButton } from "@/components/app/MultiOfferButton";
import { StatusBadge } from "@/components/app/StatusBadge";
import { InlineLoading } from "@/components/app/LoadingState";
import { formatMoney } from "@/lib/format";
import { matchLabel, matchTone } from "@/lib/matching";
import { toast } from "@/components/ui/sonner";
import { computeLeadMatches, countLeadMatchesForProperty, LEAD_MATCH_STATUSES, type LeadMatch } from "@/lib/lead-matching";
import { brandingFromOrg, materialSignature } from "@/lib/materials";
import { clientOfferLink, matchMessage } from "@/lib/client-messages";

type Lead = Tables<"leads">;

export function useLeadMatches(lead: Lead | null, orgId: string | undefined) {
  return useQuery({
    queryKey: ["lead-matches", lead?.id, lead?.property_id, orgId],
    enabled: Boolean(lead && orgId),
    queryFn: async (): Promise<{ source: Tables<"properties"> | null; matches: LeadMatch[] }> => {
      if (!lead?.property_id) return { source: null, matches: [] };
      const { data: source, error } = await supabase
        .from("properties").select("*").eq("id", lead.property_id).maybeSingle();
      if (error) throw error;
      if (!source) return { source: null, matches: [] };
      const { data: candidates, error: e2 } = await supabase
        .from("properties").select("*")
        .eq("organization_id", orgId as string)
        .eq("transaction_kind", source.transaction_kind)
        .in("status", [...LEAD_MATCH_STATUSES])
        .order("created_at", { ascending: false })
        .limit(500);
      if (e2) throw e2;
      return { source, matches: computeLeadMatches(source, candidates ?? []) };
    },
  });
}

export function LeadMatchesPanel({
  lead,
  data,
  isLoading,
  organization,
}: {
  lead: Lead;
  data: { source: Tables<"properties"> | null; matches: LeadMatch[] } | undefined;
  isLoading: boolean;
  organization: (NonNullable<Parameters<typeof brandingFromOrg>[0]> & { public_hidden_by_admin?: boolean | null }) | null | undefined;
}) {
  const [picked, setPicked] = useState<string[]>([]);
  if (isLoading) return <InlineLoading />;
  if (!data?.source) return <p className="text-xs text-muted-foreground">Lead-ul nu are o proprietate asociată.</p>;
  if (data.matches.length === 0)
    return <p className="text-xs text-muted-foreground">Nicio proprietate cu potrivire de cel puțin 60%.</p>;
  const signature = materialSignature(brandingFromOrg(organization));
  const choices = data.matches.map(({ property: p }) => ({ key: p.id, property: p, link: clientOfferLink(p, organization?.public_hidden_by_admin) }));
  const linkById = new Map(choices.map((c) => [c.key, c.link]));
  // Ordinea bifării decide ce intră în mesaj când sunt mai mult de cinci.
  const pickedChoices = picked.flatMap((id) => choices.filter((c) => c.key === id));
  const canMulti = data.matches.length >= 2 && Boolean((lead.phone ?? "").replace(/[^0-9]/g, ""));
  return (
    <ul className="space-y-2">
      {canMulti ? (
        <li className="flex flex-wrap items-center gap-2 rounded-md border border-border bg-muted/40 p-2">
          <MultiOfferButton
            choices={pickedChoices.length ? pickedChoices : choices}
            selected={pickedChoices.length > 0}
            signature={signature}
            phone={lead.phone}
            leadId={lead.id}
            clientName={lead.name}
          />
          {pickedChoices.length ? (
            <Button size="sm" variant="ghost" onClick={() => setPicked([])}>Renunță la selecție</Button>
          ) : null}
        </li>
      ) : null}
      {data.matches.map(({ property: p, match }) => {
        const link = linkById.get(p.id) ?? null;
        const text = matchMessage({
          property: p,
          link,
          signature,
        });
        const phone = (lead.phone ?? "").replace(/[^0-9]/g, "");
        return (
          <li key={p.id} className="rounded-md border border-border p-3 text-sm">
            <div className="flex items-start justify-between gap-2">
              {canMulti ? (
                <Checkbox
                  className="mt-0.5 shrink-0"
                  checked={picked.includes(p.id)}
                  disabled={!link}
                  title={link ? "Include în mesajul cu mai multe oferte" : "Oferta nu este publică, deci nu are link de trimis"}
                  aria-label={`Include în mesaj: ${p.title}`}
                  onCheckedChange={(v) => setPicked((prev) => (v === true ? [...prev.filter((id) => id !== p.id), p.id] : prev.filter((id) => id !== p.id)))}
                />
              ) : null}
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-semibold text-muted-foreground">{p.reference}</p>
                <p className="truncate font-medium">{p.title}</p>
                <p className="text-xs text-muted-foreground">
                  {formatMoney(p.price, p.currency)} · {p.rooms ?? "—"} cam. · {p.surface ?? "—"} mp
                  {p.district ? ` · ${p.district}` : ""}
                </p>
              </div>
              <StatusBadge tone={matchTone(match.score)}>
                {match.score}% · {matchLabel(match.score)}
              </StatusBadge>
            </div>
            <div className="mt-2 flex flex-wrap gap-1">
              {match.reasons.map((r) => (
                <span key={r} className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px]">
                  <Check className="size-3" aria-hidden /> {r}
                </span>
              ))}
              {match.misses.map((m) => (
                <span key={m} className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
                  <X className="size-3" aria-hidden /> {m}
                </span>
              ))}
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <Button size="sm" variant="outline" asChild>
                <Link to="/app/properties/$id" params={{ id: p.id }}>
                  <ExternalLink className="mr-1 size-3.5" /> Deschide proprietatea
                </Link>
              </Button>
              {phone ? (
                <Button size="sm" variant="outline" asChild>
                  <WhatsappLink href={`https://wa.me/${phone}?text=${encodeURIComponent(text)}`} leadId={lead.id} phone={lead.phone} text={text}>
                    <WhatsappIcon className="mr-1 size-3.5" /> WhatsApp
                  </WhatsappLink>
                </Button>
              ) : null}
              {lead.email ? (
                <Button size="sm" variant="outline" asChild>
                  <a href={`mailto:${lead.email}?subject=${encodeURIComponent(`Proprietate potrivită: ${p.title}`)}&body=${encodeURIComponent(text)}`}>
                    <Mail className="mr-1 size-3.5" /> Email
                  </a>
                </Button>
              ) : null}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** Lead-urile active ale agenției și proprietățile lor sursă (orice status). */
export function useActiveLeadSources(orgId: string | undefined) {
  return useQuery({
    queryKey: ["lead-match-sources", orgId],
    enabled: Boolean(orgId),
    queryFn: () => fetchActiveLeadSources(orgId as string),
  });
}

/** După salvare: notificare „N lead-uri se potrivesc…" cu „Vezi"; nimic dacă N = 0. */
export async function notifyLeadMatchesForProperty(propertyId: string, orgId: string | undefined, onView: () => void) {
  if (!orgId) return;
  try {
    const [{ data: property }, sources] = await Promise.all([
      supabase.from("properties").select("*").eq("id", propertyId).maybeSingle(),
      fetchActiveLeadSources(orgId),
    ]);
    if (!property) return;
    const n = countLeadMatchesForProperty(property, sources.leads, sources.sourceById);
    if (n > 0) toast(`${n} ${n === 1 ? "lead se potrivește" : "lead-uri se potrivesc"} cu această proprietate`, { action: { label: "Vezi", onClick: onView }, duration: 10000 });
  } catch {
    // Notificarea e opțională; salvarea a reușit deja.
  }
}

async function fetchActiveLeadSources(orgId: string) {
  {
    {
      const { data: leads, error } = await supabase
        .from("leads").select("*")
        .eq("organization_id", orgId as string)
        .not("property_id", "is", null)
        .is("deleted_at", null)
        .not("stage", "in", "(won,lost)")
        .order("created_at", { ascending: false })
        .limit(500);
      if (error) throw error;
      const ids = [...new Set((leads ?? []).map((l) => l.property_id as string))];
      const sourceById = new Map<string, Tables<"properties">>();
      for (let i = 0; i < ids.length; i += 100) {
        const { data, error: e2 } = await supabase.from("properties").select("*").in("id", ids.slice(i, i + 100));
        if (e2) throw e2;
        for (const p of data ?? []) sourceById.set(p.id, p);
      }
      return { leads: leads ?? [], sourceById };
    }
  }
}
