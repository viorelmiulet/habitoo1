import { createFileRoute } from "@tanstack/react-router";

import { handoffSetCookie, isHandoffChallenge, readHandoffCookie } from "@/lib/mobile-google-handoff";
import { type HandoffPageView, handoffPageHeaders, handoffPageHtml } from "@/lib/mobile-google-handoff-page";

const randomHex = (bytes: number) => Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (b) => b.toString(16).padStart(2, "0")).join("");

/** Adresa site-ului care a servit pagina; intră numai în adresa de întoarcere dată lui Google. */
function siteOrigin(request: Request): string {
  const url = new URL(request.url);
  const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
  return `${local ? url.protocol : "https:"}//${url.host}`;
}

// Pagina deschisă de aplicația de telefon pentru „Continuă cu Google”: HTML de sine stătător, fără aplicația
// site-ului, ca sesiunea site-ului din acest browser să nu fie nici citită, nici înlocuită.
// Cererea telefonului și starea stau într-un cookie al acestei căi (HttpOnly, Secure, SameSite=Lax, 10 minute),
// pe lângă `sessionStorage`; starea se dă paginii o singură dată, la întoarcere.
export const Route = createFileRoute("/intrare-aplicatie")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { handoffAttemptId, logHandoffStep } = await import("@/lib/mobile-google-handoff.server");
        const nonce = crypto.randomUUID().replace(/-/g, "");
        const query = new URL(request.url).searchParams;
        const kept = readHandoffCookie(request.headers.get("Cookie"));
        const asked = query.get("c");
        const again = asked === null && query.has("again");
        const challenge = asked !== null ? (isHandoffChallenge(asked) ? asked : null) : (kept?.challenge ?? null);
        const headers = new Headers(handoffPageHeaders(nonce));
        let view: HandoffPageView;
        if (asked !== null && !challenge) {
          // O adresă cu o cerere fără forma ei: nimic nu pornește și nimic nu este ținut minte.
          logHandoffStep("", "refused", "bad_request");
          view = { kind: "return", challenge: null, state: null, attempt: null };
        } else if (challenge && (asked !== null || again)) {
          const state = randomHex(16);
          const attempt = await handoffAttemptId(challenge);
          headers.append("Set-Cookie", handoffSetCookie({ challenge, state }));
          logHandoffStep(attempt, asked !== null ? "page_loaded" : "restart");
          view = { kind: "start", challenge, state, attempt };
        } else if (again) {
          logHandoffStep("", "refused", "stale");
          view = { kind: "stale" };
        } else if (kept) {
          // Întoarcerea de la Google: starea iese din cookie, deci nu poate fi folosită a doua oară.
          const attempt = await handoffAttemptId(kept.challenge);
          headers.append("Set-Cookie", handoffSetCookie({ challenge: kept.challenge, state: null }));
          logHandoffStep(attempt, "returned");
          view = { kind: "return", challenge: kept.challenge, state: kept.state, attempt };
        } else {
          view = { kind: "return", challenge: null, state: null, attempt: null };
        }
        return new Response(handoffPageHtml(nonce, view, siteOrigin(request)), { headers });
      },
    },
  },
});
