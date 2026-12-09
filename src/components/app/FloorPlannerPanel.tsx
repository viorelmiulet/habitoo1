/**
 * Floor Planner — schița cadastrală devine un plan 3D orientativ.
 *
 * Interfața doar încarcă schița în stocarea agenției și apelează funcțiile de
 * server; generarea, creditele și modelul rămân pe server.
 */
import { useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Camera, Cuboid, Download, Loader2, RefreshCw, Sparkles, Trash2, Upload, X } from "lucide-react";

import { InlineLoading } from "@/components/app/LoadingState";
import { PhotoViewer } from "@/components/app/PhotoViewer";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusPill } from "@/components/ui/status-pill";
import { useCurrentUser } from "@/hooks/use-session";
import { getMyAiCredits } from "@/lib/ai/credits/credits.functions";
import { FLOOR_PLAN_MIME_TYPES, floorPlanFileError, type FloorPlanItem } from "@/lib/ai/media/floor-plan";
import { copyFloorPlanSketch, floorPlanDownloadUrl, readFloorPlanCost, uploadFloorPlanSketch } from "@/lib/ai/media/floor-plan-client";
import { deleteFloorPlan3d, getFloorPlan3d, listFloorPlans3d, startFloorPlan3d } from "@/lib/ai/media/floor-plan.functions";
import { cn } from "@/lib/utils";

export const FLOOR_PLAN_NOTE = "Plan 3D orientativ, generat de AI din schiță. Verifică-l cu schița înainte de a-l folosi.";
const PLANS_KEY = ["floor-plans"] as const;
const CREDITS_KEY = ["floor-plan-credits"] as const;
const POLL_MS = 5000;
const ACCEPT = FLOOR_PLAN_MIME_TYPES.join(",");

const STATUS: Record<FloorPlanItem["status"], { label: string; state: "pending" | "published" | "error" }> = {
  running: { label: "În lucru", state: "pending" },
  succeeded: { label: "Reușit", state: "published" },
  failed: { label: "Eșuat", state: "error" },
};
const dateFormat = new Intl.DateTimeFormat("ro-RO", { dateStyle: "medium", timeStyle: "short" });
const creditsLabel = (cost: number | null | undefined) => (cost == null ? "" : ` · ${cost} ${cost === 1 ? "credit" : "credite"}`);

type Source = { kind: "file"; file: File } | { kind: "plan"; sourceUrl: string };

export function FloorPlannerPanel() {
  const { data: session } = useCurrentUser();
  const queryClient = useQueryClient();
  const list = useServerFn(listFloorPlans3d);
  const read = useServerFn(getFloorPlan3d);
  const start = useServerFn(startFloorPlan3d);
  const removePlan = useServerFn(deleteFloorPlan3d);
  const loadCredits = useServerFn(getMyAiCredits);

  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [pendingSketch, setPendingSketch] = useState<string | null>(null);
  const [viewerAt, setViewerAt] = useState<number | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<FloorPlanItem | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);

  const plans = useQuery({ queryKey: PLANS_KEY, queryFn: () => list() });
  const credits = useQuery({ queryKey: CREDITS_KEY, queryFn: () => loadCredits(), refetchInterval: 30_000 });
  const cost = useQuery({ queryKey: ["floor-plan-cost"], queryFn: () => readFloorPlanCost(), staleTime: 5 * 60_000 });
  const items = useMemo(() => plans.data?.items ?? [], [plans.data]);
  const runningIds = useMemo(() => items.filter((item) => item.status === "running").map((item) => item.id).join(","), [items]);
  const remaining = credits.data ? Math.max(0, credits.data.limit - credits.data.used) : null;

  // Previzualizarea schiței alese; adresa locală se eliberează la schimbare.
  useEffect(() => {
    if (!file) { setPreview(null); return; }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  // O generare „în lucru” se reîmprospătează singură până se termină.
  useEffect(() => {
    if (!runningIds) return;
    const timer = setInterval(() => {
      void Promise.all(runningIds.split(",").map((id) => read({ data: { id } }).catch(() => null))).then(() => {
        void queryClient.invalidateQueries({ queryKey: PLANS_KEY });
        void queryClient.invalidateQueries({ queryKey: CREDITS_KEY });
      });
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [runningIds, read, queryClient]);

  const generate = useMutation({
    mutationFn: async (source: Source) => {
      const organizationId = session?.organization?.id;
      const userId = session?.userId;
      if (!organizationId || !userId) throw new Error("Contul tău nu este legat de o agenție.");
      const owner = { organizationId, userId };
      const sourcePath = source.kind === "file" ? await uploadFloorPlanSketch(source.file, owner) : await copyFloorPlanSketch(source.sourceUrl, owner);
      return start({ data: { sourcePath } });
    },
    onMutate: (source) => {
      setServerError(null);
      setPendingSketch(source.kind === "file" ? preview : source.sourceUrl);
    },
    onSuccess: (result, source) => {
      if (!result.ok) { setServerError(result.message); return; }
      setSelectedId(result.item.id);
      if (source.kind === "file") {
        setFile(null);
        if (fileInput.current) fileInput.current.value = "";
        if (cameraInput.current) cameraInput.current.value = "";
      }
    },
    onError: (error: Error) => setServerError(error.message),
    onSettled: () => {
      setPendingSketch(null);
      void queryClient.invalidateQueries({ queryKey: PLANS_KEY });
      void queryClient.invalidateQueries({ queryKey: CREDITS_KEY });
    },
  });

  const remove = useMutation({
    mutationFn: (id: string) => removePlan({ data: { id } }),
    onSuccess: (result, id) => {
      if (!result.ok) { setServerError(result.message); return; }
      if (selectedId === id) setSelectedId(null);
      void queryClient.invalidateQueries({ queryKey: PLANS_KEY });
    },
    onError: (error: Error) => setServerError(error.message),
  });

  const ownRunning = items.some((item) => item.status === "running" && item.createdByMe);
  const busy = generate.isPending || ownRunning;
  const selected = items.find((item) => item.id === selectedId) ?? items[0] ?? null;

  function choose(next: File | null | undefined) {
    if (!next) return;
    const problem = floorPlanFileError(next);
    setFileError(problem);
    setFile(problem ? null : next);
    if (problem) {
      if (fileInput.current) fileInput.current.value = "";
      if (cameraInput.current) cameraInput.current.value = "";
    }
  }
  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    if (!busy) choose(event.dataTransfer.files[0]);
  }

  const viewerImages = selected ? [
    ...(selected.sourceUrl ? [{ src: selected.sourceUrl, alt: "Schița încărcată" }] : []),
    ...(selected.outputUrl ? [{ src: selected.outputUrl, alt: "Planul 3D generat" }] : []),
  ] : [];
  const openViewer = (src: string | null) => { const index = viewerImages.findIndex((image) => image.src === src); if (index >= 0) setViewerAt(index); };

  return (
    <div className="space-y-6" data-testid="floor-planner">
      {serverError ? (
        <div role="alert" className="flex items-start justify-between gap-3 rounded-lg border border-danger-border bg-danger-tint p-3 text-sm text-destructive">
          <p className="min-w-0 break-words">{serverError}</p>
          <button type="button" onClick={() => setServerError(null)} aria-label="Închide mesajul" className="shrink-0 rounded-md p-1 hover:bg-background/40"><X className="size-4" aria-hidden /></button>
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)]">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><Upload className="size-4" aria-hidden /> Schița apartamentului</CardTitle>
            <p className="text-sm text-muted-foreground">JPG, PNG sau WebP, cel mult 10 MB. O schiță clară, fotografiată drept, dă cel mai bun rezultat.</p>
          </CardHeader>
          <CardContent className="space-y-4">
            <div
              onDragOver={(event) => { event.preventDefault(); if (!busy) setDragging(true); }}
              onDragLeave={() => setDragging(false)}
              onDrop={onDrop}
              className={cn("rounded-lg border-2 border-dashed p-4 text-center transition-colors", dragging ? "border-primary bg-muted" : "border-border")}
            >
              {preview ? (
                <div className="space-y-3">
                  <img src={preview} alt="Previzualizarea schiței alese" className="mx-auto max-h-64 w-full rounded-md bg-muted object-contain" />
                  <p className="truncate text-xs text-muted-foreground">{file?.name}</p>
                </div>
              ) : (
                <div className="space-y-1 py-6">
                  <Upload className="mx-auto size-6 text-muted-foreground" aria-hidden />
                  <p className="text-sm font-medium">Trage schița aici</p>
                  <p className="text-xs text-muted-foreground">sau alege fișierul de pe dispozitiv</p>
                </div>
              )}
              <div className="mt-3 flex flex-wrap justify-center gap-2">
                <Button type="button" variant="outline" className="min-h-11" disabled={busy} onClick={() => fileInput.current?.click()}>
                  <Upload className="mr-2 size-4" aria-hidden /> {file ? "Alege altă schiță" : "Alege fișierul"}
                </Button>
                <Button type="button" variant="outline" className="min-h-11 md:hidden" disabled={busy} onClick={() => cameraInput.current?.click()}>
                  <Camera className="mr-2 size-4" aria-hidden /> Fotografiază
                </Button>
              </div>
              <input ref={fileInput} type="file" accept={ACCEPT} className="sr-only" aria-label="Alege schița" tabIndex={-1} onChange={(event) => choose(event.target.files?.[0])} />
              <input ref={cameraInput} type="file" accept={ACCEPT} capture="environment" className="sr-only" aria-label="Fotografiază schița" tabIndex={-1} onChange={(event) => choose(event.target.files?.[0])} />
            </div>
            {fileError ? <p role="alert" data-testid="floor-plan-file-error" className="text-sm text-destructive">{fileError}</p> : null}

            <Button type="button" className="min-h-11 w-full" disabled={!file || busy} onClick={() => { if (file) generate.mutate({ kind: "file", file }); }}>
              {busy ? <Loader2 className="mr-2 size-4 animate-spin" aria-hidden /> : <Sparkles className="mr-2 size-4" aria-hidden />}
              Generează planul 3D{creditsLabel(cost.data)}
            </Button>
            {remaining !== null ? <p data-testid="floor-plan-credits" className="text-center text-xs text-muted-foreground">Credite AI rămase luna aceasta: {remaining}</p> : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><Cuboid className="size-4" aria-hidden /> Rezultat</CardTitle>
          </CardHeader>
          <CardContent>
            {generate.isPending ? (
              <div className="grid gap-4 sm:grid-cols-2" data-testid="floor-plan-generating">
                <Figure label="Schița" src={pendingSketch} alt="Schița din care se generează planul" />
                <div className="space-y-2">
                  <p className="text-sm font-medium">Plan 3D</p>
                  <div role="status" className="flex aspect-[4/3] w-full flex-col items-center justify-center gap-2 rounded-lg bg-muted p-4 text-center">
                    <Loader2 className="size-6 animate-spin text-muted-foreground" aria-hidden />
                    <p className="text-sm font-medium">Se generează planul…</p>
                    <p className="text-xs text-muted-foreground">Poate dura până la două minute. Nu închide pagina.</p>
                  </div>
                </div>
              </div>
            ) : plans.isLoading ? (
              <InlineLoading label="Se încarcă planurile…" />
            ) : selected ? (
              <div className="space-y-4" data-testid="floor-plan-result">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Figure label="Schița" src={selected.sourceUrl} alt="Schița încărcată" onOpen={() => openViewer(selected.sourceUrl)} />
                  {selected.outputUrl ? (
                    <Figure label="Plan 3D" src={selected.outputUrl} alt="Planul 3D generat" onOpen={() => openViewer(selected.outputUrl)} />
                  ) : (
                    <div className="space-y-2">
                      <p className="text-sm font-medium">Plan 3D</p>
                      <div role="status" className="flex aspect-[4/3] w-full flex-col items-center justify-center gap-2 rounded-lg bg-muted p-4 text-center text-sm">
                        {selected.status === "running" ? (
                          <>
                            <Loader2 className="size-6 animate-spin text-muted-foreground" aria-hidden />
                            <p className="font-medium">Se generează planul…</p>
                            <p className="text-xs text-muted-foreground">Poate dura până la două minute.</p>
                          </>
                        ) : (
                          <p className="break-words text-destructive">{selected.error ?? "Planul nu a putut fi generat."}</p>
                        )}
                      </div>
                    </div>
                  )}
                </div>
                {selected.outputUrl ? <p className="text-sm text-muted-foreground">{FLOOR_PLAN_NOTE}</p> : null}
                <div className="flex flex-wrap gap-2">
                  {selected.outputUrl ? (
                    <Button asChild variant="outline" className="min-h-11">
                      <a href={floorPlanDownloadUrl(selected.outputUrl, selected.createdAt)} target="_blank" rel="noreferrer"><Download className="mr-2 size-4" aria-hidden /> Descarcă</a>
                    </Button>
                  ) : null}
                  {selected.sourceUrl && selected.status !== "running" ? (
                    <Button type="button" variant="outline" className="min-h-11" disabled={busy} onClick={() => generate.mutate({ kind: "plan", sourceUrl: selected.sourceUrl! })}>
                      <RefreshCw className="mr-2 size-4" aria-hidden /> Regenerează{creditsLabel(cost.data)}
                    </Button>
                  ) : null}
                  {selected.createdByMe ? (
                    <Button type="button" variant="ghost" className="min-h-11 text-destructive hover:text-destructive" disabled={remove.isPending || selected.status === "running"} onClick={() => setConfirmDelete(selected)}>
                      <Trash2 className="mr-2 size-4" aria-hidden /> Șterge
                    </Button>
                  ) : null}
                </div>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-2 py-12 text-center">
                <Cuboid className="size-8 text-muted-foreground" aria-hidden />
                <p className="text-sm text-muted-foreground">Încarcă o schiță și apasă „Generează planul 3D”. Rezultatul apare aici.</p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader><CardTitle>Istoric</CardTitle></CardHeader>
        <CardContent>
          {plans.isError ? (
            <p className="text-sm text-destructive">{plans.error instanceof Error ? plans.error.message : "Planurile nu au putut fi citite."}</p>
          ) : items.length === 0 ? (
            <p className="text-sm text-muted-foreground">{plans.isLoading ? "Se încarcă…" : "Niciun plan generat încă."}</p>
          ) : (
            <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" data-testid="floor-plan-history">
              {items.map((item) => {
                const thumb = item.outputUrl ?? item.sourceUrl;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => { setSelectedId(item.id); setServerError(null); }}
                      aria-pressed={selected?.id === item.id}
                      className={cn("grid min-h-11 w-full grid-cols-[4.5rem_minmax(0,1fr)] items-center gap-3 rounded-lg border p-2 text-left transition-colors hover:bg-muted", selected?.id === item.id ? "border-primary" : "border-border")}
                    >
                      <span className="flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-md bg-muted">
                        {thumb ? <img src={thumb} alt="" loading="lazy" className="size-full object-cover" /> : <Cuboid className="size-4 text-muted-foreground" aria-hidden />}
                      </span>
                      <span className="min-w-0 space-y-1">
                        <span className="block truncate text-sm font-medium">{dateFormat.format(new Date(item.createdAt))}</span>
                        <StatusPill state={STATUS[item.status].state}>{STATUS[item.status].label}</StatusPill>
                        {item.status === "failed" && item.error ? <span className="line-clamp-2 block text-xs text-destructive">{item.error}</span> : null}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      <PhotoViewer images={viewerImages} title="Schița și planul 3D" openAt={viewerAt} onOpenAtChange={setViewerAt} />
      <AlertDialog open={confirmDelete !== null} onOpenChange={(open) => { if (!open) setConfirmDelete(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Ștergi acest plan?</AlertDialogTitle>
            <AlertDialogDescription>Planul 3D și schița lui se șterg definitiv. Creditele folosite nu se restituie.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Renunță</AlertDialogCancel>
            <AlertDialogAction onClick={() => { if (confirmDelete) remove.mutate(confirmDelete.id); setConfirmDelete(null); }}>Șterge planul</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function Figure({ label, src, alt, onOpen }: { label: string; src: string | null; alt: string; onOpen?: () => void }) {
  const image = src ? <img src={src} alt={alt} className="aspect-[4/3] w-full rounded-lg bg-muted object-contain" /> : (
    <div className="flex aspect-[4/3] w-full items-center justify-center rounded-lg bg-muted text-xs text-muted-foreground">Schița nu mai este disponibilă.</div>
  );
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium">{label}</p>
      {src && onOpen ? (
        <button type="button" onClick={onOpen} aria-label={`Mărește: ${alt}`} className="block w-full cursor-zoom-in rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">{image}</button>
      ) : image}
    </div>
  );
}
