import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { APP_VERSION_LABEL, APP_VERSION_SPOKEN } from "./release";

const config = JSON.parse(readFileSync(join(import.meta.dir, "..", "app.json"), "utf8")).expo;

test("Android build updates the existing Google Play app", () => {
  expect(config.android.package).toBe("com.rork.habitoocrm");
  // 1789277724 is the highest code already uploaded to Google Play.
  expect(config.android.versionCode).toBeGreaterThan(1789277724);
  // Google Play refuses codes above 2100000000.
  expect(config.android.versionCode).toBeLessThanOrEqual(2100000000);
  // GL4: versiunea 2.0.1, peste codul versiunii 2.0 din Google Play (1789278001).
  expect(config.android.versionCode).toBeGreaterThan(1789278001);
  // GP4: versiunea 2.0.4 pleacă în Google Play cu codul 1789278004, peste 1789278003 (2.0.2, trimisă deja).
  expect(config.android.versionCode).toBe(1789278004);
});

// IP2: 2.0.2 is the first version that asks for the agreement for AI; the CRM tells it apart from 2.0.1 by this number.
// GP4: 2.0.3 is the name of the version under review in App Store Connect, so the next one on both stores is 2.0.4.
test("the app version is 2.0.4 and the sign-in screen keeps the 2.0 tag", () => {
  expect(config.version).toBe("2.0.4");
  // One to three whole numbers: what the server's version check and both stores read.
  expect(config.version).toMatch(/^\d+(\.\d+){0,2}$/);
  expect(APP_VERSION_LABEL).toBe(config.version.split(".").slice(0, 2).join("."));
  expect(APP_VERSION_SPOKEN).toBe("Habitoo CRM, versiunea 2.0");
  expect(config.name).toBe("Habitoo");
});

test("the sign-in screen shows the tag beside the name, with brass ground and navy lettering", () => {
  const screen = readFileSync(join(import.meta.dir, "..", "app", "sign-in.tsx"), "utf8");
  const tag = readFileSync(join(import.meta.dir, "..", "components", "app", "VersionTag.tsx"), "utf8");
  expect(screen).toContain("<VersionTag />");
  expect(screen).toContain("accessibilityLabel={APP_VERSION_SPOKEN}");
  expect(screen).toContain("style={{ gap: 11 }}");
  expect(screen).not.toContain("2.0");
  expect(tag).not.toContain("2.0");
  expect(tag).toContain("backgroundColor: brand.brass, borderRadius: 9, paddingVertical: 2, paddingHorizontal: 8");
  expect(tag).toContain("color: brand.navy");
  expect(tag).toContain("font-mx text-[14px]");
});

// IP1: aplicația nu există încă în App Store Connect; după creare identificatorul rămâne definitiv.
test("the iOS bundle identifier is the one approved for App Store Connect", () => {
  expect(config.ios.bundleIdentifier).toBe("ro.habitoo.crm");
  expect(config.slug).toBe("p0ed0592c57ac4230b7c4f4a2bb5746c5");
  expect(config.scheme).toBe("p0ed0592c57ac4230b7c4f4a2bb5746c5");
});

test("the iOS build declares that it uses only exempt encryption", () => {
  expect(config.ios.infoPlist.ITSAppUsesNonExemptEncryption).toBe(false);
  // Only the system's own encryption is in the app: no encryption library in its packages.
  const packages = Object.keys(JSON.parse(readFileSync(join(import.meta.dir, "..", "package.json"), "utf8")).dependencies);
  expect(packages.filter((name) => /crypto-js|aes-js|tweetnacl|libsodium|node-forge|openpgp|jsencrypt|react-native-rsa|quick-crypto/.test(name))).toEqual([]);
});

test("camera and photos say what they are for, and nothing else is asked for", () => {
  const picker = config.plugins.find((plugin: unknown) => Array.isArray(plugin) && plugin[0] === "expo-image-picker")[1];
  expect(picker.photosPermission.length).toBeGreaterThan(40);
  expect(picker.cameraPermission.length).toBeGreaterThan(40);
  expect(picker.microphonePermission).toBe(false);
  const asked = Object.keys(config.ios.infoPlist).filter((key) => key.endsWith("UsageDescription"));
  // MB2: only adding to the photo library (never reading it), for „Salvează imaginea” in the phone's share sheet.
  expect(asked).toEqual(["NSPhotoLibraryAddUsageDescription"]);
  expect(config.ios.infoPlist.NSPhotoLibraryAddUsageDescription).toContain("doar imaginile pe care alegi să le salvezi");
  expect(config.android.permissions ?? []).toEqual([]);
});

// GP3, GP4: textul „Noutăți” pentru Google Play — cel mult 500 de caractere, fără prețuri, cifre sau nume de portaluri.
test("the release notes for 2.0.4 fit Google Play and name no price, figure or portal", () => {
  const file = readFileSync(join(import.meta.dir, "..", "..", "docs", "google-play-noutati-2.0.4.md"), "utf8");
  const notes = /```text\n([\s\S]*?)\n```/.exec(file)?.[1] ?? "";
  expect(notes.length).toBeGreaterThan(60);
  expect([...notes].length).toBeLessThan(500);
  expect(notes).not.toMatch(/\d/);
  expect(notes).not.toMatch(/€|\blei\b|\bEUR\b|gratuit|reducere/i);
  expect(notes).not.toMatch(/storia|olx|imobiliare\.ro|publi24|romimo|homezz|imoradar|dealalert|housera|zonata|imox/i);
  expect(file).toContain("`2.0.4`");
  // Diferența este față de 2.0.2, versiunea trimisă în Google Play.
  expect(file).toContain("față de 2.0.2");
  expect(file).toContain("`1789278004`");
});
