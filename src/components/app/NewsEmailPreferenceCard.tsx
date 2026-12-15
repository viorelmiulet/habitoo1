/** NL1 — preferința utilizatorului pentru emailurile cu noutăți Habitoo (funcții și portaluri noi). */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/sonner";
import { toastError } from "@/lib/errors";

const KEY = ["settings", "news-email"];

export function NewsEmailPreferenceCard() {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: KEY,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("agency_announcement_news_get");
      if (error) throw error;
      return data !== false;
    },
  });
  const save = useMutation({
    mutationFn: async (enabled: boolean) => {
      const { error } = await supabase.rpc("agency_announcement_news_set", { _enabled: enabled });
      if (error) throw error;
      return enabled;
    },
    onSuccess: (enabled) => {
      qc.setQueryData(KEY, enabled);
      toast.success(enabled ? "Vei primi noutățile Habitoo pe email." : "Nu vei mai primi noutăți pe email.");
    },
    onError: (e) => toastError(e),
  });
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        <Label htmlFor="news-email" className="text-sm font-medium">Noutăți despre funcții și portaluri</Label>
        <p className="mt-1 text-sm text-muted-foreground">Mesajele de serviciu (mentenanță, anunțuri importante despre cont) se trimit oricum.</p>
        {q.isError ? <p role="alert" className="mt-1 text-sm text-destructive">Preferința nu a putut fi încărcată.</p> : null}
      </div>
      <Switch id="news-email" className="shrink-0" checked={q.data ?? true} disabled={q.isLoading || q.isError || save.isPending} onCheckedChange={(v) => save.mutate(v)} />
    </div>
  );
}
