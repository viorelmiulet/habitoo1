// Intrarea cu Google prin pagina Habitoo, fără React Native, ca să ruleze sub `bun test`.
// Telefonul ține un secret numai al lui, deschide pagina cu amprenta secretului și ridică sesiunea de la CRM
// cu secretul și cu un cod: cel din linkul „Înapoi în aplicație” sau cel scurt, scris de agent.
// Nimic de aici nu ajunge în adrese sau în jurnal.

/** Cât rămâne valabilă o cerere pornită (și câmpul pentru cod de pe ecranul de intrare). */
export const PENDING_MAX_MS = 10 * 60_000;
/** Cât se așteaptă linkul după ce aplicația a revenit în față. */
export const LINK_WAIT_MS = 700;

export type Pending = { secret: string; startedAt: number };
export type ReturnLink = { code: string; ref: string | null };
export type RedeemAnswer = { accessToken: string | null; refreshToken: string | null; message: string | null; canRetry: boolean };

export type HandoffErrorCode = "cancelled" | "refused";

/** `sentence` este propoziția CRM-ului, în română, când există. */
export class GoogleHandoffError extends Error {
  readonly code: HandoffErrorCode;
  readonly sentence: string | null;

  constructor(code: HandoffErrorCode, sentence: string | null = null) {
    super(code);
    this.name = "GoogleHandoffError";
    this.code = code;
    this.sentence = sentence;
  }
}

export const HANDOFF_NO_REQUEST = "Cererea a expirat. Apasă din nou „Continuă cu Google”.";
export const HANDOFF_OTHER_REQUEST = "Linkul nu aparține intrării pornite de pe acest telefon. Apasă din nou „Continuă cu Google”.";

/** Codul și amprenta scurtă a cererii din linkul primit de aplicație; null când linkul nu poartă un cod. */
export function readReturnLink(url: string): ReturnLink | null {
  const query = url.split("#")[0]?.split("?")[1] ?? "";
  let code: string | null = null;
  let ref: string | null = null;
  for (const pair of query.split("&")) {
    const [key, value = ""] = pair.split("=");
    let text: string;
    try {
      text = decodeURIComponent(value);
    } catch {
      continue;
    }
    if (key === "code") code = text;
    if (key === "r") ref = text;
  }
  return code ? { code, ref } : null;
}

export type HandoffDeps = {
  now(): number;
  /** 64 de caractere hexazecimale, aleatoare. */
  newSecret(): string;
  /** SHA-256 al secretului, hexazecimal. */
  digest(secret: string): Promise<string>;
  load(): Promise<Pending | null>;
  save(pending: Pending): Promise<void>;
  clear(): Promise<void>;
  /** Adresa paginii Habitoo, dată de CRM. */
  pageUrl(): Promise<string>;
  /** Deschide pagina; se încheie când vine linkul sau când aplicația revine în față. */
  browse(url: string): Promise<{ type: "link"; url: string } | { type: "closed" }>;
  redeem(input: { secret: string; code: string }): Promise<RedeemAnswer>;
  /** Pune sesiunea ridicată pe telefon. */
  enter(session: { accessToken: string; refreshToken: string }): Promise<void>;
  wait(ms: number): Promise<void>;
};

export function createGoogleHandoff(deps: HandoffDeps) {
  let pending: Pending | null = null;
  let loaded = false;
  let delivered: ReturnLink | null = null;
  const listeners = new Set<() => void>();
  const finishing = new Map<string, Promise<{ error: unknown }>>();
  const emit = () => listeners.forEach((listener) => listener());

  const alive = (value: Pending | null): value is Pending => value !== null && deps.now() - value.startedAt < PENDING_MAX_MS;

  async function current(): Promise<Pending | null> {
    if (!loaded) {
      const stored = await deps.load().catch(() => null);
      // O cerere pornită între timp are întâietate față de ce era păstrat.
      if (!loaded) {
        pending = stored;
        loaded = true;
        emit();
      }
    }
    if (pending && !alive(pending)) await forget();
    return pending;
  }

  async function forget(): Promise<void> {
    pending = null;
    emit();
    await deps.clear().catch(() => undefined);
  }

  async function redeem(link: ReturnLink): Promise<{ error: unknown }> {
    const request = await current();
    if (!request) return { error: new GoogleHandoffError("refused", HANDOFF_NO_REQUEST) };
    // Un link al altei cereri nu ajunge la CRM și nu consumă încercări.
    if (link.ref !== null && link.ref !== (await deps.digest(request.secret)).slice(0, link.ref.length || 1)) {
      return { error: new GoogleHandoffError("refused", HANDOFF_OTHER_REQUEST) };
    }
    let answer: RedeemAnswer;
    try {
      answer = await deps.redeem({ secret: request.secret, code: link.code });
    } catch (error) {
      return { error };
    }
    if (!answer.accessToken || !answer.refreshToken) {
      if (!answer.canRetry) await forget();
      return { error: new GoogleHandoffError("refused", answer.message) };
    }
    // Secretul și-a făcut treaba: nu mai rămâne pe telefon.
    await forget();
    try {
      await deps.enter({ accessToken: answer.accessToken, refreshToken: answer.refreshToken });
    } catch (error) {
      return { error };
    }
    return { error: null };
  }

  /** Același cod sosit pe două căi (fereastra și ruta aplicației) se ridică o singură dată. */
  function finish(link: ReturnLink): Promise<{ error: unknown }> {
    const running = finishing.get(link.code);
    if (running) return running;
    const attempt = redeem(link).finally(() => finishing.delete(link.code));
    finishing.set(link.code, attempt);
    return attempt;
  }

  return {
    /** Pornește o cerere nouă și deschide pagina Habitoo. */
    async open(): Promise<{ error: unknown }> {
      try {
        const secret = deps.newSecret();
        pending = { secret, startedAt: deps.now() };
        loaded = true;
        delivered = null;
        emit();
        await deps.save(pending);
        let challenge: string;
        let page: string;
        try {
          [challenge, page] = await Promise.all([deps.digest(secret), deps.pageUrl()]);
          if (!page) throw new GoogleHandoffError("refused");
        } catch (error) {
          // Pagina nu s-a deschis: nu există ce cod să fie scris, deci nici cerere în așteptare.
          await forget();
          return { error };
        }
        const result = await deps.browse(`${page}${page.includes("?") ? "&" : "?"}c=${challenge}`);
        let link = result.type === "link" ? readReturnLink(result.url) : null;
        if (!link) {
          // Android anunță întâi revenirea aplicației și abia apoi linkul: îl mai așteptăm o clipă.
          if (!delivered) await deps.wait(LINK_WAIT_MS);
          link = delivered;
        }
        delivered = null;
        if (!link) return { error: new GoogleHandoffError("cancelled") };
        return await finish(link);
      } catch (error) {
        return { error };
      }
    },
    finish,
    /** Linkul primit de ruta aplicației cât fereastra era încă a acestei încercări. */
    deliver(link: ReturnLink): void {
      delivered = link;
    },
    reclaim(link: ReturnLink): boolean {
      if (delivered !== link) return false;
      delivered = null;
      return true;
    },
    /** Încarcă cererea păstrată (aplicația a fost închisă între timp). */
    restore: () => current().then(() => undefined),
    hasPending: () => alive(pending),
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
