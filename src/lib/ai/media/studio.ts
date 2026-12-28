/** Studio AI: cuvintele paginii (operații, indicații, stări). Fără secrete; sigur în browser. Le folosesc pagina de pe site și aplicația de telefon. */
export type StudioKindKey = "photo_enhance" | "photo_video" | "marketing_image";

export const STUDIO_KINDS: { kind: StudioKindKey; label: string; needsPhoto: boolean; hint: string; placeholder: string }[] = [
  {
    kind: "photo_enhance",
    label: "Îmbunătățire poză",
    needsPhoto: true,
    hint: "Încarcă o fotografie a proprietății. Lasă instrucțiunea goală pentru o curățare naturală a luminii și a culorilor.",
    placeholder: "ex. lumină naturală mai clară, fără să modifici camera",
  },
  {
    kind: "photo_video",
    label: "Video de prezentare",
    needsPhoto: true,
    hint: "Dintr-o fotografie se creează un scurt video de prezentare. Durează de obicei 1–3 minute.",
    placeholder: "ex. mișcare lentă de cameră prin living",
  },
  {
    kind: "marketing_image",
    label: "Imagine marketing",
    needsPhoto: false,
    hint: "Descrie imaginea de care ai nevoie pentru postări sau materiale. Nu folosi această imagine ca fotografie a proprietății.",
    placeholder: "ex. banner curat cu text „Casă nouă în Pipera”, tonuri calde",
  },
];

export const STUDIO_STATUS: Record<"running" | "succeeded" | "failed", { label: string; state: "pending" | "published" | "error" }> = {
  running: { label: "În lucru", state: "pending" },
  succeeded: { label: "Gata", state: "published" },
  failed: { label: "Eșuat", state: "error" },
};

export const STUDIO_KIND_LABEL: Record<StudioKindKey, string> = {
  photo_enhance: "Îmbunătățire poză",
  photo_video: "Video de prezentare",
  marketing_image: "Imagine marketing",
};

export const STUDIO_DESCRIPTION = "Îmbunătățește fotografiile proprietăților, creează un scurt video de prezentare dintr-o poză sau generează imagini pentru materiale de marketing.";
export const STUDIO_NOT_CONFIGURED = "Contul de generare nu este conectat încă. Roagă administratorul platformei să îl conecteze.";
export const STUDIO_NOTE = "Rezultatele rămân în agenția ta. Nimic nu se publică automat.";
export const STUDIO_STARTED = "Generarea a pornit. Rezultatul apare aici când este gata.";
export const STUDIO_DELETED = "Șters.";
export const STUDIO_NO_RESULT = "Fără rezultat";
