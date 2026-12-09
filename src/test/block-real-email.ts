/**
 * Vitest setup: no test may send a real email. Every outgoing call to a mail service that a test
 * did not replace with a mock is refused here and fails the test that made it.
 */
import net from "node:net";
import { afterAll, afterEach } from "vitest";

type GuardState = { attempts: string[]; installed: boolean };
const KEY = Symbol.for("habitoo.test.real-email-guard");
const scope = globalThis as unknown as Record<symbol, GuardState | undefined>;
const state: GuardState = (scope[KEY] ??= { attempts: [], installed: false });

const SMTP_PORTS = new Set([25, 465, 587, 2525]);
const MAIL_HOSTS = [
  /(^|\.)mailgun\.(net|org)$/, /(^|\.)resend\.com$/, /(^|\.)sendgrid\.(com|net)$/, /(^|\.)postmarkapp\.com$/,
  /(^|\.)brevo\.com$/, /(^|\.)sendinblue\.com$/, /(^|\.)mailjet\.com$/, /(^|\.)mandrillapp\.com$/,
  /(^|\.)sparkpost\.com$/, /(^|\.)mailersend\.com$/, /^email(-smtp)?\.[a-z0-9-]+\.amazonaws\.com$/,
  /^gmail\.googleapis\.com$/, /^smtp[.-]/,
];
/** Hosts shared with other services: only their mail paths are refused. */
const MAIL_PATHS: [RegExp, RegExp][] = [
  [/^connector-gateway\.lovable\.dev$/, /gmail|google_mail|outlook|microsoft|resend|mailgun|sendgrid|mail/i],
  [/^api\.lovable\.dev$/, /messaging|email/i],
  [/(^|\.)googleapis\.com$/, /\/gmail\//i],
  [/^graph\.microsoft\.com$/, /sendmail|\/messages/i],
];

export class RealEmailBlockedError extends Error {
  constructor(target: string) {
    super(`Trimitere reală de email blocată în teste: ${target}. Simulează trimiterea (vi.mock / vi.stubGlobal).`);
    this.name = "RealEmailBlockedError";
  }
}

/** Returns the mail service a URL belongs to, or null when the URL is not a mail channel. */
export function realEmailTarget(url: string): string | null {
  let parsed: URL;
  try { parsed = new URL(url); } catch { return null; }
  const host = parsed.hostname.toLowerCase();
  if (SMTP_PORTS.has(Number(parsed.port))) return `${host}:${parsed.port}`;
  if (MAIL_HOSTS.some(pattern => pattern.test(host))) return host;
  if (MAIL_PATHS.some(([h, p]) => h.test(host) && p.test(parsed.pathname))) return `${host}${parsed.pathname}`;
  return null;
}

/** Reads and clears the refused attempts; used by the hooks below and by the guard's own test. */
export function takeBlockedEmailAttempts(): string[] {
  return state.attempts.splice(0);
}

/** Fails when anything tried to send a real email, even if the caller swallowed the refusal. */
export function assertNoRealEmailAttempts(): void {
  const attempts = takeBlockedEmailAttempts();
  if (attempts.length) throw new RealEmailBlockedError(attempts.join(", "));
}

function refuse(target: string): RealEmailBlockedError {
  state.attempts.push(target);
  return new RealEmailBlockedError(target);
}

if (!state.installed) {
  state.installed = true;

  const realFetch = globalThis.fetch;
  globalThis.fetch = ((input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const target = realEmailTarget(url);
    if (target) return Promise.reject(refuse(target));
    return realFetch(input, init);
  }) as typeof fetch;

  // SMTP and SMTPS (tls.connect ends here too) never open a socket from a test.
  const realConnect = net.Socket.prototype.connect;
  net.Socket.prototype.connect = function guardedConnect(this: net.Socket, ...args: unknown[]) {
    const first: unknown = Array.isArray(args[0]) ? args[0][0] : args[0];
    const options = typeof first === "object" && first !== null ? (first as { port?: unknown; host?: unknown }) : { port: first, host: args[1] };
    const port = Number(options.port);
    if (SMTP_PORTS.has(port)) throw refuse(`smtp ${typeof options.host === "string" ? options.host : "localhost"}:${port}`);
    return (realConnect as (...a: unknown[]) => net.Socket).apply(this, args);
  } as typeof net.Socket.prototype.connect;
}

afterEach(assertNoRealEmailAttempts);
afterAll(assertNoRealEmailAttempts);
