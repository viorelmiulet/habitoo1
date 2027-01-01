/**
 * „Notița zilei”: notiță personală (RLS: doar proprietarul), salvare automată.
 * Cu `frame` stă în coloana din dreapta a paginii Acasă, în locul fostului grafic cu lead-uri (AC1): aceeași
 * înălțime fixă (`.hb-nt`, cât `.hb-ch`), iar textul lung se derulează în interior.
 */
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { NotebookPen } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

const MAX = 2000;
const NOTE_PROMPTS = [
  "Sun proprietarul de pe Republicii până la 11 – vrea să știe câți au văzut anunțul.",
  "Confirm vizionarea de mâine la 17:00 și trimit locația pe WhatsApp.",
  "Cer extrasul de carte funciară pentru apartamentul de 3 camere.",
  "Revin la familia care caută 2 camere sub 90.000 €, au cerut și zona Nord.",
  "Programez fotograful pentru casa nouă – lumina e bună după-amiaza.",
  "Trimit oferta la doi clienți până diseară și notez cum au reacționat.",
  "Discut cu proprietarul o scădere de preț: 3 luni fără ofertă serioasă.",
  "Am promis o listă cu garsoniere lângă metrou – o trimit azi.",
  "Trec pe la terenul din Bragadiru să văd accesul și utilitățile.",
  "Pregătesc contractul de intermediere pentru semnare joi.",
];
/** Sugestie diferită în fiecare zi (după data locală); nu se salvează. */
export function notePromptFor(date: Date) {
  const day = Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000);
  return NOTE_PROMPTS[day % NOTE_PROMPTS.length];
}
type Status = "idle" | "saving" | "saved" | "error";

export function DailyNoteCard({ className, frame = false }: { className?: string; frame?: boolean }) {
  const [userId, setUserId] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [editing, setEditing] = useState(false);
  const [status, setStatus] = useState<Status>("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saved = useRef("");

  useEffect(() => {
    let alive = true;
    (async () => {
      const { data: u } = await supabase.auth.getUser();
      const id = u.user?.id ?? null;
      if (!alive || !id) return;
      setUserId(id);
      const { data } = await supabase.from("user_notes").select("content").eq("user_id", id).maybeSingle();
      if (!alive) return;
      saved.current = data?.content ?? "";
      setText(saved.current);
      setLoaded(true);
    })();
    return () => {
      alive = false;
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  async function save(value: string) {
    if (!userId || value === saved.current) return;
    setStatus("saving");
    const { error } = await supabase
      .from("user_notes")
      .upsert({ user_id: userId, content: value, updated_at: new Date().toISOString() });
    if (error) return setStatus("error");
    saved.current = value;
    setStatus("saved");
  }

  function onChange(v: string) {
    const value = v.slice(0, MAX);
    setText(value);
    setStatus("idle");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void save(value), 2000);
  }

  function clear() {
    if (timer.current) clearTimeout(timer.current);
    setText("");
    setEditing(false);
    void save("");
  }

  const empty = text.trim() === "";
  const showEditor = editing || !empty;

  const statusLine = (
    <span className="shrink-0 text-xs text-muted-foreground" aria-live="polite">
      {status === "saving" ? "Se salvează…" : status === "saved" ? "Salvat" : status === "error" ? "Nu s-a salvat" : ""}
    </span>
  );

  return (
    <section className={frame ? cn("hb-card hb-box", className) : className} {...(frame ? { style: { "--i": 7 } as CSSProperties, "data-testid": "home-note" } : {})}>
      {frame ? (
        <div className="flex min-w-0 items-baseline justify-between gap-3">
          <h2 className="hb-h2 min-w-0 truncate">Notița zilei</h2>
          {statusLine}
        </div>
      ) : (
        <div className="mb-4 flex min-w-0 items-center justify-between gap-3">
          <h2 className="flex min-w-0 items-center gap-2 text-base font-semibold">
            <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-gold-tint text-gold-dark">
              <NotebookPen className="size-4" aria-hidden />
            </span>
            <span className="truncate">Notița zilei</span>
          </h2>
          {statusLine}
        </div>
      )}
      <div className={frame ? "hb-nt" : undefined} data-note-body>
      {!loaded ? null : showEditor ? (
        <>
          <Textarea
            value={text}
            onChange={(e) => onChange(e.target.value)}
            onBlur={() => {
              if (timer.current) clearTimeout(timer.current);
              void save(text);
            }}
            maxLength={MAX}
            rows={6}
            autoFocus={editing && empty}
            placeholder={notePromptFor(new Date())}
            aria-label="Notița zilei"
            className={frame ? "min-h-0 flex-1 resize-none overflow-y-auto" : "resize-none"}
          />
          <div className="mt-2 flex shrink-0 items-center justify-between text-xs text-muted-foreground">
            <span>
              {text.length} / {MAX}
            </span>
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <button type="button" className="font-medium text-destructive hover:underline" disabled={empty}>
                  Golește
                </button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Golești notița?</AlertDialogTitle>
                  <AlertDialogDescription>Textul notiței se șterge definitiv.</AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Renunță</AlertDialogCancel>
                  <AlertDialogAction onClick={clear}>Golește</AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
        </>
      ) : (
        <div className={cn("flex flex-col items-center text-center", frame ? "my-auto max-h-full overflow-y-auto" : "py-4")}>
          <span className="grid size-11 place-items-center rounded-full bg-muted text-muted-foreground">
            <NotebookPen className="size-5" aria-hidden />
          </span>
          <p className="mt-3 text-sm font-medium">Nicio notiță încă.</p>
          <p className="mt-1 text-sm italic text-muted-foreground">Sugestie: {notePromptFor(new Date())}</p>
          <button type="button" onClick={() => setEditing(true)} className="mt-2 text-sm font-medium text-primary hover:underline">
            + Adaugă notiță
          </button>
        </div>
      )}
      </div>
    </section>
  );
}
