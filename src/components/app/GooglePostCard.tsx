// GB2 — cardul „Google” din fila „Promovare”. Cât timp funcția e oprită din SuperAdmin, cardul nu apare deloc.
// Stările din modelul aprobat: nepostat, publicat (plus în verificare și respinsă), profil neconectat.
// Nimic nu pleacă la Google fără apăsarea utilizatorului.
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { Store } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/app/ConfirmDialog";
import { toast } from "@/components/ui/sonner";
import { cn } from "@/lib/utils";
import { deleteGooglePostFn, getGooglePostingContext } from "@/lib/google-business/google-post.functions";
import { GOOGLE_BUSINESS_EXPIRED } from "@/lib/google-business/messages";
import {
  GOOGLE_POST_ACTION,
  GOOGLE_POST_ADMIN_ONLY,
  GOOGLE_POST_CONNECT,
  GOOGLE_POST_DELETE,
  GOOGLE_POST_EDIT,
  GOOGLE_POST_GONE,
  GOOGLE_POST_LIVE_BADGE,
  GOOGLE_POST_NEW_BADGE,
  GOOGLE_POST_NEW_TEXT,
  GOOGLE_POST_NOT_CONNECTED,
  GOOGLE_POST_NOT_PUBLIC,
  GOOGLE_POST_NOT_YET,
  GOOGLE_POST_OWN_ONLY,
  GOOGLE_POST_PROCESSING,
  GOOGLE_POST_PROCESSING_BADGE,
  GOOGLE_POST_REJECTED,
  GOOGLE_POST_REJECTED_BADGE,
  GOOGLE_POST_SENDING,
  GOOGLE_POST_TITLE,
  GOOGLE_POST_VIEW,
  googlePostedLine,
  type GooglePostingContext,
} from "@/lib/google-business/google-post";
import { GooglePostDialog, type GooglePostPhoto } from "@/components/app/GooglePostDialog";

type Ctx = Extract<GooglePostingContext, { available: true }>;
export const googlePostingKey = (propertyId: string) => ["google-posting", propertyId] as const;

const BADGE = "rounded-pill px-2 py-0.5 text-xs font-semibold";

export function GooglePostCardView({ ctx, now, busy, onPost, onEdit, onDelete }: { ctx: Ctx; now?: Date; busy?: boolean; onPost: () => void; onEdit: () => void; onDelete: () => void }) {
  const post = ctx.connection === "connected" ? ctx.post : null;
  const state = ctx.connection !== "connected" ? "disconnected" : post ? post.status : "new";
  const blocked = !ctx.canPost ? GOOGLE_POST_OWN_ONLY : !ctx.offerLink ? GOOGLE_POST_NOT_PUBLIC : null;
  const badge =
    state === "new" ? <span className={cn(BADGE, "bg-gold-tint text-gold-dark")}>{GOOGLE_POST_NEW_BADGE}</span>
    : state === "live" ? <span className={cn(BADGE, "bg-success/15 text-success")}>{GOOGLE_POST_LIVE_BADGE}</span>
    : state === "processing" || state === "sending" ? <span className={cn(BADGE, "bg-muted text-muted-foreground")}>{GOOGLE_POST_PROCESSING_BADGE}</span>
    : state === "rejected" ? <span className={cn(BADGE, "bg-destructive/10 text-destructive")}>{GOOGLE_POST_REJECTED_BADGE}</span>
    : null;
  const text =
    state === "disconnected" ? (ctx.connection === "expired" ? GOOGLE_BUSINESS_EXPIRED : GOOGLE_POST_NOT_CONNECTED)
    : state === "new" ? GOOGLE_POST_NEW_TEXT
    : state === "live" ? googlePostedLine(post?.postedAt ?? null, post?.postedByName ?? null, now)
    : state === "sending" ? GOOGLE_POST_SENDING
    : state === "processing" ? GOOGLE_POST_PROCESSING
    : GOOGLE_POST_REJECTED;

  return (
    <div className="flex flex-col gap-3 rounded-[14px] border border-border bg-card p-4 sm:p-5" data-testid="google-post-card" data-state={state}>
      <div className="flex items-start justify-between gap-2">
        <span className="grid size-12 place-items-center rounded-xl bg-info text-info-foreground" aria-hidden="true">
          <Store className="size-6" />
        </span>
        {badge}
      </div>
      <div className="flex-1">
        <h3 className="text-base font-bold">{GOOGLE_POST_TITLE}</h3>
        <p className={cn("mt-1 text-[13px]", state === "rejected" ? "text-destructive" : "text-muted-foreground")} role={state === "rejected" ? "alert" : undefined}>{text}</p>
      </div>

      {state === "disconnected" ? (
        <>
          {ctx.isAdmin ? (
            <Button asChild variant="outline" className="h-10 w-full rounded-[10px]">
              <Link to="/app/settings" search={{ tab: "promotion" } as never}>{GOOGLE_POST_CONNECT}</Link>
            </Button>
          ) : (
            <Button variant="outline" className="h-10 w-full rounded-[10px]" disabled>{GOOGLE_POST_CONNECT}</Button>
          )}
          <p className="text-xs text-muted-foreground">{GOOGLE_POST_ADMIN_ONLY}</p>
        </>
      ) : state === "new" ? (
        <>
          <Button className="h-10 w-full rounded-[10px]" onClick={onPost} disabled={!!blocked || busy} title={blocked ?? undefined}>{GOOGLE_POST_ACTION}</Button>
          <p className="text-xs text-muted-foreground">{blocked ?? GOOGLE_POST_NOT_YET}</p>
        </>
      ) : state === "sending" ? null : (
        <>
          {state === "live" && post?.searchUrl ? (
            <Button asChild variant="outline" className="h-10 w-full rounded-[10px]">
              <a href={post.searchUrl} target="_blank" rel="noopener noreferrer">{GOOGLE_POST_VIEW}</a>
            </Button>
          ) : null}
          {ctx.canPost ? (
            <div className="flex items-center justify-between gap-3">
              <button type="button" onClick={onEdit} disabled={busy} className="min-h-9 text-sm font-medium text-gold-dark underline-offset-2 hover:underline disabled:opacity-60">{GOOGLE_POST_EDIT}</button>
              <button type="button" onClick={onDelete} disabled={busy} className="min-h-9 text-sm font-medium text-destructive underline-offset-2 hover:underline disabled:opacity-60">{GOOGLE_POST_DELETE}</button>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}

export function GooglePostCard({ propertyId, agencyName, photos, defaultText, aiEnabled }: { propertyId: string; agencyName: string; photos: GooglePostPhoto[]; defaultText: string; aiEnabled: boolean }) {
  const load = useServerFn(getGooglePostingContext);
  const remove = useServerFn(deleteGooglePostFn);
  const client = useQueryClient();
  const key = googlePostingKey(propertyId);
  // Starea de la Google se reverifică la fiecare deschidere a filei; fără reîncercări și fără citiri periodice.
  const q = useQuery({ queryKey: key, queryFn: () => load({ data: { propertyId } }), retry: false, refetchOnWindowFocus: false, staleTime: 0, gcTime: 0 });
  const [dialog, setDialog] = useState<"create" | "edit" | null>(null);
  const [confirm, setConfirm] = useState(false);
  const del = useMutation({
    mutationFn: () => remove({ data: { propertyId } }),
    onSuccess: () => {
      toast.success("Postarea a fost ștearsă de pe Google.");
      void q.refetch();
    },
    onError: (e) => {
      toast.error(e instanceof Error && e.message ? e.message : "Postarea nu a putut fi ștearsă.");
      void q.refetch();
    },
  });

  const ctx = q.data;
  if (!ctx?.available) return null;
  const setPost = (post: Ctx["post"]) => client.setQueryData(key, { ...ctx, post });

  return (
    <>
      <GooglePostCardView ctx={ctx} busy={del.isPending} onPost={() => setDialog("create")} onEdit={() => setDialog("edit")} onDelete={() => setConfirm(true)} />
      {dialog && ctx.connection === "connected" ? (
        <GooglePostDialog
          open
          onOpenChange={(open) => { if (!open) setDialog(null); }}
          mode={dialog}
          propertyId={propertyId}
          ctx={ctx}
          agencyName={agencyName}
          photos={photos}
          defaultText={defaultText}
          aiEnabled={aiEnabled}
          onDone={(result) => {
            setDialog(null);
            if (result.gone) toast.info(GOOGLE_POST_GONE);
            setPost(result.post);
            if (result.gone) void q.refetch();
          }}
        />
      ) : null}
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title="Ștergi postarea de pe Google?"
        description="Postarea dispare de pe profilul Google al agenției. Proprietatea și celelalte postări rămân neschimbate."
        confirmLabel={GOOGLE_POST_DELETE}
        destructive
        onConfirm={async () => { await del.mutateAsync().catch(() => undefined); }}
      />
    </>
  );
}
