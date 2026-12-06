// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { initializeWhatsappSdk, loadWhatsappSdk, loginWhatsapp, type FbSdk } from "./signup";

afterEach(() => {
  Reflect.deleteProperty(window, "FB");
  Reflect.deleteProperty(window, "fbAsyncInit");
  document.head.querySelectorAll("script").forEach((s) => s.remove());
});

describe("WhatsApp Embedded Signup", () => {
  it("initializes the fixed app before login with the exact coexistence parameters", () => {
    const order: string[] = [];
    const fb: FbSdk = { init: vi.fn(() => order.push("init")), login: vi.fn(() => order.push("login")) };
    const callback = vi.fn();
    loginWhatsapp(fb, "v26.0", "1630245145029589", callback);
    expect(order).toEqual(["init", "login"]);
    expect(fb.init).toHaveBeenCalledWith({ appId: "1074962072209272", autoLogAppEvents: true, xfbml: false, version: "v26.0" });
    expect(fb.login).toHaveBeenCalledWith(callback, {
      config_id: "1630245145029589", response_type: "code", override_default_response_type: true,
      extras: { setup: {}, featureType: "whatsapp_business_app_onboarding", sessionInfoVersion: "3" },
    });
    initializeWhatsappSdk(fb, "v26.0");
    loginWhatsapp(fb, "v26.0", "1630245145029589", callback);
    expect(fb.init).toHaveBeenCalledTimes(1);
  });

  it("concurrent mounts share one script and one initialization", async () => {
    const first = loadWhatsappSdk("v26.0");
    const second = loadWhatsappSdk("v26.0");
    expect(document.querySelectorAll('script[src="https://connect.facebook.net/en_US/sdk.js"]')).toHaveLength(1);
    const fb: FbSdk = { init: vi.fn(), login: vi.fn() };
    Object.assign(window, { FB: fb });
    const w = window as Window & { fbAsyncInit?: () => void };
    w.fbAsyncInit?.();
    expect(await first).toBe(fb);
    expect(await second).toBe(fb);
    expect(fb.init).toHaveBeenCalledTimes(1);
    await loadWhatsappSdk("v26.0");
    expect(fb.init).toHaveBeenCalledTimes(1);
  });
});