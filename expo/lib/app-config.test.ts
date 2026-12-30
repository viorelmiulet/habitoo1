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
});

test("Google Play shows version 2.0.1 and the sign-in screen keeps the 2.0 tag", () => {
  expect(config.version).toBe("2.0.1");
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

test("the iOS bundle identifier is unchanged", () => {
  expect(config.ios.bundleIdentifier).toBe("app.habitoocrm.wjwzm5");
});
