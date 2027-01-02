// MB2 — pagina de desen pentru aplicația de telefon. Fără cont și fără citiri din CRM: primește setările posterului
// și adresele fotografiilor de la aplicație, desenează cu `renderSocialPoster` (același cod ca fereastra „Poster”)
// și pregătește imaginile pentru Instagram cu `instagram-image.ts`, apoi trimite fișierul înapoi aplicației.
import { useEffect, useRef, useState } from "react";
import { toInstagramJpeg, urlToInstagramJpeg } from "@/lib/meta/instagram-image";
import { parseStudioAsk, STUDIO_TEXT, type StudioReply } from "@/lib/phone-studio";
import { createPosterAssetPool, renderSocialPoster } from "@/lib/social-poster";
import { posterRenderOptions } from "@/lib/social-poster-settings";

type Host = Window & { ReactNativeWebView?: { postMessage: (message: string) => void } };

function reply(message: StudioReply) {
  const text = JSON.stringify(message);
  const host = window as Host;
  if (host.ReactNativeWebView) host.ReactNativeWebView.postMessage(text);
  else if (window.parent !== window) window.parent.postMessage(text, "*");
}

const toBlob = (canvas: HTMLCanvasElement) =>
  new Promise<Blob>((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error(STUDIO_TEXT.failed))), "image/png"));

async function base64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

const sentence = (problem: unknown) => (problem instanceof Error && /[ăâîșț]|\bnu\b/i.test(problem.message) ? problem.message : STUDIO_TEXT.failed);

export function PhoneStudio() {
  const shown = useRef<HTMLCanvasElement | null>(null);
  const drawn = useRef<HTMLCanvasElement | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const pool = createPosterAssetPool();
    let turn = 0;
    document.documentElement.style.background = "transparent";
    document.body.style.background = "transparent";
    document.body.style.margin = "0";

    const handle = async (raw: unknown) => {
      const ask = parseStudioAsk(raw);
      if (!ask) return;
      try {
        if (ask.type === "poster") {
          if (ask.background) document.body.style.background = ask.background;
          if (ask.media.photos.length === 0) throw new Error(STUDIO_TEXT.noPhoto);
          const mine = ++turn;
          const output = document.createElement("canvas");
          await renderSocialPoster(output, posterRenderOptions(ask.settings, ask.listing, ask.media), { assets: pool });
          // O cerere mai nouă a pornit între timp: desenul acesta nu mai este cel cerut.
          if (mine !== turn) return;
          drawn.current = output;
          const canvas = shown.current;
          if (canvas) {
            const scale = Math.min(1, ask.maxWidth / output.width);
            canvas.width = Math.round(output.width * scale);
            canvas.height = Math.round(output.height * scale);
            canvas.getContext("2d")?.drawImage(output, 0, 0, canvas.width, canvas.height);
          }
          setVisible(true);
          reply({ id: ask.id, ok: true, width: output.width, height: output.height });
          return;
        }
        if (ask.type === "poster-file") {
          if (!drawn.current) throw new Error(STUDIO_TEXT.noPoster);
          const png = await toBlob(drawn.current);
          const blob = ask.instagram ? await toInstagramJpeg(png, ask.ratio) : png;
          reply({ id: ask.id, ok: true, mime: ask.instagram ? "image/jpeg" : "image/png", base64: await base64(blob) });
          return;
        }
        const blob = await urlToInstagramJpeg(ask.url, ask.ratio);
        reply({ id: ask.id, ok: true, mime: "image/jpeg", base64: await base64(blob) });
      } catch (problem) {
        reply({ id: ask.id, ok: false, error: sentence(problem) });
      }
    };

    const listen = (event: Event) => void handle((event as MessageEvent).data);
    window.addEventListener("message", listen);
    // Pe Android, mesajele aplicației sosesc pe `document`.
    document.addEventListener("message", listen);
    reply({ type: "ready" });
    return () => {
      window.removeEventListener("message", listen);
      document.removeEventListener("message", listen);
      pool.dispose();
    };
  }, []);

  return (
    <main style={{ margin: 0, padding: 0, minHeight: "100vh", display: "flex", alignItems: "flex-start", justifyContent: "center" }}>
      <canvas ref={shown} role="img" aria-label="Previzualizarea posterului" style={{ display: "block", width: "100%", height: "auto", visibility: visible ? "visible" : "hidden" }} />
    </main>
  );
}
