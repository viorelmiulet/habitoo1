/** Public Embedded Signup parameters; never import server credentials here. */
export const WHATSAPP_APP_ID = "1074962072209272";

export type FbLoginResponse = { authResponse?: { code?: string } | null };
export type FbSdk = {
  init: (options: Record<string, unknown>) => void;
  login: (callback: (response: FbLoginResponse) => void, options: Record<string, unknown>) => void;
};
type FbWindow = Window & { FB?: FbSdk; fbAsyncInit?: () => void };
const SDK_URL = "https://connect.facebook.net/en_US/sdk.js";
let sdkPromise: Promise<FbSdk> | null = null;
const initialized = new WeakMap<FbSdk, string>();

export function initializeWhatsappSdk(fb: FbSdk, version: string): FbSdk {
  if (initialized.get(fb) !== version) {
    fb.init({ appId: WHATSAPP_APP_ID, autoLogAppEvents: true, xfbml: false, version });
    initialized.set(fb, version);
  }
  return fb;
}

export function loadWhatsappSdk(version: string): Promise<FbSdk> {
  const w = window as FbWindow;
  if (w.FB) return Promise.resolve(initializeWhatsappSdk(w.FB, version));
  sdkPromise ??= new Promise<FbSdk>((resolve, reject) => {
    const previous = w.fbAsyncInit;
    w.fbAsyncInit = () => {
      previous?.();
      if (w.FB) resolve(w.FB);
      else reject(new Error("sdk"));
    };
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${SDK_URL}"]`);
    const script = existing ?? document.createElement("script");
    script.addEventListener("error", () => {
      sdkPromise = null;
      script.remove();
      reject(new Error("sdk"));
    }, { once: true });
    if (!existing) {
      script.src = SDK_URL;
      script.async = true;
      script.defer = true;
      script.crossOrigin = "anonymous";
      document.head.append(script);
    }
  });
  return sdkPromise.then((fb) => initializeWhatsappSdk(fb, version));
}

/** Synchronous so the popup retains the initiating click's user activation. */
export function loginWhatsapp(fb: FbSdk, version: string, configId: string, callback: (response: FbLoginResponse) => void) {
  initializeWhatsappSdk(fb, version);
  fb.login(callback, {
    config_id: configId,
    response_type: "code",
    override_default_response_type: true,
    extras: { setup: {}, featureType: "whatsapp_business_app_onboarding", sessionInfoVersion: "3" },
  });
}