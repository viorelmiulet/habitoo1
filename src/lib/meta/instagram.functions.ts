// Postare directă pe Instagram din fila „Promovare”. Tokenul paginii rămâne pe server.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireActiveOrgAuth } from "@/lib/org-access";
import { loadProperty, roleOf, type Ctx } from "./post.functions";
import type { IgPostKind } from "./instagram-core";

const Input = z.object({
  propertyId: z.string().uuid(),
  igUserId: z.string().min(1).max(64),
  kind: z.enum(["ig_poster", "ig_album", "ig_photo", "ig_reel", "ig_story"]),
  caption: z.string().max(2200),
});

export const publishInstagramPost = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((d: unknown) => {
    if (!(d instanceof FormData)) throw new Error("Date invalide.");
    const parsed = Input.parse({ propertyId: d.get("propertyId"), igUserId: d.get("igUserId"), kind: d.get("kind"), caption: d.get("caption") ?? "" });
    const images = d.getAll("images").filter((f): f is File => f instanceof Blob);
    const video = d.get("video");
    return { ...parsed, images, video: video instanceof Blob ? video : null, musicTrackId: d.get("musicTrackId") };
  })
  .handler(async ({ data, context }) => (await import("./instagram-handlers.server")).publishInstagramPostFor(context as unknown as Ctx, data));
