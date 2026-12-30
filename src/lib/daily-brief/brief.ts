/** Bucharest calendar date shared by the daily cache and activities. */
export function briefDate(now: Date): string {
 return new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Bucharest',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
}
export type SentenceDeps={featureEnabled:()=>Promise<boolean>;creditsBlocked:()=>Promise<string|null>;generate:()=>Promise<string>};
export async function maybeAiSentence(deps:SentenceDeps):Promise<string|null>{try{if(!await deps.featureEnabled() || await deps.creditsBlocked())return null;const text=(await deps.generate()).trim().replace(/\s+/g,' ');return text?text.slice(0,300):null;}catch{return null;}}

/** Un semnal care se oprește când se oprește `signal` sau după `ms`; `done()` eliberează cronometrul. */
export function stopAfter(signal: AbortSignal | undefined | null, ms: number): { signal: AbortSignal; done: () => void } {
 const controller = new AbortController();
 const stop = () => controller.abort();
 const timer = setTimeout(stop, ms);
 if (signal?.aborted) stop(); else signal?.addEventListener('abort', stop, { once: true });
 return { signal: controller.signal, done: () => { clearTimeout(timer); signal?.removeEventListener('abort', stop); } };
}
/** Cât așteaptă pagina lista, respectiv prețurile; serverul se oprește singur mai devreme. */
export const LIST_WAIT_MS = 15000;
export const PRICE_WAIT_MS = 12000;
export const SERVER_LIST_MS = 12000;
export const SERVER_PRICE_MS = 9000;
