// Photographing an ID so the CRM can read it. The photograph is never kept: the file the camera or the library
// leaves, and every smaller copy made for sending, is removed as soon as the picture is text in memory — also when
// preparing it fails or the agent backs out. The text itself lives only in the screen that asked, until it is read.
import { requireOptionalNativeModule } from "expo";
import { Platform } from "react-native";

import { ID_PHOTO_FAILED, ID_PHOTO_TOO_BIG, shrinkIdPhoto } from "./contract-new";

export type { IdPhoto } from "./id-photo-types";
import type { IdPhoto } from "./id-photo-types";
export type IdPhotoSource = "camera" | "library";

const web = Platform.OS === "web";
const picker = web || requireOptionalNativeModule("ExponentImagePicker") ? (require("expo-image-picker") as typeof import("expo-image-picker")) : null;
const resizer = web || requireOptionalNativeModule("ExpoImageManipulator") ? (require("expo-image-manipulator") as typeof import("expo-image-manipulator")) : null;
const files = !web && requireOptionalNativeModule("FileSystem") ? (require("expo-file-system") as typeof import("expo-file-system")) : null;

/** False in a copy of the app that cannot prepare photographs: the ID is typed in by hand there. */
export const canReadIdPhotos = picker !== null && resizer !== null && (web || files !== null);

/** Removes a temporary file. A browser has no files here, only an address in memory to let go of. */
async function remove(uri: string): Promise<void> {
  if (web) {
    if (uri.startsWith("blob:")) URL.revokeObjectURL(uri);
    return;
  }
  if (!files || !uri.startsWith("file:")) return;
  const file = new files.File(uri);
  if (file.exists) file.delete();
}

/**
 * Opens the camera or the library for one photograph of the ID and answers with it as text, small enough to send.
 * `null` when the agent backs out. Throws a sentence for the agent when the picture cannot be prepared.
 */
export async function takeIdPhoto(source: IdPhotoSource): Promise<IdPhoto | null> {
  if (!picker || !resizer) return null;
  const tools = resizer;
  const result = source === "camera" ? await picker.launchCameraAsync({ mediaTypes: ["images"], quality: 0.8 }) : await picker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.8 });
  // Whatever the picker left behind goes, also when several files came back or the agent cancelled.
  const assets = result.canceled ? [] : result.assets;
  const [asset, ...extra] = assets;
  for (const other of extra) await remove(other.uri).catch(() => undefined);
  if (!asset) return null;
  let base64: string | null;
  try {
    base64 = await shrinkIdPhoto(
      asset.uri,
      async ({ edge, quality }) => {
        const context = tools.ImageManipulator.manipulate(asset.uri);
        const longest = Math.max(asset.width, asset.height);
        if (longest > edge) context.resize(asset.width >= asset.height ? { width: edge } : { height: edge });
        const image = await context.renderAsync();
        const saved = await image.saveAsync({ compress: quality, format: tools.SaveFormat.JPEG, base64: true });
        return { uri: saved.uri, base64: saved.base64 ?? "" };
      },
      remove,
    );
  } catch {
    throw new Error(ID_PHOTO_FAILED);
  }
  if (!base64) throw new Error(ID_PHOTO_TOO_BIG);
  return { contentType: "image/jpeg", base64 };
}
