import { describe, expect, test } from "bun:test";

import * as web from "../../src/components/marketing/public-identity";
import { SOCIAL_CHANNELS, SOCIAL_FOLLOW_LABEL, socialChannelLabel } from "./social-channels";

describe("SOC1 — canalele Habitoo pe telefon", () => {
  test("aceeași listă, în aceeași ordine, ca pe site", () => {
    expect(SOCIAL_CHANNELS).toEqual(web.SOCIAL_CHANNELS);
    expect(SOCIAL_FOLLOW_LABEL).toBe(web.SOCIAL_FOLLOW_LABEL);
    expect(SOCIAL_CHANNELS.map(socialChannelLabel)).toEqual(web.SOCIAL_CHANNELS.map(web.socialChannelLabel));
  });

  test("adresele exacte, fără parametri adăugați", () => {
    expect(SOCIAL_CHANNELS.map((c) => c.url)).toEqual([
      "https://www.facebook.com/profile.php?id=61594347749722",
      "https://www.instagram.com/habitoo.crm.ai/",
      "https://www.tiktok.com/@habitoo.crm.imobil",
      "https://maps.app.goo.gl/jHxfZnVFjqM9ca5r8",
    ]);
  });
});
