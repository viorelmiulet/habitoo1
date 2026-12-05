/**
 * „Contact agenți pe portal”: emailul și telefonul de contact ale fiecărui
 * agent pe acest portal. Câmp gol = valoarea din contul agentului (afișată ca
 * placeholder). Un singur „Salvează” pentru toate rândurile.
 */
import { StatusButton } from "@/components/motion";
import { LoadingLines } from "@/components/app/LoadingState";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/sonner";
import { toastError } from "@/lib/errors";
import { parsePortalContactEmail, parsePortalContactPhone, portalEmailLockedMessage } from "@/lib/portals/agent-contact";
import { getPortalAgentContacts, savePortalAgentContacts } from "@/lib/portals/agent-contact.functions";

type Field = "email" | "phone";
const cell = (userId: string, field: Field) => `${userId}:${field}`;

export function PortalAgentContactsCard({ portalId, organizationId }: { portalId: string; organizationId?: string | undefined }) {
  const qc = useQueryClient();
  const key = ["portal-agent-contacts", portalId, organizationId ?? "self"] as const;
  const load = useServerFn(getPortalAgentContacts);
  const save = useServerFn(savePortalAgentContacts);
  const view = useQuery({ queryKey: key, queryFn: () => load({ data: { portalKey: portalId, ...(organizationId ? { organizationId } : {}) } }) });
  const [draft, setDraft] = useState<Record<string, string>>({});
  const data = view.data;

  const value = (userId: string, field: Field, saved: string | null) => draft[cell(userId, field)] ?? saved ?? "";
  const rows = (data?.agents ?? []).map((a) => {
    const email = data?.emailLocked ? ({ ok: true, value: null } as const) : parsePortalContactEmail(value(a.userId, "email", a.email));
    const phone = parsePortalContactPhone(value(a.userId, "phone", a.phone));
    return { agent: a, email, phone };
  });
  const invalid = rows.some((r) => !r.email.ok || !r.phone.ok);
  const changed = Object.keys(draft).length > 0;

  const mutation = useMutation({
    mutationFn: () => save({
      data: {
        portalKey: portalId, ...(organizationId ? { organizationId } : {}),
        agents: rows.map((r) => ({ userId: r.agent.userId, email: r.email.ok ? r.email.value : null, phone: r.phone.ok ? r.phone.value : null })),
      },
    }),
    onSuccess: () => {
      toast.success("Contactele agenților pe portal au fost salvate.");
      setDraft({});
      void qc.invalidateQueries({ queryKey: key });
    },
    onError: toastError,
  });

  const input = (userId: string, field: Field, saved: string | null, placeholder: string | null, label: string, error: string | null) => (
    <div className="min-w-0">
      <Input
        className="h-9 w-full min-w-44" type={field === "email" ? "email" : "tel"} inputMode={field === "email" ? "email" : "tel"}
        placeholder={placeholder ?? (field === "email" ? "fără email în cont" : "fără telefon în cont")} aria-label={label} aria-invalid={error !== null}
        value={value(userId, field, saved)}
        onChange={(e) => {
          const next = e.target.value;
          setDraft((d) => {
            const rest = Object.fromEntries(Object.entries(d).filter(([k]) => k !== cell(userId, field)));
            return next === (saved ?? "") ? rest : { ...rest, [cell(userId, field)]: next };
          });
        }}
      />
      {error ? <p role="alert" className="mt-1 text-xs font-medium text-destructive" data-portal-contact-error={field}>{error}</p> : null}
    </div>
  );

  return (
    <section className="space-y-2" data-portal-agent-contacts={portalId}>
      <div>
        <h3 className="text-sm font-semibold">Contact agenți pe portal</h3>
        <p className="text-xs text-muted-foreground">
          Email și telefon de contact diferite pentru acest portal. Câmp gol = se trimit cele din contul agentului. Se aplică la următoarea publicare sau actualizare.
        </p>
      </div>
      {view.isLoading ? <LoadingLines /> : null}
      {view.error ? <p role="alert" className="text-sm text-destructive">{view.error.message}</p> : null}
      {data ? (
        <>
          <div className="overflow-x-auto rounded-md border">
            <table className="w-full min-w-max text-sm">
              <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 font-medium">Agent</th>
                  <th className="px-3 py-2 font-medium">Email pe portal</th>
                  <th className="px-3 py-2 font-medium">Telefon pe portal</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {rows.length === 0 ? (
                  <tr><td colSpan={3} className="px-3 py-3 text-muted-foreground">Agenția nu are agenți activi.</td></tr>
                ) : null}
                {rows.map(({ agent: a, email, phone }) => (
                  <tr key={a.userId} data-portal-contact-agent={a.userId} className="align-top">
                    <th scope="row" className="max-w-56 px-3 py-2 text-left font-medium"><span className="break-words">{a.name}</span></th>
                    <td className="px-3 py-2">
                      {data.emailLocked ? (
                        <div className="max-w-64">
                          <Input className="h-9 w-full min-w-44" type="email" disabled readOnly aria-label={`${a.name} email pe portal`} value="" placeholder={a.profileEmail ?? "fără email în cont"} />
                          <p className="mt-1 text-xs text-muted-foreground" data-portal-contact-email-locked>{portalEmailLockedMessage(data.portalName)}</p>
                        </div>
                      ) : input(a.userId, "email", a.email, a.profileEmail, `${a.name} email pe portal`, email.ok ? null : email.error)}
                    </td>
                    <td className="px-3 py-2">
                      {input(a.userId, "phone", a.phone, a.profilePhone, `${a.name} telefon pe portal`, phone.ok ? null : phone.error)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <StatusButton type="button" size="sm" disabled={!changed || invalid || mutation.isPending} onClick={() => mutation.mutate(undefined)} pending={mutation.isPending} failed={mutation.isError}>
            Salvează
          </StatusButton>
        </>
      ) : null}
    </section>
  );
}
