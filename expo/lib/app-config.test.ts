import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const config = JSON.parse(readFileSync(join(import.meta.dir, "..", "app.json"), "utf8")).expo;

test("Android build updates the existing Google Play app", () => {
  expect(config.android.package).toBe("com.rork.habitoocrm");
  // 1789277724 is the highest code already uploaded to Google Play.
  expect(config.android.versionCode).toBeGreaterThan(1789277724);
  // Google Play refuses codes above 2100000000.
  expect(config.android.versionCode).toBeLessThanOrEqual(2100000000);
});

test("the iOS bundle identifier is unchanged", () => {
  expect(config.ios.bundleIdentifier).toBe("app.habitoocrm.wjwzm5");
});
