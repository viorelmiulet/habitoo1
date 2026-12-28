// Textul unei erori pentru jurnale și note de procesare: numai mesajul și codul. `details` și `hint` rămân pe
// dinafară, fiindcă la erorile bazei de date pot cuprinde valorile rândului refuzat, adică datele clientului.
export function portalErrorText(error: unknown): string {
  if (error && typeof error === "object") {
    const record = error as Record<string, unknown>;
    const raw = record["message"];
    const message = typeof raw === "string" && raw.trim() ? raw.trim() : null;
    const rawCode = record["code"];
    const code = typeof rawCode === "string" || typeof rawCode === "number" ? String(rawCode).trim() : "";
    if (!message && !code) return "eroare fără mesaj";
    return [message ?? "eroare fără mesaj", code ? `(cod ${code})` : null].filter(Boolean).join(" ");
  }
  if (typeof error === "string" && error.trim()) return error.trim();
  return "eroare necunoscută";
}
