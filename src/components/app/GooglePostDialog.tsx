// GB2 — fereastra „Postează pe Google”, după modelul aprobat: o fotografie, textul (cel mult 1.500 de caractere, fără telefon),
// butonul din postare și previzualizarea alături (sub formular pe ecran îngust). Pleacă doar la „Publică pe Google”.
import { useMemo, useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, Sparkles } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/sonner";
import { cn } from "@/lib/utils";
import { useHabiNamed } from "@/components/habi/habi-look-context";
import { generateMarketing } from "@/lib/ai/agents/marketing/marketing.functions";
import { editGooglePostFn, publishGooglePostFn } from "@/lib/google-business/google-post.functions";
import {
  GOOGLE_POST_ACTION,
  GOOGLE_POST_BUTTON,
  GOOGLE_POST_CALL_NO_PHONE,
  GOOGLE_POST_CTA_HINTS,
  GOOGLE_POST_CTA_LABELS,
  GOOGLE_POST_DIALOG_EDIT,
  GOOGLE_POST_MAX,
  GOOGLE_POST_NOTHING_CHANGES,
  GOOGLE_POST_NOTHING_LEAVES,
  GOOGLE_POST_NO_PHONE,
  GOOGLE_POST_NO_PHOTOS,
  GOOGLE_POST_PHOTO,
  GOOGLE_POST_PREVIEW,
  GOOGLE_POST_PROCESSING,
  GOOGLE_POST_PUBLISH,
  GOOGLE_POST_REJECTED,
  GOOGLE_POST_REWRITE,
  GOOGLE_POST_SAVE,
  GOOGLE_POST_TEXT,
  googlePostCounter,
  googlePostTextError,
  type GooglePostCta,
  type GooglePostResult,
  type GooglePostingContext,
} from "@/lib/google-business/google-post";

export type GooglePostPhoto = { id: string; url: string; alt?: string | null };
type Ctx = Extract<GooglePostingContext, { available: true }>;

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? "").join("") || "G";

export function GooglePostDialog(props: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: "create" | "edit";
  propertyId: string;
  ctx: Ctx;
  agencyName: string;
  photos: GooglePostPhoto[];
  defaultText: string;
  aiEnabled: boolean;
  onDone: (result: GooglePostResult) => void;
}) {
  const { ctx, photos, mode } = props;
  const editing = mode === "edit" && ctx.post ? ctx.post : null;
  const hasPhone = ctx.profile?.hasPhone === true;
  const named = useHabiNamed();
  const publish = useServerFn(publishGooglePostFn);
  const edit = useServerFn(editGooglePostFn);
  const runAi = useServerFn(generateMarketing);
  const lock = useRef(false);

  const [imageId, setImageId] = useState<string | null>(() => photos.find((p) => p.id === editing?.imageId)?.id ?? photos[0]?.id ?? null);
  const [text, setText] = useState(() => editing?.text ?? props.defaultText);
  const [cta, setCta] = useState<GooglePostCta>(() => (editing?.cta === "call" && hasPhone ? "call" : "learn_more"));
  const [proposal, setProposal] = useState<string | null>(null);

  const photo = useMemo(() => photos.find((p) => p.id === imageId) ?? null, [photos, imageId]);
  const textError = googlePostTextError(text);
  const profileName = ctx.profile?.name || props.agencyName;
  const subtitle = [ctx.profile?.name, ctx.profile?.address].filter(Boolean).join(" · ");

  const send = useMutation({
    mutationFn: () => {
      if (!imageId) throw new Error(GOOGLE_POST_NO_PHOTOS);
      const data = { propertyId: props.propertyId, text: text.trim(), cta, imageId };
      return editing ? edit({ data }) : publish({ data });
    },
    onSuccess: (result) => {
      const status = result.post?.status;
      if (status === "rejected") toast.error(GOOGLE_POST_REJECTED);
      else if (status === "live") toast.success("Publicat pe Google.");
      else if (status) toast.success(GOOGLE_POST_PROCESSING);
      props.onDone(result);
    },
    onError: (e) => toast.error(e instanceof Error && e.message ? e.message : "Postarea nu a reușit. Încearcă din nou."),
    onSettled: () => { lock.current = false; },
  });

  // Funcția AI de text existentă; rezultatul este doar propus, utilizatorul hotărăște dacă îl folosește.
  const ai = useMutation({
    mutationFn: () => runAi({ data: { propertyIds: [props.propertyId], channel: "facebook", contentType: "social_post", tone: "professional", length: "standard" } }),
    onSuccess: (res) => {
      const body = res.run?.results?.[0]?.content?.body?.trim();
      if (res.status !== "ok" || !body || res.run?.results[0]?.validationStatus === "invalid") return void toast.error(res.message ?? "Textul nu a putut fi generat acum.");
      setProposal(body.slice(0, GOOGLE_POST_MAX));
    },
    onError: () => toast.error("Textul nu a putut fi generat acum."),
  });

  const submit = () => {
    if (lock.current || send.isPending || textError || !imageId) return;
    lock.current = true;
    send.mutate();
  };

  return (
    <Dialog open={props.open} onOpenChange={(v) => !send.isPending && props.onOpenChange(v)}>
      <DialogContent className="max-h-[94vh] max-w-5xl overflow-y-auto" data-testid="google-post-dialog">
        <DialogHeader>
          <DialogTitle>{editing ? GOOGLE_POST_DIALOG_EDIT : GOOGLE_POST_ACTION}</DialogTitle>
          <DialogDescription>{subtitle || props.agencyName}</DialogDescription>
        </DialogHeader>

        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,420px)]">
          <div className="min-w-0 space-y-5">
            <div className="space-y-2">
              <p className="text-sm font-medium" id="google-post-photo">{GOOGLE_POST_PHOTO}</p>
              {photos.length === 0 ? (
                <p className="text-sm text-muted-foreground" role="alert">{GOOGLE_POST_NO_PHOTOS}</p>
              ) : (
                <div role="radiogroup" aria-labelledby="google-post-photo" className="flex max-h-44 min-w-0 flex-wrap gap-2 overflow-y-auto pb-1">
                  {photos.map((p, i) => (
                    <button
                      key={p.id}
                      type="button"
                      role="radio"
                      aria-checked={p.id === imageId}
                      aria-label={p.alt?.trim() || `Fotografia ${i + 1}`}
                      onClick={() => setImageId(p.id)}
                      className={cn("size-20 shrink-0 overflow-hidden rounded-xl border-2 focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-hidden sm:size-24", p.id === imageId ? "border-gold" : "border-transparent opacity-75")}
                    >
                      <img src={p.url} alt="" className="size-full object-cover" />
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="google-post-text" className="text-sm font-medium">{GOOGLE_POST_TEXT}</label>
                <span className={cn("text-xs tabular-nums", text.trim().length > GOOGLE_POST_MAX ? "text-destructive" : "text-muted-foreground")} data-testid="google-post-counter">{googlePostCounter(text.trim())}</span>
              </div>
              <Textarea id="google-post-text" rows={8} value={text} onChange={(e) => setText(e.target.value)} aria-invalid={!!textError} aria-describedby="google-post-text-hint" />
              <div className="grid grid-cols-[minmax(0,1fr)] items-center gap-2 sm:grid-cols-[auto_minmax(0,1fr)]">
                {props.aiEnabled ? (
                  <Button type="button" variant="outline" className="h-10 justify-self-start" onClick={() => ai.mutate()} disabled={ai.isPending || send.isPending}>
                    {ai.isPending ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />} {named(GOOGLE_POST_REWRITE)}
                  </Button>
                ) : <span />}
                <p id="google-post-text-hint" role={textError ? "alert" : undefined} className={cn("text-xs sm:text-right", textError ? "text-destructive" : "text-muted-foreground")}>{textError ?? GOOGLE_POST_NO_PHONE}</p>
              </div>
              {proposal ? (
                <div className="space-y-2 rounded-xl border border-border p-3" data-testid="google-post-proposal">
                  <Textarea aria-label="Text propus" readOnly rows={5} value={proposal} />
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" size="sm" onClick={() => { setText(proposal); setProposal(null); }}>Folosește textul</Button>
                    <Button type="button" size="sm" variant="ghost" onClick={() => setProposal(null)}>Renunță</Button>
                  </div>
                </div>
              ) : null}
            </div>

            <div className="space-y-2">
              <p className="text-sm font-medium" id="google-post-cta">{GOOGLE_POST_BUTTON}</p>
              <div role="radiogroup" aria-labelledby="google-post-cta" className="grid grid-cols-2 gap-1 rounded-xl bg-muted p-1">
                {(["learn_more", "call"] as const).map((value) => {
                  const off = value === "call" && !hasPhone;
                  return (
                    <button
                      key={value}
                      type="button"
                      role="radio"
                      aria-checked={cta === value}
                      disabled={off}
                      onClick={() => setCta(value)}
                      className={cn("min-h-11 rounded-[10px] px-3 text-sm font-medium focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-hidden disabled:opacity-50", cta === value ? "bg-gold text-gold-foreground" : "text-foreground")}
                    >
                      {GOOGLE_POST_CTA_LABELS[value]}
                    </button>
                  );
                })}
              </div>
              <p className="text-xs text-muted-foreground">{GOOGLE_POST_CTA_HINTS[cta]}</p>
              {hasPhone ? null : <p className="text-xs text-muted-foreground" data-testid="google-post-no-phone">{GOOGLE_POST_CALL_NO_PHONE}</p>}
            </div>
          </div>

          <div className="min-w-0 space-y-2" aria-label="Previzualizare">
            <p className="text-sm font-medium">{GOOGLE_POST_PREVIEW}</p>
            <div className="overflow-hidden rounded-2xl border border-border bg-[#FFFFFF] text-[#1F1F1F] [overflow-wrap:anywhere]" data-testid="google-post-preview">
              <div className="flex items-center gap-3 px-4 py-3">
                <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-[#14212E] text-sm font-semibold text-[#E0B25B]">{initials(profileName)}</span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold">{profileName}</span>
                  <span className="block text-xs text-[#5F6368]">acum</span>
                </span>
              </div>
              {photo ? <img src={photo.url} alt="" className="aspect-[4/3] w-full object-cover" /> : <div className="aspect-[4/3] w-full bg-[#E8EAED]" />}
              <div className="space-y-3 px-4 py-3">
                <p className="max-h-56 overflow-y-auto text-sm whitespace-pre-line">{text.trim()}</p>
                <p className="text-sm font-semibold text-[#1A56C4]">{GOOGLE_POST_CTA_LABELS[cta]}</p>
              </div>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-[minmax(0,1fr)] items-center gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
          <p className="text-xs text-muted-foreground">{editing ? GOOGLE_POST_NOTHING_CHANGES : GOOGLE_POST_NOTHING_LEAVES}</p>
          <Button className="h-11" onClick={submit} disabled={send.isPending || !!textError || !imageId}>
            {send.isPending ? <Loader2 className="size-4 animate-spin" /> : null} {editing ? GOOGLE_POST_SAVE : GOOGLE_POST_PUBLISH}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
