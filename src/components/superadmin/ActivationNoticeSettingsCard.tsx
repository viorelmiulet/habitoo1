import { StatusButton } from "@/components/motion";
import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/sonner";
import { getActivationNoticeSettings, saveActivationNoticeSettings } from "@/lib/portal-activation.functions";
import {
  ACTIVATION_NOTICE_PORTALS,
  missingRecipientMessage,
  type ActivationNoticePortalId,
} from "@/lib/portals/activation-notice";

const FIELDS = [
  { key: "to", label: "Destinația cererilor" },
  { key: "from", label: "Expeditor" },
  { key: "cc", label: "Adresă de copie (Cc)" },
] as const;

/** Setarea de platformă pentru cererile de activare trimise unui portal (doar Superadmin). */
export function ActivationNoticeSettingsCard({ portal = "propertybook-ro" }: { portal?: ActivationNoticePortalId }) {
  const label = ACTIVATION_NOTICE_PORTALS[portal].label;
  const load = useServerFn(getActivationNoticeSettings);
  const save = useServerFn(saveActivationNoticeSettings);
  const settings = useQuery({ queryKey: ["activation-notice-settings", portal], queryFn: () => load({ data: { portal } }) });
  const [form, setForm] = useState({ to: "", from: "", cc: "" });
  useEffect(() => {
    if (settings.data) setForm(settings.data);
  }, [settings.data]);
  const mutation = useMutation({
    mutationFn: () => save({ data: { ...form, portal } }),
    onSuccess: () => toast.success(`Setările ${label} au fost salvate.`),
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <section className="panel" data-activation-notice-settings={portal}>
      <header className="border-b border-border px-5 py-4">
        <h2 className="text-sm font-semibold tracking-wide uppercase">Cereri de activare {label}</h2>
        <p className="text-xs text-muted-foreground">
          Emailul trimis automat către {label} când o agenție solicită activarea. Agenția intră în feed numai după ce
          aprobi activarea. Cât timp destinația e goală, nu se trimite nimic, iar cererea apare cu mesajul „
          {missingRecipientMessage(portal)}”.
        </p>
      </header>
      <form
        className="grid gap-3 p-5 md:grid-cols-3"
        onSubmit={(e) => {
          e.preventDefault();
          mutation.mutate();
        }}
      >
        {FIELDS.map((f) => (
          <div key={f.key} className="min-w-0 space-y-1">
            <Label htmlFor={`${portal}_${f.key}`}>{f.label}</Label>
            <Input
              id={`${portal}_${f.key}`}
              type="email"
              value={form[f.key]}
              onChange={(e) => setForm((v) => ({ ...v, [f.key]: e.target.value }))}
            />
          </div>
        ))}
        <div className="md:col-span-3">
          <StatusButton type="submit" size="sm" disabled={mutation.isPending || settings.isLoading} pending={mutation.isPending} failed={mutation.isError}>
            Salvează
          </StatusButton>
        </div>
      </form>
    </section>
  );
}
