import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { UNSUBSCRIBE_TOKEN_RE } from "@/lib/announcements/content";

export const Route = createFileRoute("/dezabonare-noutati/$token")({
  head: () => ({
    meta: [
      { title: "Dezabonare de la noutăți — Habitoo" },
      { name: "description", content: "Dezabonare de la emailurile cu noutăți Habitoo." },
      { name: "robots", content: "noindex, nofollow" },
      { property: "og:title", content: "Dezabonare de la noutăți — Habitoo" },
      { property: "og:description", content: "Dezabonare de la emailurile cu noutăți Habitoo." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: NewsUnsubscribePage,
});

type State = "working" | "unsubscribed" | "subscribed" | "invalid" | "error";

/** Un clic pe linkul din email dezabonează; pagina doar confirmă și permite revenirea. */
function NewsUnsubscribePage() {
  const { token } = Route.useParams();
  const [state, setState] = useState<State>("working");
  const [busy, setBusy] = useState(false);

  async function apply(subscribe: boolean) {
    if (!UNSUBSCRIBE_TOKEN_RE.test(token)) { setState("invalid"); return; }
    const { data, error } = await supabase.rpc("agency_announcement_unsubscribe", { _token: token, _subscribe: subscribe });
    if (error) setState("error");
    else if (data !== true) setState("invalid");
    else setState(subscribe ? "subscribed" : "unsubscribed");
  }
  // În browser, nu la redarea pe server: un program care doar descarcă pagina nu dezabonează pe nimeni.
  useEffect(() => { void apply(false); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [token]);

  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="w-full max-w-md rounded-xl border bg-card p-8 text-center shadow-sm">
        <h1 className="text-2xl font-semibold text-foreground">Noutăți Habitoo</h1>
        {state === "working" ? <p className="mt-4 text-muted-foreground">Se procesează…</p> : null}
        {state === "invalid" ? <p role="alert" className="mt-4 text-muted-foreground">Link invalid</p> : null}
        {state === "error" ? <p role="alert" className="mt-4 text-muted-foreground">Nu am putut salva alegerea. Încearcă din nou peste câteva minute.</p> : null}
        {state === "unsubscribed" ? <>
          <p className="mt-4 text-foreground">Te-ai dezabonat. Nu vei mai primi emailuri despre funcții și portaluri noi.</p>
          <p className="mt-2 text-sm text-muted-foreground">Mesajele de serviciu (mentenanță, anunțuri importante despre cont) ajung în continuare.</p>
          <Button variant="outline" className="mt-6 w-full" disabled={busy} onClick={async () => { setBusy(true); await apply(true); setBusy(false); }}>Vreau totuși noutățile</Button>
        </> : null}
        {state === "subscribed" ? <p className="mt-4 text-foreground">Vei primi în continuare noutățile Habitoo.</p> : null}
      </div>
    </main>
  );
}
