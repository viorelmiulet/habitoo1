import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { offerShareUrl, shareLinks, videoUploadStep, videoUploadCopy, VIDEO_UPLOAD_URL } from "@/lib/share";

const offer = { public_slug: "apartament-2-camere-militari-bucuresti-hb-1528", publish_status: "published", status: "active", deleted_at: null, archived_at: null };
const LINK = "https://www.habitoo.ro/oferta/apartament-2-camere-militari-bucuresti-hb-1528";

describe("tab Promovare", () => {
  it("posterul nu mai apare în Publicare", () => {
    const src = readFileSync("src/routes/_authenticated/app.properties.$id.tsx", "utf8");
    const pub = src.slice(src.indexOf('value="publishing"'), src.indexOf('value="promotion"'));
    expect(pub).not.toContain("Creează poster");
    expect(pub).not.toContain("setSocialPosterOpen");
    expect(src).toContain("onOpenPoster={() => setSocialPosterOpen(true)}");
  });
  it("TikTok cere video-ul vertical înainte", () => {
    expect(videoUploadStep("tiktok", null)).toBe("generate");
    expect(videoUploadStep("tiktok", { format: "square" })).toBe("generate");
    expect(videoUploadStep("tiktok", { format: "vertical" })).toBe("upload");
    expect(VIDEO_UPLOAD_URL).toEqual({ tiktok: "https://www.tiktok.com/upload" });
  });
  it("titlul și descrierea copiate conțin prețul și linkul ofertei", () => {
    const c = videoUploadCopy("Apartament 2 camere", "120.000 €", "Text", offerShareUrl(offer));
    expect(c.title).toBe("Apartament 2 camere – 120.000 €");
    expect(c.description).toBe(`Text\n\n${LINK}`);
    expect(videoUploadCopy("Apartament 2 camere", null, "Text", offerShareUrl({ ...offer, publish_status: "draft" })).description).toBe("Text");
  });
  it("linkurile WhatsApp și Facebook conțin linkul cu slug", () => {
    const l = shareLinks(offerShareUrl(offer) ?? "", "Salut");
    expect(decodeURIComponent(l.whatsapp)).toContain(LINK);
    expect(decodeURIComponent(l.facebook)).toContain(LINK);
  });
});
