/**
 * CV0 — fișier de pregătire al suitei: nimic nu iese din sandbox. Modulele care ating exteriorul (clientul de
 * server, emailul, AI-ul) sunt înlocuite prin `resolve.alias` în `vitest.contracts-cv0.config.ts`, cu fișierele din
 * `stubs/`: `vi.mock` nu este de încredere aici, pentru că părțile unei traduceri se importă în paralel și, la
 * importuri simultane, o parte dintre ele primeau modulul real.
 */
import { vi } from "vitest";
import { cv0 } from "./state";

process.env["TZ"] = "UTC"; // ca pe serverul aplicației
process.env["CONTRACT_PII_KEY"] = "cv0-cheie-doar-pentru-teste";
process.env["LOVABLE_API_KEY"] = "cv0-fara-valoare-reala";
// Nicio cheie reală nu rămâne la îndemâna codului testat.
for (const key of Object.keys(process.env)) if (/GEMINI|MISTRAL|OPENAI|ANTHROPIC|FAL_KEY|MAILGUN|RESEND|SUPABASE|SERVICE_ROLE/i.test(key)) delete process.env[key];

/** ANAF este singura adresă externă pe care codul o cheamă direct; răspunde testul. Orice altă adresă este refuzată și notată. */
vi.stubGlobal("fetch", async (input: unknown, init?: { body?: string }) => {
  const url = String(input instanceof Request ? input.url : input);
  if (!url.startsWith("https://webservicesp.anaf.ro/")) {
    cv0.blocked.push(new URL(url).host);
    throw new Error(`cv0: apel extern refuzat în teste: ${new URL(url).host}`);
  }
  const asked = JSON.parse(init?.body ?? "[]") as { cui: number }[];
  const cui = asked[0]?.cui ?? 0;
  cv0.anaf.calls.push(cui);
  const answer = cv0.anaf.answer(cui);
  if (answer instanceof Error) throw answer;
  if (typeof answer === "number") return new Response("eroare", { status: answer });
  return new Response(JSON.stringify(answer), { status: 200, headers: { "Content-Type": "application/json" } });
});
