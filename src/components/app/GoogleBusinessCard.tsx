// GB1 — Setări → Promovare: „Profilul Google al agenției”. Cât timp funcția e oprită din SuperAdmin, cardul nu apare deloc.
// Stările din modelul aprobat: neconectat, alegerea profilului, conectat, conexiune expirată. Niciun token nu ajunge aici.
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Check, Store } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/app/ConfirmDialog";
import { InlineLoading } from "@/components/app/LoadingState";
import { cn } from "@/lib/utils";
import { REVIEW_DEMO_MESSAGES } from "@/lib/review-demo";
import {
  chooseGoogleBusinessProfileFn,
  disconnectGoogleBusinessFn,
  getGoogleBusinessOverview,
  listGoogleBusinessProfileChoices,
  startGoogleBusinessConnect,
} from "@/lib/google-business/google-business.functions";
import {
  GOOGLE_BUSINESS_CANCEL,
  GOOGLE_BUSINESS_CHANGE,
  GOOGLE_BUSINESS_CHOOSE,
  GOOGLE_BUSINESS_CONNECT,
  GOOGLE_BUSINESS_CONNECTED,
  GOOGLE_BUSINESS_CONNECTED_NOTE,
  GOOGLE_BUSINESS_DISCONNECT,
  GOOGLE_BUSINESS_EXPIRED,
  GOOGLE_BUSINESS_INTRO,
  GOOGLE_BUSINESS_INTRO_NOTE,
  GOOGLE_BUSINESS_NO_PROFILES,
  GOOGLE_BUSINESS_SUBTITLE,
  GOOGLE_BUSINESS_TITLE,
  GOOGLE_BUSINESS_USE,
  googleBusinessErrorText,
  type GoogleBusinessOverview,
  type GoogleBusinessProfile,
} from "@/lib/google-business/messages";

const KEY = ["google-business-overview"] as const;
const PROFILES_KEY = ["google-business-profiles"] as const;
const message = (e: unknown) => (e instanceof Error && e.message ? e.message : googleBusinessErrorText(null));

/** Butonul de conectare după regulile Google: sigla „G” în patru culori, temă deschisă sau întunecată, fără culoarea aplicației. */
export function GoogleConnectButton({ onClick, disabled }: { onClick: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      data-testid="google-connect"
      className="inline-flex h-11 shrink-0 items-center gap-[10px] rounded-md border border-[#747775] bg-[#FFFFFF] px-3 text-sm leading-5 font-medium text-[#1F1F1F] transition-opacity hover:opacity-90 focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-hidden disabled:opacity-60 dark:border-[#8E918F] dark:bg-[#131314] dark:text-[#E3E3E3]"
    >
      <svg aria-hidden="true" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="18" height="18" className="shrink-0">
        <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z" />
        <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z" />
        <path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z" />
        <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z" />
      </svg>
      {GOOGLE_BUSINESS_CONNECT}
    </button>
  );
}

export type GoogleBusinessViewProps = {
  overview: Extract<GoogleBusinessOverview, { available: true }>;
  /** Alegerea profilului: după conectare sau la „Schimbă profilul”. */
  choosing: boolean;
  profiles: GoogleBusinessProfile[] | null;
  profilesError: string | null;
  notice: string | null;
  busy: boolean;
  onConnect: () => void;
  onUse: (profile: GoogleBusinessProfile) => void;
  onCancel: () => void;
  onChange: () => void;
  onDisconnect: () => void;
};

export function GoogleBusinessView(p: GoogleBusinessViewProps) {
  const { overview } = p;
  const connected = overview.status === "connected" && !!overview.profile;
  const [picked, setPicked] = useState<string | null>(null);
  const list = p.profiles ?? [];
  const current = list.find((x) => x.locationId === picked) ?? list.find((x) => x.locationId === overview.locationId) ?? list[0] ?? null;

  return (
    <section className="panel min-w-0 space-y-4 p-5" data-testid="google-business-card" aria-labelledby="google-business-title">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <div aria-hidden className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-info text-info-foreground">
            <Store className="size-6" />
          </div>
          <div className="min-w-0">
            <h3 id="google-business-title" className="font-semibold">{GOOGLE_BUSINESS_TITLE}</h3>
            <p className="text-sm text-muted-foreground">{GOOGLE_BUSINESS_SUBTITLE}</p>
          </div>
        </div>
        {p.choosing ? null : connected ? (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-success/15 px-3 py-1 text-sm font-medium text-success" data-testid="google-connected">
            <Check aria-hidden className="size-4" /> {GOOGLE_BUSINESS_CONNECTED}
          </span>
        ) : (
          <GoogleConnectButton onClick={p.onConnect} disabled={p.busy} />
        )}
      </div>

      {p.notice ? <p role="alert" className="rounded-lg bg-destructive/10 px-4 py-3 text-sm text-destructive">{p.notice}</p> : null}

      {p.choosing ? (
        <div className="space-y-3">
          <p className="text-sm font-medium" id="google-business-choose">{GOOGLE_BUSINESS_CHOOSE}</p>
          {p.profilesError ? (
            <p role="alert" className="rounded-lg bg-destructive/10 px-4 py-3 text-sm text-destructive">{p.profilesError}</p>
          ) : p.profiles === null ? (
            <InlineLoading />
          ) : list.length === 0 ? (
            <p role="alert" className="rounded-lg bg-muted px-4 py-3 text-sm">{GOOGLE_BUSINESS_NO_PROFILES}</p>
          ) : (
            <ul role="radiogroup" aria-labelledby="google-business-choose" className="max-h-80 space-y-3 overflow-y-auto">
              {list.map((profile) => {
                const active = current?.locationId === profile.locationId;
                return (
                  <li key={profile.locationId}>
                    <label className={cn("flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border-2 bg-muted/60 px-4 py-3", active ? "border-gold" : "border-transparent")}>
                      <input type="radio" name="google-business-profile" className="size-4 shrink-0 accent-gold" checked={active} onChange={() => setPicked(profile.locationId)} />
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{profile.name}</span>
                        {profile.address ? <span className="block truncate text-sm text-muted-foreground">{profile.address}</span> : null}
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="ghost" className="h-11" onClick={p.onCancel} disabled={p.busy}>{GOOGLE_BUSINESS_CANCEL}</Button>
            <Button className="h-11 bg-gold text-gold-foreground hover:bg-gold/90" disabled={p.busy || !current} onClick={() => current && p.onUse(current)}>
              {GOOGLE_BUSINESS_USE}
            </Button>
          </div>
        </div>
      ) : connected && overview.profile ? (
        <>
          <div className="grid grid-cols-[minmax(0,1fr)] items-center gap-2 rounded-xl bg-muted/60 px-4 py-3 sm:flex sm:justify-between">
            <div className="min-w-0">
              <p className="truncate font-medium">{overview.profile.name}</p>
              {overview.profile.address ? <p className="truncate text-sm text-muted-foreground">{overview.profile.address}</p> : null}
            </div>
            <div className="flex shrink-0 flex-wrap gap-1">
              <Button variant="ghost" className="h-11 text-gold-dark hover:text-gold-dark dark:text-gold dark:hover:text-gold" onClick={p.onChange} disabled={p.busy}>{GOOGLE_BUSINESS_CHANGE}</Button>
              <Button variant="ghost" className="h-11" onClick={p.onDisconnect} disabled={p.busy}>{GOOGLE_BUSINESS_DISCONNECT}</Button>
            </div>
          </div>
          <p className="text-sm text-muted-foreground">{GOOGLE_BUSINESS_CONNECTED_NOTE}</p>
        </>
      ) : overview.status === "expired" ? (
        <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">{GOOGLE_BUSINESS_EXPIRED}</p>
      ) : (
        <div className="rounded-xl bg-muted/60 px-4 py-3">
          <p className="text-sm font-medium">{GOOGLE_BUSINESS_INTRO}</p>
          <p className="mt-1 text-sm text-muted-foreground">{GOOGLE_BUSINESS_INTRO_NOTE}</p>
        </div>
      )}
    </section>
  );
}

export function GoogleBusinessCard() {
  const qc = useQueryClient();
  const load = useServerFn(getGoogleBusinessOverview);
  const start = useServerFn(startGoogleBusinessConnect);
  const listProfiles = useServerFn(listGoogleBusinessProfileChoices);
  const choose = useServerFn(chooseGoogleBusinessProfileFn);
  const disconnect = useServerFn(disconnectGoogleBusinessFn);
  const [changing, setChanging] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const q = useQuery({ queryKey: KEY, queryFn: () => load(), retry: false });
  const overview = q.data?.available ? q.data : null;
  const choosing = !!overview && (overview.status === "pending" || (changing && overview.status === "connected"));
  const profiles = useQuery({ queryKey: PROFILES_KEY, queryFn: () => listProfiles(), enabled: choosing, retry: false, staleTime: 0, gcTime: 0 });

  // Întoarcerea de la Google: mesajul rămâne în card, iar adresa se curăță.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const error = params.get("gbp_error");
    if (error) setNotice(error === "demo" ? REVIEW_DEMO_MESSAGES.publish : googleBusinessErrorText(error));
    if (error || params.get("gbp")) {
      params.delete("gbp");
      params.delete("gbp_error");
      const qs = params.toString();
      window.history.replaceState(null, "", `${window.location.pathname}${qs ? `?${qs}` : ""}`);
    }
  }, []);

  // O citire eșuată a profilurilor poate însemna conexiune expirată: starea se recitește.
  useEffect(() => {
    if (profiles.isError) void qc.invalidateQueries({ queryKey: KEY });
  }, [profiles.isError, qc]);

  const refresh = () => qc.invalidateQueries({ queryKey: KEY });
  const fail = (e: unknown) => {
    setNotice(message(e));
    void refresh();
  };
  const connect = useMutation({
    mutationFn: (_: void) => start(),
    onSuccess: ({ url }) => window.location.assign(url),
    onError: fail,
  });
  const use = useMutation({
    mutationFn: (profile: GoogleBusinessProfile) => choose({ data: { accountId: profile.accountId, locationId: profile.locationId } }),
    onSuccess: () => {
      setChanging(false);
      setNotice(null);
      void refresh();
    },
    onError: fail,
  });
  const drop = useMutation({
    mutationFn: (_: void) => disconnect(),
    onSuccess: () => {
      setChanging(false);
      setNotice(null);
      void refresh();
    },
    onError: fail,
  });

  // Oprit din SuperAdmin, fără secrete sau citire eșuată: cardul nu apare.
  if (!overview) return null;

  return (
    <>
      <GoogleBusinessView
        overview={overview}
        choosing={choosing}
        profiles={choosing && profiles.isSuccess ? profiles.data.profiles : null}
        profilesError={choosing && profiles.isError ? message(profiles.error) : null}
        notice={notice}
        busy={connect.isPending || use.isPending || drop.isPending}
        onConnect={() => {
          setNotice(null);
          connect.mutate(undefined);
        }}
        onUse={(profile) => use.mutate(profile)}
        // Fără profil ales încă, „Renunță” retrage accesul abia primit; la „Schimbă profilul” doar închide alegerea.
        onCancel={() => (overview.status === "pending" ? drop.mutate(undefined) : setChanging(false))}
        onChange={() => {
          setNotice(null);
          setChanging(true);
        }}
        onDisconnect={() => setConfirm(true)}
      />
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title="Deconectezi profilul Google?"
        description="Accesul la profilul agenției se șterge din Habitoo și se revocă la Google. Agenții nu vor mai putea posta pe Google."
        confirmLabel={GOOGLE_BUSINESS_DISCONNECT}
        destructive
        onConfirm={() => drop.mutate(undefined)}
      />
    </>
  );
}
