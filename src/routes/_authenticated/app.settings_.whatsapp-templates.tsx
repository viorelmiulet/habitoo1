import { createFileRoute, Link } from "@tanstack/react-router";
import { WHATSAPP_CARD_ANCHOR, WHATSAPP_SETTINGS_TAB } from "@/lib/whatsapp/messages";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "@/components/ui/sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ConfirmDialog } from "@/components/app/ConfirmDialog";
import { EmptyState } from "@/components/app/EmptyState";
import { ListSkeleton } from "@/components/app/LoadingState";
import { PageHeader } from "@/components/app/PageHeader";
import { QueryError } from "@/components/app/QueryError";
import { WHATSAPP_TEMPLATES_KEY } from "@/components/app/whatsapp/WhatsappTemplatePicker";
import { useWhatsappDoorbell } from "@/hooks/use-whatsapp-doorbell";
import { appHead } from "@/components/app/app-head";
import { toastError } from "@/lib/errors";
import { cn } from "@/lib/utils";
import { createWhatsappTemplateFn, deleteWhatsappTemplateFn, listWhatsappTemplates } from "@/lib/whatsapp/messaging.functions";
import {
  templateVariables,
  WHATSAPP_LANGUAGE_LABELS,
  WHATSAPP_NOT_CONNECTED_MESSAGE,
  WHATSAPP_TEMPLATE_CATEGORY_LABELS,
  whatsappRejectReasonLabel,
  whatsappTemplateInput,
  whatsappTemplateStatusLabel,
  type WhatsappTemplateCategory,
  type WhatsappTemplateInput,
  type WhatsappTemplateView,
} from "@/lib/whatsapp/templates";

export const Route = createFileRoute("/_authenticated/app/settings_/whatsapp-templates")({
  head: () => appHead("Șabloane WhatsApp — Habitoo CRM"),
  component: WhatsappTemplatesPage,
});

const STATUS_TONE: Record<string, string> = {
  approved: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
  rejected: "bg-destructive/10 text-destructive",
  pending: "bg-amber-500/10 text-amber-700 dark:text-amber-400",
  in_appeal: "bg-amber-500/10 text-amber-700 dark:text-amber-400",
};

function StatusBadge({ status }: { status: string }) {
  return (
    <span data-template-status={status} className={cn("inline-flex rounded-full px-2 py-0.5 text-xs font-semibold", STATUS_TONE[status] ?? "bg-muted text-muted-foreground")}>
      {whatsappTemplateStatusLabel(status)}
    </span>
  );
}

function WhatsappTemplatesPage() {
  const queryClient = useQueryClient();
  const list = useServerFn(listWhatsappTemplates);
  const remove = useServerFn(deleteWhatsappTemplateFn);
  const q = useQuery({ queryKey: WHATSAPP_TEMPLATES_KEY, queryFn: () => list() });
  useWhatsappDoorbell(q.data?.userId);
  const [creating, setCreating] = useState(false);
  const [toDelete, setToDelete] = useState<WhatsappTemplateView | null>(null);

  const del = useMutation({
    mutationFn: (id: string) => remove({ data: { id } }),
    onSuccess: () => {
      toast.success("Șablonul a fost șters.");
      void queryClient.invalidateQueries({ queryKey: WHATSAPP_TEMPLATES_KEY });
    },
    onError: (e) => toastError(e, "Șablonul nu a putut fi șters."),
  });
  const d = q.data;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Șabloane WhatsApp"
        description="Mesajele aprobate de Meta, pe care le poți trimite clienților și în afara ferestrei de 24 de ore."
        backTo="/app/settings"
        backLabel="Setări"
        actions={
          <Button className="btn-lift" onClick={() => setCreating(true)} disabled={!d?.connected}>
            <Plus className="size-4" /> Șablon nou
          </Button>
        }
      />

      {q.isLoading ? (
        <ListSkeleton />
      ) : q.isError || !d ? (
        <QueryError error={q.error} onRetry={() => q.refetch()} />
      ) : !d.connected ? (
        <div className="rounded-[14px] border border-border bg-card p-5 text-sm">
          <Link to="/app/settings" search={{ tab: WHATSAPP_SETTINGS_TAB } as never} hash={WHATSAPP_CARD_ANCHOR} className="font-medium text-primary underline">
            {WHATSAPP_NOT_CONNECTED_MESSAGE}
          </Link>
        </div>
      ) : (
        <>
          {d.syncError ? (
            <p className="rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive" role="alert">
              Lista nu a putut fi actualizată de la Meta: {d.syncError}
            </p>
          ) : null}
          <div className="overflow-hidden rounded-[14px] border border-border bg-card">
            {d.templates.length === 0 ? (
              <EmptyState title="Niciun șablon" description="Creează primul șablon și trimite-l la Meta pentru aprobare." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px] text-sm" data-whatsapp-templates>
                  <thead className="border-b border-border text-left text-xs text-muted-foreground">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Nume</th>
                      <th className="px-4 py-3 font-semibold">Categorie</th>
                      <th className="px-4 py-3 font-semibold">Limbă</th>
                      <th className="px-4 py-3 font-semibold">Stare</th>
                      <th className="px-4 py-3 font-semibold">Motivul respingerii</th>
                      <th className="px-4 py-3" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {d.templates.map((t) => (
                      <tr key={t.id} className="align-top transition-colors hover:bg-muted/40">
                        <td className="px-4 py-3">
                          <p className="font-medium">{t.name}</p>
                          {t.body ? <p className="mt-0.5 line-clamp-2 max-w-md text-xs text-muted-foreground">{t.body}</p> : null}
                        </td>
                        <td className="px-4 py-3">{WHATSAPP_TEMPLATE_CATEGORY_LABELS[t.category] ?? t.category}</td>
                        <td className="px-4 py-3">{WHATSAPP_LANGUAGE_LABELS[t.language] ?? t.language}</td>
                        <td className="px-4 py-3">
                          <StatusBadge status={t.status} />
                        </td>
                        <td className="px-4 py-3 text-muted-foreground">{t.status === "rejected" ? (whatsappRejectReasonLabel(t.rejectedReason) ?? "Nespecificat de Meta") : "—"}</td>
                        <td className="px-4 py-3 text-right">
                          <Button variant="ghost" size="icon" aria-label={`Șterge șablonul ${t.name}`} onClick={() => setToDelete(t)}>
                            <Trash2 className="size-4" />
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      <NewTemplateDialog open={creating} onOpenChange={setCreating} />
      <ConfirmDialog
        open={!!toDelete}
        onOpenChange={(v) => !v && setToDelete(null)}
        title="Ștergi șablonul?"
        description={toDelete ? `Șablonul „${toDelete.name}” va fi șters și din contul WhatsApp Business. Nu va mai putea fi trimis.` : undefined}
        confirmLabel="Șterge"
        destructive
        onConfirm={() => {
          if (toDelete) del.mutate(toDelete.id);
        }}
      />
    </div>
  );
}

function NewTemplateDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const queryClient = useQueryClient();
  const create = useServerFn(createWhatsappTemplateFn);
  const [name, setName] = useState("");
  const [category, setCategory] = useState<WhatsappTemplateCategory>("UTILITY");
  const [body, setBody] = useState("");
  const [examples, setExamples] = useState<string[]>([]);
  const [footer, setFooter] = useState("");
  const [error, setError] = useState<string | null>(null);
  const vars = useMemo(() => templateVariables(body), [body]);

  const reset = () => {
    setName("");
    setCategory("UTILITY");
    setBody("");
    setExamples([]);
    setFooter("");
    setError(null);
  };
  const m = useMutation({
    mutationFn: (input: WhatsappTemplateInput) => create({ data: input }),
    onSuccess: () => {
      toast.success("Șablonul a fost trimis la Meta pentru aprobare.");
      void queryClient.invalidateQueries({ queryKey: WHATSAPP_TEMPLATES_KEY });
      reset();
      onOpenChange(false);
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Șablonul nu a putut fi creat."),
  });
  const submit = () => {
    const parsed = whatsappTemplateInput.safeParse({
      name,
      category,
      body,
      examples: vars.map((_, i) => examples[i] ?? ""),
      ...(footer.trim() ? { footer } : {}),
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Verifică datele șablonului.");
      return;
    }
    setError(null);
    m.mutate(parsed.data);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!v) setError(null);
        onOpenChange(v);
      }}
    >
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl" data-whatsapp-template-form>
        <DialogHeader>
          <DialogTitle>Șablon nou</DialogTitle>
          <DialogDescription>Meta analizează fiecare șablon înainte să poată fi trimis. Aprobarea poate dura până la 48 de ore.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="wa-t-name">Nume</Label>
            <Input
              id="wa-t-name"
              value={name}
              placeholder="confirmare_vizionare"
              maxLength={512}
              onChange={(e) => setName(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "_"))}
            />
            <p className="text-xs text-muted-foreground">Doar litere mici, cifre și „_”.</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="wa-t-category">Categorie</Label>
              <Select value={category} onValueChange={(v) => setCategory(v as WhatsappTemplateCategory)}>
                <SelectTrigger id="wa-t-category">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="UTILITY">Utility</SelectItem>
                  <SelectItem value="MARKETING">Marketing</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="wa-t-language">Limbă</Label>
              <Input id="wa-t-language" value="Română" readOnly disabled />
            </div>
          </div>
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="wa-t-body">Corpul mesajului</Label>
              <Button type="button" variant="outline" size="sm" onClick={() => setBody((b) => `${b}{{${vars.length + 1}}}`)}>
                <Plus className="size-3.5" /> Adaugă variabilă
              </Button>
            </div>
            <Textarea
              id="wa-t-body"
              rows={5}
              maxLength={1024}
              value={body}
              placeholder="Bună ziua, {{1}}! Vizionarea pentru {{2}} este confirmată. Vă așteptăm."
              onChange={(e) => setBody(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">{`Folosește {{1}}, {{2}} pentru părțile care se schimbă de la un client la altul.`}</p>
          </div>
          {vars.map((n, i) => (
            <div key={n} className="space-y-1.5">
              <Label htmlFor={`wa-t-ex-${i}`}>{`Exemplu pentru {{${n}}}`}</Label>
              <Input
                id={`wa-t-ex-${i}`}
                value={examples[i] ?? ""}
                maxLength={200}
                onChange={(e) =>
                  setExamples((prev) => {
                    const next = vars.map((_, j) => prev[j] ?? "");
                    next[i] = e.target.value;
                    return next;
                  })
                }
              />
            </div>
          ))}
          <div className="space-y-1.5">
            <Label htmlFor="wa-t-footer">Footer (opțional)</Label>
            <Input id="wa-t-footer" value={footer} maxLength={60} onChange={(e) => setFooter(e.target.value)} />
          </div>
          {error ? (
            <p className="text-sm text-destructive" role="alert" data-whatsapp-template-error>
              {error}
            </p>
          ) : null}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Renunță
          </Button>
          <Button className="btn-lift" onClick={submit} disabled={m.isPending}>
            {m.isPending ? "Se trimite…" : "Trimite la aprobare"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
