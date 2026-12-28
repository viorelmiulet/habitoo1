// Choosing photographs for a property and sending them to the CRM's storage.
// The picker and the resizer are native parts of the app: a copy of the app installed before they were
// added does not have them, so both load only when they are there.
import { requireOptionalNativeModule } from "expo";
import { Platform } from "react-native";

import { sendSize } from "./listing";

export type PickedPhoto = { uri: string; width: number; height: number };
export type PhotoSource = "library" | "camera";

/** The quality the site uses for uploaded photographs. */
const QUALITY = 0.82;
export const MAX_PHOTOS_AT_ONCE = 20;

const web = Platform.OS === "web";
const picker = web || requireOptionalNativeModule("ExponentImagePicker") ? (require("expo-image-picker") as typeof import("expo-image-picker")) : null;
const resizer = web || requireOptionalNativeModule("ExpoImageManipulator") ? (require("expo-image-manipulator") as typeof import("expo-image-manipulator")) : null;

/** False in a copy of the app installed before photographs could be added: it needs the newer version. */
export const canPickPhotos = picker !== null;
/** A browser has no camera screen of its own here. */
export const canUseCamera = picker !== null && !web;

export type CameraAccess = "granted" | "ask" | "denied";

export async function cameraAccess(): Promise<CameraAccess> {
  if (!picker) return "denied";
  const { granted, canAskAgain } = await picker.getCameraPermissionsAsync();
  return granted ? "granted" : canAskAgain ? "ask" : "denied";
}

export async function askForCamera(): Promise<boolean> {
  if (!picker) return false;
  return (await picker.requestCameraPermissionsAsync()).granted;
}

async function prepare(uri: string, width: number, height: number): Promise<PickedPhoto> {
  if (!resizer) return { uri, width, height };
  const size = sendSize(width, height);
  const context = resizer.ImageManipulator.manipulate(uri);
  if (size.width !== width) context.resize(size);
  const image = await context.renderAsync();
  const saved = await image.saveAsync({ compress: QUALITY, format: resizer.SaveFormat.JPEG });
  return { uri: saved.uri, width: saved.width, height: saved.height };
}

/** Opens the photo library or the camera; the answer is the chosen photographs as JPEG, ready to send. Empty when the agent backs out. */
export async function pickPhotos(source: PhotoSource): Promise<PickedPhoto[]> {
  if (!picker) return [];
  const result =
    source === "camera"
      ? await picker.launchCameraAsync({ mediaTypes: ["images"], quality: QUALITY })
      : await picker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsMultipleSelection: true, selectionLimit: MAX_PHOTOS_AT_ONCE, orderedSelection: true, quality: QUALITY });
  if (result.canceled) return [];
  const photos: PickedPhoto[] = [];
  for (const asset of result.assets) photos.push(await prepare(asset.uri, asset.width, asset.height));
  return photos;
}

/** One photograph, from the library or the camera, as JPEG ready to send; null when the agent backs out. */
export async function pickOnePhoto(source: PhotoSource): Promise<PickedPhoto | null> {
  if (!picker) return null;
  const result = source === "camera" ? await picker.launchCameraAsync({ mediaTypes: ["images"], quality: QUALITY }) : await picker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsMultipleSelection: false, quality: QUALITY });
  const asset = result.canceled ? null : result.assets[0];
  return asset ? prepare(asset.uri, asset.width, asset.height) : null;
}

/** Sends the file to the address the CRM prepared for it. */
export async function sendPhoto(uploadUrl: string, photo: PickedPhoto): Promise<void> {
  const file = await (await fetch(photo.uri)).blob();
  const answer = await fetch(uploadUrl, { method: "PUT", headers: { "content-type": "image/jpeg", "cache-control": "max-age=3600" }, body: file });
  if (!answer.ok) throw new Error("The photograph did not reach storage");
}
