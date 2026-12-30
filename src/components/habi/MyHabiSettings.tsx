/**
 * HB2 — „Asistentul meu” din Profilul meu, ca în model: opțiunile, previzualizarea, „Salvează” și
 * „Revino la Habi standard”. O schimbare nesalvată rămâne numai aici; restul platformei arată alegerea salvată.
 */
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { HABI_STANDARD, habiLookName, sameHabiLook, type HabiLook, type HabiState } from "@/lib/habi/habi-look";
import { Habi } from "./Habi";
import { HabiPicker } from "./HabiPicker";
import { useHabiLook } from "./habi-look-context";
import { useSaveHabi } from "./use-save-habi";
import { useAiFeatures } from "@/hooks/use-ai-features";

/** Secțiunea din Profilul meu: numai cu asistentul pornit pe agenție și numai în propriul cont. */
export function MyHabiSection({ own }: { own: boolean }) {
  const { isEnabled } = useAiFeatures();
  if (!own || !isEnabled("ai_assistant")) return null;
  return (
    <div className="mt-6" id="asistentul-meu">
      <MyHabiSettings />
    </div>
  );
}

export function MyHabiSettings() {
  const saved = useHabiLook();
  const [look, setLook] = useState<HabiLook>(saved);
  const [state, setState] = useState<HabiState>("idle");
  const [beat, setBeat] = useState(0);
  const save = useSaveHabi();
  // Alegerea salvată din altă filă sau de pe alt dispozitiv înlocuiește ciorna numai când se schimbă ea.
  useEffect(() => setLook(saved), [saved]);

  const same = sameHabiLook(look, saved);
  const show = (next: HabiLook, nextState: HabiState) => {
    setLook(next);
    setState(nextState);
    setBeat((value) => value + 1);
  };
  const submit = () => {
    if (same || save.isPending) return;
    save.mutate(sameHabiLook(look, HABI_STANDARD) ? { kind: "standard" } : { kind: "look", look, first: false }, {
      onSuccess: () => { setState("ok"); setBeat((value) => value + 1); },
      onError: () => toast.error("Alegerea nu a putut fi salvată. Încearcă din nou."),
    });
  };

  return (
    <section className="habi-set-page" data-testid="my-habi" aria-labelledby="my-habi-title">
      <h2 id="my-habi-title" className="habi-h1">Asistentul meu</h2>
      <p className="habi-m" style={{ marginTop: 8 }}>Îl vezi doar tu. Colegii și-l aleg pe al lor.</p>
      <div className="habi-set">
        <div className="habi-pan">
          <HabiPicker look={look} onChange={(next, part) => show(next, part === "f" ? "idle" : "ok")} />
        </div>
        <div className="habi-pv">
          <Habi key={beat} look={look} state={state} />
          <b data-testid="my-habi-name">{habiLookName(look)}</b>
          <button type="button" className="habi-gb" disabled={same || save.isPending} onClick={submit}>
            {same ? "Salvat" : save.isPending ? "Se salvează…" : "Salvează"}
          </button>
          <button type="button" className="habi-std" onClick={() => show(HABI_STANDARD, "idle")}>Revino la Habi standard</button>
        </div>
      </div>
    </section>
  );
}
