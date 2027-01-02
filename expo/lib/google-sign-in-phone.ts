// Legăturile telefonului pentru intrarea cu Google: fereastra browserului, secretul păstrat pe telefon și
// operațiile CRM-ului. Regulile sunt în `google-sign-in.ts` și `google-handoff.ts`; aici nu se scrie nimic
// în jurnal și nimic din sesiune nu ajunge într-o adresă.
import Constants from "expo-constants";
import * as Crypto from "expo-crypto";
import * as SecureStore from "expo-secure-store";
import * as WebBrowser from "expo-web-browser";
import { useSyncExternalStore } from "react";
import { Platform } from "react-native";

import { lovable } from "@/integrations/lovable";
import { supabase } from "@/integrations/supabase/client";
import { checkMobileSignIn, getMobileLinks, redeemMobileGoogleSignIn } from "@/lib/api.gen";
import { createGoogleHandoff, type Pending } from "@/lib/google-handoff";
import { createGoogleReauth } from "@/lib/google-reauth";
import { createGoogleSignIn, type GoogleOutcome, type GoogleReturn } from "@/lib/google-sign-in";
import { holdSignIn, leaveThisPhone } from "@/lib/sign-in-gate";

const PENDING_KEY = "habitoo.google.pending";
/** Ruta aplicației care primește linkul „Înapoi în aplicație” (app/google-return.tsx). */
export const GOOGLE_RETURN_ROUTE = "google-return";
const onPhone = Platform.OS !== "web";

function returnPrefix(): string {
  const scheme = Constants.expoConfig?.scheme;
  const first = Array.isArray(scheme) ? scheme[0] : scheme;
  return `${first ?? ""}://${GOOGLE_RETURN_ROUTE}`;
}

const handoff = createGoogleHandoff({
  now: () => Date.now(),
  newSecret: () => Array.from(Crypto.getRandomBytes(32), (byte) => byte.toString(16).padStart(2, "0")).join(""),
  digest: (secret) => Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, secret),
  load: async () => {
    if (!onPhone) return null;
    const stored = await SecureStore.getItemAsync(PENDING_KEY);
    if (!stored) return null;
    const parsed = JSON.parse(stored) as Partial<Pending>;
    return typeof parsed.secret === "string" && typeof parsed.startedAt === "number" ? { secret: parsed.secret, startedAt: parsed.startedAt } : null;
  },
  save: (pending) => SecureStore.setItemAsync(PENDING_KEY, JSON.stringify(pending)),
  clear: () => (onPhone ? SecureStore.deleteItemAsync(PENDING_KEY) : Promise.resolve()),
  pageUrl: async () => (await getMobileLinks()).googleSignInUrl,
  browse: async (url) => {
    const result = await WebBrowser.openAuthSessionAsync(url, returnPrefix());
    return result.type === "success" ? { type: "link", url: result.url } : { type: "closed" };
  },
  redeem: redeemMobileGoogleSignIn,
  enter: async (session) => {
    const { error } = await supabase.auth.setSession({ access_token: session.accessToken, refresh_token: session.refreshToken });
    if (error) throw error;
  },
  wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
});

// O singură încercare pentru toată aplicația: a doua apăsare, linkul și codul scris se alătură celei în curs.
const google = createGoogleSignIn({
  reach: getMobileLinks,
  // Quick view rulează în browser, unde merge intrarea site-ului; pe telefon, pagina Habitoo cu „Înapoi în aplicație”.
  open: () => (onPhone ? handoff.open() : lovable.auth.signInWithOAuth("google")),
  check: checkMobileSignIn,
  leave: leaveThisPhone,
  hold: holdSignIn,
  finish: handoff.finish,
  deliver: handoff.deliver,
  reclaim: handoff.reclaim,
});

export type GoogleNote = { text: string; otherAccount: boolean };
let note: GoogleNote | null = null;
const noteListeners = new Set<() => void>();
function setNote(next: GoogleNote | null): void {
  note = next;
  noteListeners.forEach((listener) => listener());
}
const subscribeNote = (listener: () => void) => {
  noteListeners.add(listener);
  return () => {
    noteListeners.delete(listener);
  };
};
const readNote = () => note;

/** Ce spune ecranul de intrare după ultima încercare, oricare a fost calea ei. */
export function useGoogleNote(): GoogleNote | null {
  return useSyncExternalStore(subscribeNote, readNote, readNote);
}

/** O cerere pornită de pe acest telefon mai așteaptă codul? Atunci ecranul de intrare arată câmpul pentru cod. */
export function useGooglePending(): boolean {
  return useSyncExternalStore(handoff.subscribe, handoff.hasPending, handoff.hasPending);
}

if (onPhone) void handoff.restore();

async function settle(attempt: Promise<GoogleOutcome>): Promise<GoogleOutcome> {
  setNote(null);
  const outcome = await attempt;
  if (!outcome.entered && outcome.message) setNote({ text: outcome.message, otherAccount: outcome.otherAccount === true });
  return outcome;
}

export const continueWithGoogle = () => settle(google.run());
export const enterGoogleCode = (code: string) => settle(google.typed(code));
export const arriveFromGoogle = (link: GoogleReturn) => settle(handoff.restore().then(() => google.arrive(link)));

// DA6 — confirmarea identității cu Google la „Șterge contul”: aceeași pagină și același cod, dar sesiunea ridicată
// nu se pune pe telefon și secretul nu se păstrează. Regulile: lib/google-reauth.ts.
const reauth = createGoogleReauth({
  now: () => Date.now(),
  newSecret: () => Array.from(Crypto.getRandomBytes(32), (byte) => byte.toString(16).padStart(2, "0")).join(""),
  digest: (secret) => Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, secret),
  pageUrl: async () => (await getMobileLinks()).googleSignInUrl,
  browse: async (url) => {
    const result = await WebBrowser.openAuthSessionAsync(url, returnPrefix());
    return result.type === "success" ? { type: "link", url: result.url } : { type: "closed" };
  },
  redeem: redeemMobileGoogleSignIn,
  wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
});

export const confirmWithGoogle = () => reauth.confirm();
export const confirmWithGoogleCode = (code: string) => reauth.typed(code);
/** Linkul „Înapoi în aplicație” sosit cât o confirmare era în curs: îl primește ea, nu intrarea în cont. */
export const arriveForGoogleConfirm = (link: GoogleReturn) => reauth.arrive(link);
/** O confirmare pornită mai așteaptă codul? Atunci ecranul arată câmpul pentru cod. */
export function useGoogleConfirmPending(): boolean {
  return useSyncExternalStore(reauth.subscribe, reauth.hasPending, reauth.hasPending);
}
