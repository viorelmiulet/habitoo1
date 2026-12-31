// Habi's answer as it is written, on the phone: opens the stream with the signed-in agent's session and asks for a stop.
// The stream is not one of the generated operations (it is not one JSON answer), so this is the one place that calls
// the backend directly; when it cannot, the screen uses the `sendMobileHabiMessage` operation as before.
import { fetch as streamFetch } from "expo/fetch";
import { Platform } from "react-native";

import { getAccessToken } from "./api-auth";
import { HABI_STOP_PATH, HABI_STREAM_PATH, type HabiStreamOpen } from "./habi-stream";
import { apiBaseUrl, appVersion, isBackendAvailable } from "./lovable-api";

async function headers(): Promise<Record<string, string> | null> {
  const token = await getAccessToken();
  // The version and platform travel as on every generated operation, so the CRM applies the same rules to the stream.
  return token ? { "Content-Type": "application/json", Authorization: `Bearer ${token}`, "App-Version": appVersion(), "App-Platform": Platform.OS } : null;
}

type ByteStream = {
  getReader(): { read(): Promise<{ done: boolean; value?: Uint8Array }>; releaseLock(): void };
};

async function* chunksOf(body: ByteStream): AsyncGenerator<Uint8Array> {
  const reader = body.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      if (value) yield value;
    }
  } finally {
    reader.releaseLock();
  }
}

/** `status` other than 200 means "no stream here": the caller falls back to the ordinary operation. */
export async function openHabiStream(
  body: Record<string, unknown>,
  signal: AbortSignal,
): Promise<HabiStreamOpen> {
  // Without a text decoder the pieces cannot be read: use the ordinary path.
  if (
    !isBackendAvailable() ||
    typeof (globalThis as { TextDecoder?: unknown }).TextDecoder === "undefined"
  )
    return { status: 501, chunks: null };
  const auth = await headers();
  if (!auth) return { status: 401, chunks: null };
  const response = await streamFetch(apiBaseUrl() + HABI_STREAM_PATH, {
    method: "POST",
    headers: auth,
    body: JSON.stringify(body),
    signal,
  });
  const stream = response.body as unknown as ByteStream | null;
  return { status: response.status, chunks: response.ok && stream ? chunksOf(stream) : null };
}

/** Tells the server the agent pressed „Oprește”. A failure does not hold the screen: the stream closes anyway. */
export async function stopHabiStream(turnId: string): Promise<void> {
  try {
    const auth = await headers();
    if (!auth || !isBackendAvailable()) return;
    await streamFetch(apiBaseUrl() + HABI_STOP_PATH, {
      method: "POST",
      headers: auth,
      body: JSON.stringify({ turnId }),
    });
  } catch {
    /* Offline: the server learns of the stop only if the request reaches it. */
  }
}
