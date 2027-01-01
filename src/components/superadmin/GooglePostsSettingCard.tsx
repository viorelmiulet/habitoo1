// GB1 — SuperAdmin: comutatorul „Postări pe Google” (Oprit / Doar agențiile alese / Pornit). Implicit Oprit.
// Cât e oprit sau lipsesc secretele, cardul „Profilul Google al agenției” nu apare nicăieri și serverul refuză apelurile.
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { StatusButton } from "@/components/motion";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { toast } from "@/components/ui/sonner";
import { InlineLoading } from "@/components/app/LoadingState";
import { QueryError } from "@/components/app/QueryError";
import { getGooglePostsSetting, saveGooglePostsSetting } from "@/lib/google-business/google-business.functions";
import { GOOGLE_POSTS_MODES, GOOGLE_POSTS_MODE_LABELS, type GooglePostsMode } from "@/lib/google-business/messages";
import { listPortalOrganizations } from "@/lib/portals.functions";

const KEY = ["google-posts-setting"] as const;

export function GooglePostsSettingCard() {
  const qc = useQueryClient();
  const load = useServerFn(getGooglePostsSetting);
  const save = useServerFn(saveGooglePostsSetting);
  const loadOrgs = useServerFn(listPortalOrganizations);
  const setting = useQuery({ queryKey: KEY, queryFn: () => load() });
  const [mode, setMode] = useState<GooglePostsMode>("off");
  const [ids, setIds] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const orgs = useQuery({ queryKey: ["google-posts-orgs"], queryFn: () => loadOrgs({ data: {} }), enabled: mode === "selected" });

  useEffect(() => {
    if (!setting.data) return;
    setMode(setting.data.mode);
    setIds(setting.data.organizationIds);
  }, [setting.data]);

  const mutation = useMutation({
    mutationFn: () => save({ data: { mode, organizationIds: ids } }),
    onSuccess: (value) => {
      qc.setQueryData(KEY, (old: typeof setting.data) => (old ? { ...old, ...value } : old));
      toast.success("Setarea „Postări pe Google” a fost salvată.");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const visible = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase("ro");
    return (orgs.data ?? []).filter((o) => !needle || o.name.toLocaleLowerCase("ro").includes(needle));
  }, [orgs.data, search]);

  return (
    <section className="panel" data-testid="google-posts-setting">
      <header className="border-b border-border px-5 py-4">
        <h2 className="text-sm font-semibold tracking-wide uppercase">Postări pe Google</h2>
        <p className="text-xs text-muted-foreground">
          Hotărăște cine vede cardul „Profilul Google al agenției” în Setări → Promovare. Cât e oprit, cardul nu apare nicăieri.
        </p>
      </header>
      {setting.isLoading ? (
        <div className="p-5"><InlineLoading /></div>
      ) : setting.isError || !setting.data ? (
        <div className="p-5"><QueryError error={setting.error} onRetry={() => setting.refetch()} /></div>
      ) : (
        <form
          className="space-y-4 p-5"
          onSubmit={(e) => {
            e.preventDefault();
            mutation.mutate();
          }}
        >
          {!setting.data.secretsSet ? (
            <p role="status" className="rounded-lg bg-muted px-4 py-3 text-sm">
              Cheile clientului Google pentru profiluri nu sunt adăugate încă. Până atunci cardul rămâne ascuns, orice ai alege aici.
            </p>
          ) : null}
          <RadioGroup value={mode} onValueChange={(v) => setMode(v as GooglePostsMode)} aria-label="Postări pe Google" className="flex flex-wrap gap-x-6 gap-y-2">
            {GOOGLE_POSTS_MODES.map((m) => (
              <div key={m} className="flex min-h-11 items-center gap-2">
                <RadioGroupItem value={m} id={`google-posts-${m}`} />
                <Label htmlFor={`google-posts-${m}`}>{GOOGLE_POSTS_MODE_LABELS[m]}</Label>
              </div>
            ))}
          </RadioGroup>

          {mode === "selected" ? (
            <div className="space-y-3">
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
                <div className="min-w-0 space-y-1">
                  <Label htmlFor="google-posts-search">Caută agenția</Label>
                  <Input id="google-posts-search" value={search} onChange={(e) => setSearch(e.target.value)} />
                </div>
                <p className="self-end pb-2 text-sm text-muted-foreground">{ids.length} alese</p>
              </div>
              {orgs.isLoading ? (
                <InlineLoading />
              ) : orgs.isError ? (
                <QueryError error={orgs.error} onRetry={() => orgs.refetch()} />
              ) : (
                <ul className="max-h-72 divide-y overflow-y-auto rounded-lg border" aria-label="Agențiile alese">
                  {visible.map((o) => (
                    <li key={o.id}>
                      <label className="flex min-h-11 cursor-pointer items-center gap-3 px-3 py-2 text-sm">
                        <Checkbox
                          checked={ids.includes(o.id)}
                          onCheckedChange={(on) => setIds((prev) => (on === true ? [...new Set([...prev, o.id])] : prev.filter((x) => x !== o.id)))}
                        />
                        <span className="min-w-0 truncate">{o.name}</span>
                      </label>
                    </li>
                  ))}
                  {visible.length === 0 ? <li className="px-3 py-3 text-sm text-muted-foreground">Nicio agenție găsită.</li> : null}
                </ul>
              )}
            </div>
          ) : null}

          <StatusButton type="submit" size="sm" disabled={mutation.isPending} pending={mutation.isPending} failed={mutation.isError}>
            Salvează
          </StatusButton>
        </form>
      )}
    </section>
  );
}
