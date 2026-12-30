/**
 * HB2 — „Alege-ți asistentul”: ecranul de la prima conectare, ca în model. Apare o singură dată;
 * orice ieșire (alegere, „mai târziu”, închidere, eroare la salvare) duce pe Acasă și nu mai întreabă.
 */
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { HABI_STANDARD, habiAskedKey, randomHabiLook, sameHabiLook, type HabiLook, type HabiSaveInput, type HabiState } from "@/lib/habi/habi-look";
import { Habi } from "./Habi";
import { HabiPicker } from "./HabiPicker";
import { celebrateHabi } from "./habi-look-context";
import { useSaveHabi } from "./use-save-habi";

export const HABI_SAVE_ERROR = "Alegerea nu a putut fi salvată. Îl poți alege oricând din Profilul meu.";

/** Răspunsul rămâne ținut minte pe acest dispozitiv și când salvarea nu a reușit. */
export function habiAnsweredLocally(userId: string): boolean {
  try {
    return window.localStorage.getItem(habiAskedKey(userId)) === "1";
  } catch {
    return false;
  }
}

export function ChooseHabi({ userId, onDone }: { userId: string; onDone: () => void }) {
  const [look, setLook] = useState<HabiLook>(HABI_STANDARD);
  const [state, setState] = useState<HabiState>("hi");
  const [beat, setBeat] = useState(0);
  const save = useSaveHabi();

  const finish = (input: HabiSaveInput) => {
    if (save.isPending) return;
    save.mutate(input, {
      onSuccess: (choice) => {
        // Bucuria e pentru alegerea făcută aici; dacă altă filă a răspuns înainte, rămâne răspunsul ei.
        if (input.kind === "look" && sameHabiLook(choice.look, input.look)) celebrateHabi();
      },
      onError: () => {
        try { window.localStorage.setItem(habiAskedKey(userId), "1"); } catch { /* fără stocare locală întrebarea revine la următoarea conectare */ }
        toast.error(HABI_SAVE_ERROR);
      },
      onSettled: onDone,
    });
  };
  const later = () => finish({ kind: "later" });

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") later();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const change = (next: HabiLook, joy: boolean) => {
    setLook(next);
    setState(joy ? "ok" : "idle");
    setBeat((value) => value + 1);
  };

  return (
    <main className="habi-go-screen" data-testid="choose-habi" aria-labelledby="choose-habi-title">
      <button type="button" className="habi-x" aria-label="Închide" onClick={later} disabled={save.isPending}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" /></svg>
      </button>
      <div className="habi-go">
        <div className="habi-big">
          <Habi key={beat} look={look} state={state} />
          <div className="habi-say">Salut! Sunt Habi, asistentul tău. Cum vrei să arăt?</div>
        </div>
        <div className="habi-pan">
          <h1 id="choose-habi-title">Alege-ți asistentul</h1>
          <p className="habi-m" style={{ marginTop: 10 }}>Îl schimbi oricând din Profilul meu.</p>
          <HabiPicker look={look} onChange={(next, part) => change(next, part !== "f")} />
          <div className="habi-ac">
            <button type="button" className="habi-gb" disabled={save.isPending} onClick={() => finish({ kind: "look", look, first: true })}>Așa îl vreau</button>
            <button type="button" className="habi-gh" disabled={save.isPending} onClick={() => change(randomHabiLook(), true)}>Surprinde-mă</button>
            <button type="button" className="habi-gh habi-gh-flat" disabled={save.isPending} onClick={later}>Îl aleg mai târziu</button>
          </div>
        </div>
      </div>
    </main>
  );
}
