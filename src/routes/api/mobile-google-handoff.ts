import { createFileRoute } from "@tanstack/react-router";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

// Pagina de intrare predă aici sesiunea abia primită de la Google. Apelantul se dovedește prin chiar acea
// sesiune; răspunsul poartă numai contul și codurile, iar jurnalul nu primește nimic din cerere.
export const Route = createFileRoute("/api/mobile-google-handoff")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const header = request.headers.get("Authorization") ?? "";
        const accessToken = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
        let body: { challenge?: unknown; refreshToken?: unknown } = {};
        try {
          const text = await request.text();
          if (text.length > 6000) return json({ error: "invalid" }, 400);
          const parsed: unknown = JSON.parse(text);
          if (parsed && typeof parsed === "object") body = parsed as typeof body;
        } catch {
          return json({ error: "invalid" }, 400);
        }
        try {
          const { depositHandoffFromPage } = await import("@/lib/mobile-google-handoff.server");
          const result = await depositHandoffFromPage({ challenge: body.challenge, accessToken, refreshToken: body.refreshToken });
          if (!result.ok) return json({ error: result.status === 401 ? "unauthorized" : "invalid" }, result.status);
          return json({ email: result.email, linkCode: result.linkCode, shortCode: result.shortCode, seconds: result.seconds });
        } catch (error) {
          console.error("[mobile-google-handoff] deposit failed", error instanceof Error ? error.name : "error");
          return json({ error: "unavailable" }, 500);
        }
      },
    },
  },
});
