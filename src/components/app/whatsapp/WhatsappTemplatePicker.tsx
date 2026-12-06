import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { Send } from "lucide-react";
import { toast } from "@/components/ui/sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { InlineLoading } from "@/components/app/LoadingState";
import { QueryError } from "@/components/app/QueryError";
import { toastError } from "@/lib/errors";
import { WHATSAPP_QUERY_ROOT } from "@/hooks/use-whatsapp-doorbell";
import { listWhatsappTemplates, sendWhatsappTemplateMessage } from "@/lib/whatsapp/messaging.functions";
import { renderTemplateBody, WHATSAPP_TEMPLATE_CATEGORY_LABELS, type WhatsappTarget } from "@/lib/whatsapp/templates";

export const WHATSAPP_TEMPLATES_KEY = [WHATSAPP_QUERY_ROOT, "templates"] as const;

/** Alegerea unui șablon aprobat, completarea variabilelor și trimiterea lui în conversație. */
export function WhatsappTemplatePicker({ open, onOpenChange, target }: { open: boolean; onOpenChange: (open: boolean) => void; target: WhatsappTarget }) {
  const queryClient = useQueryClient();
  const list = useServerFn(listWhatsappTemplates);
  const send = useServerFn(sendWhatsappTemplateMessage);
  const q = useQuery({ queryKey: WHATSAPP_TEMPLATES_KEY, queryFn: () => list(), enabled: open, staleTime: 30_000 });
  const approved = useMemo(() => (q.data?.templates ?? []).filter((t) => t.status === "approved"), [q.data]);
  const [selected, setSelected] = useState<string | null>(null);
  const [values, setValues] = useState<string[]>([]);
  const template = approved.find((t) => t.id === selected) ?? null;

  useEffect(() => {
    if (!open) setSelected(null);
  }, [open]);
  useEffect(() => {
    setValues(Array.from({ length: template?.variableCount ?? 0 }, () => ""));
  }, [template?.id, template?.variableCount]);

  const m = useMutation({
    mutationFn: () => send({ data: { target, templateId: template!.id, variables: values.map((v) => v.trim()) } }),
    onSuccess: () => {
      toast.success("Șablonul a fost trimis.");
      void queryClient.invalidateQueries({ queryKey: [WHATSAPP_QUERY_ROOT] });
      onOpenChange(false);
    },
    onError: (e) => toastError(e, "Șablonul nu a putut fi trimis."),
  });
  const ready = !!template && values.every((v) => v.trim());

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg" data-whatsapp-template-picker>
        <DialogHeader>
          <DialogTitle>Alege șablon</DialogTitle>
          <DialogDescription>Pot fi trimise doar șabloanele aprobate de Meta.</DialogDescription>
        </DialogHeader>
        {q.isLoading ? (
          <InlineLoading />
        ) : q.isError ? (
          <QueryError error={q.error} onRetry={() => q.refetch()} compact />
        ) : approved.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Nu ai încă niciun șablon aprobat.{" "}
            <Link to="/app/settings/whatsapp-templates" className="font-medium text-primary underline">
              Deschide Șabloane WhatsApp
            </Link>
          </p>
        ) : (
          <div className="space-y-4">
            <ul className="max-h-48 space-y-1.5 overflow-y-auto" role="listbox" aria-label="Șabloane aprobate">
              {approved.map((t) => (
                <li key={t.id}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={t.id === selected}
                    onClick={() => setSelected(t.id)}
                    className={`w-full rounded-lg border px-3 py-2 text-left text-sm transition-colors ${t.id === selected ? "border-primary bg-primary/5" : "border-border hover:bg-muted/50"}`}
                  >
                    <span className="font-medium">{t.name}</span>
                    <span className="ml-2 text-xs text-muted-foreground">{WHATSAPP_TEMPLATE_CATEGORY_LABELS[t.category] ?? t.category}</span>
                    <span className="mt-0.5 line-clamp-2 block text-xs text-muted-foreground">{t.body}</span>
                  </button>
                </li>
              ))}
            </ul>
            {template ? (
              <div className="space-y-3">
                {values.map((v, i) => (
                  <div key={i} className="space-y-1.5">
                    <Label htmlFor={`wa-var-${i}`}>{`Variabila {{${i + 1}}}`}</Label>
                    <Input
                      id={`wa-var-${i}`}
                      value={v}
                      maxLength={1024}
                      onChange={(e) => setValues((prev) => prev.map((x, j) => (j === i ? e.target.value : x)))}
                    />
                  </div>
                ))}
                <div className="rounded-lg bg-muted/60 p-3 text-sm whitespace-pre-wrap" data-whatsapp-template-preview>
                  {renderTemplateBody(template.body ?? "", values.map((v) => v.trim()).map((v, i) => v || `{{${i + 1}}}`))}
                  {template.footer ? <span className="mt-2 block text-xs text-muted-foreground">{template.footer}</span> : null}
                </div>
              </div>
            ) : null}
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Renunță
          </Button>
          <Button className="btn-lift" disabled={!ready || m.isPending} onClick={() => m.mutate()}>
            <Send className="size-4" /> {m.isPending ? "Se trimite…" : "Trimite șablonul"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
