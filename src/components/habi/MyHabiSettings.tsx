/**
 * HB2 — „Asistentul meu” din Profilul meu, ca în model: opțiunile, previzualizarea, „Salvează” și
 * „Revino la Habi standard”. O schimbare nesalvată rămâne numai aici; restul platformei arată alegerea salvată.
 */
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { checkHabiName, HABI_DEFAULT_NAME, HABI_STANDARD, habiLookName, habiNameColumn, sameHabiLook, type HabiLook, type HabiState } from "@/lib/habi/habi-look";
import { HABI_STANDARD_BUTTON } from "@/lib/habi/habi-texts";
import { Habi } from "./Habi";
import { HabiNameField, HabiPicker } from "./HabiPicker";
import { useHabiLook, useHabiName } from "./habi-look-context";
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
  // NU1 — numele: aceeași ciornă ca aspectul; „Salvează” devine activ și când se schimbă doar numele.
  const savedName = useHabiName();
  const [name, setName] = useState<string>(savedName);
  const [nameError, setNameError] = useState<string | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  useEffect(() => { setName(savedName); setNameError(null); }, [savedName]);
  const nameCheck = checkHabiName(name);
  const changeName = (next: string) => {
    setName(next);
    if (nameError) { const check = checkHabiName(next); setNameError(check.ok ? null : check.error); }
  };

  const same = sameHabiLook(look, saved) && nameCheck.ok && nameCheck.name === savedName;
  const show = (next: HabiLook, nextState: HabiState) => {
    setLook(next);
    setState(nextState);
    setBeat((value) => value + 1);
  };
  const submit = () => {
    if (same || save.isPending) return;
    if (!nameCheck.ok) {
      setNameError(nameCheck.error);
      nameRef.current?.focus();
      return;
    }
    const named = habiNameColumn(nameCheck.name);
    save.mutate(sameHabiLook(look, HABI_STANDARD) && named === null ? { kind: "standard", name: null } : { kind: "look", look, first: false, name: named }, {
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
          <HabiNameField value={name} onChange={changeName} error={nameError} inputRef={nameRef} />
          <HabiPicker look={look} onChange={(next, part) => show(next, part === "f" ? "idle" : "ok")} />
        </div>
        <div className="habi-pv">
          <Habi key={beat} look={look} state={state} />
          <b data-testid="my-habi-name">{name.trim() || HABI_DEFAULT_NAME}</b>
          <span className="habi-m" data-testid="my-habi-look">{habiLookName(look)}</span>
          <button type="button" className="habi-gb" disabled={same || save.isPending} onClick={submit}>
            {same ? "Salvat" : save.isPending ? "Se salvează…" : "Salvează"}
          </button>
          <button type="button" className="habi-std" onClick={() => { show(HABI_STANDARD, "idle"); setName(HABI_DEFAULT_NAME); setNameError(null); }}>{HABI_STANDARD_BUTTON}</button>
        </div>
      </div>
    </section>
  );
}
