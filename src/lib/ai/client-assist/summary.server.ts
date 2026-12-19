/** Rezumatul unui contact, cerut de agent. Aceeași funcție pe site și pe telefon; nu schimbă nimic în fișă. */
import type { ClientDb } from "./context.server";

export type SummaryResult = { ok: true; value: string } | { ok: false; message: string };

export async function summarizeContactForUser(userDb: ClientDb, userId: string, id: string): Promise<SummaryResult> {
  const { contactHistory } = await import("./context.server");
  const { summarizeClient } = await import("./analysis.server");
  const { paidClientAnalysis, clientAiError } = await import("./paid.server");
  try {
    const { scope, history } = await contactHistory(userDb, userId, id);
    if (!history.length) return { ok: false, message: "Contactul nu are încă un istoric pentru rezumat." };
    const summary = await paidClientAnalysis(scope.organizationId, userId, "client_summary", async provider => {
      const r = await summarizeClient(provider, history); return { value: r.summary, usage: r.usage };
    });
    return summary ? { ok: true, value: summary } : { ok: false, message: "Rezumatul nu a putut fi validat. Datele contactului nu s-au schimbat." };
  } catch (error) { return { ok: false, message: clientAiError(error) }; }
}
