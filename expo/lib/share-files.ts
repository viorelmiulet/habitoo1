// MB2 — handing text and images to the phone: the share sheet, the clipboard and temporary files.
// The share sheet (`react-native-share`) and the clipboard (`expo-clipboard`) are native parts added with „Promovare”:
// a copy of the app installed before them does not have them, so both load only when they are there. No permission
// is asked: images go through the phone's own share sheet, where the phone offers „Salvează imaginea”.
import { requireOptionalNativeModule } from "expo";
import { TurboModuleRegistry } from "react-native";

const sharing = TurboModuleRegistry?.get("RNShare") ? (require("react-native-share") as typeof import("react-native-share")) : null;
const clipboard = requireOptionalNativeModule("ExpoClipboard") ? (require("expo-clipboard") as typeof import("expo-clipboard")) : null;
const files = requireOptionalNativeModule("FileSystem") ? (require("expo-file-system") as typeof import("expo-file-system")) : null;

/** False in a copy of the app installed before sharing images was added: it needs the newer version. */
export const canShareFiles = sharing !== null && files !== null;
export const canCopy = clipboard !== null;
/** What the screens say where an image cannot be shared: on the phone, the copy of the app is older than this function. */
export const SHARE_MISSING = { photos: "Pentru a distribui și fotografiile, actualizează aplicația.", poster: "Pentru a distribui posterul, actualizează aplicația." } as const;
export type ShareOutcome = "shared" | "dismissed" | "unavailable";

export async function copyText(text: string): Promise<boolean> {
  if (!clipboard) return false;
  return clipboard.setStringAsync(text).catch(() => false);
}

const EXT: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg" };

/** Writes an image the drawing page returned into the app's temporary folder; the answer is its address on the phone. */
export async function keepFile(base64: string, mime: string, name: string): Promise<string> {
  if (!files) throw new Error("no file system");
  const file = new files.File(files.Paths.cache, `${name}.${EXT[mime] ?? "jpg"}`);
  file.create({ overwrite: true });
  file.write(base64, { encoding: "base64" });
  return file.uri;
}

/** Brings a photograph of the listing into the temporary folder, so the share sheet can hand it over as a file. */
export async function fetchPhoto(url: string, name: string): Promise<string> {
  if (!files) throw new Error("no file system");
  const target = new files.File(files.Paths.cache, `${name}.jpg`);
  if (target.exists) target.delete();
  return (await files.File.downloadFileAsync(url, target)).uri;
}

/** Opens the phone's share sheet with the files and the text. Closing the sheet without sharing is not an error. */
export async function shareFiles(uris: string[], text: string): Promise<ShareOutcome> {
  if (!sharing || uris.length === 0) return "unavailable";
  try {
    const result = await sharing.default.open({ urls: uris, ...(text.trim() ? { message: text.trim() } : {}), type: "image/*", failOnCancel: false });
    return result.dismissedAction ? "dismissed" : "shared";
  } catch {
    return "dismissed";
  }
}

/** Sends the file to the address the CRM prepared for it. */
export async function sendFile(uploadUrl: string, uri: string, mime: string): Promise<void> {
  const body = await (await fetch(uri)).blob();
  const answer = await fetch(uploadUrl, { method: "PUT", headers: { "content-type": mime, "cache-control": "max-age=3600" }, body });
  if (!answer.ok) throw new Error("The file did not reach storage");
}
