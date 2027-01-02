// GB2 — fila „Promovare”: postarea proprietății pe profilul Google al agenției. Drepturi ca la Facebook
// (agentul doar pe proprietățile lui, administratorul pe toate). Cât timp funcția e oprită, starea spune „indisponibil”
// și restul apelurilor sunt refuzate. Niciun token nu ajunge în răspunsuri.
import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader, setResponseStatus } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireActiveOrgAuth } from "@/lib/org-access";
import { loadProperty, offerLinkFor, roleOf, type Ctx } from "@/lib/meta/post.functions";
import { GOOGLE_POST_MAX, type GooglePostResult, type GooglePostingContext } from "./google-post";

export async function googlePostDeps() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { assertReviewDemoAllows } = await import("@/lib/review-demo.server");
  return {
    db: supabaseAdmin,
    fetch,
    env: { clientId: process.env["GOOGLE_BUSINESS_CLIENT_ID"], clientSecret: process.env["GOOGLE_BUSINESS_CLIENT_SECRET"] },
    // Aceeași regulă ca la Facebook: agenția demonstrativă nu postează nimic în afara platformei.
    assertDemoAllows: (organizationId: string) => assertReviewDemoAllows(organizationId, "publish"),
  };
}

/** Proprietatea se citește cu drepturile utilizatorului (RLS), ca la Facebook. */
export async function googlePostCaller(context: unknown, propertyId: string) {
  const ctx = context as Ctx;
  const property = await loadProperty(ctx, propertyId);
  const [role, offerLink] = await Promise.all([roleOf(ctx), offerLinkFor(ctx, property)]);
  return { userId: ctx.userId, role, property, offerLink };
}

async function run<T>(work: () => Promise<T>): Promise<T> {
  const { GooglePostFailure } = await import("./google-post.server");
  try {
    return await work();
  } catch (e) {
    if (e instanceof GooglePostFailure) {
      if (e.kind === "disabled") setResponseStatus(403);
      throw new Error(e.message);
    }
    throw e;
  }
}

const Property = z.object({ propertyId: z.string().uuid() });
const Post = Property.extend({ text: z.string().max(GOOGLE_POST_MAX * 4), cta: z.enum(["learn_more", "call"]), imageId: z.string().uuid() });

/** POST: la deschiderea filei recitește starea postării de la Google și o notează. */
export const getGooglePostingContext = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((d: unknown) => Property.parse(d))
  .handler(async ({ data, context }): Promise<GooglePostingContext> => {
    setResponseHeader("Cache-Control", "no-store");
    const { googlePostingContext } = await import("./google-post.server");
    const [d, who] = await Promise.all([googlePostDeps(), googlePostCaller(context, data.propertyId)]);
    return run(() => googlePostingContext(d, who));
  });

export const publishGooglePostFn = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((d: unknown) => Post.parse(d))
  .handler(async ({ data, context }): Promise<GooglePostResult> => {
    const { publishGooglePost } = await import("./google-post.server");
    const [d, who] = await Promise.all([googlePostDeps(), googlePostCaller(context, data.propertyId)]);
    return run(() => publishGooglePost(d, who, data));
  });

export const editGooglePostFn = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((d: unknown) => Post.parse(d))
  .handler(async ({ data, context }): Promise<GooglePostResult> => {
    const { editGooglePost } = await import("./google-post.server");
    const [d, who] = await Promise.all([googlePostDeps(), googlePostCaller(context, data.propertyId)]);
    return run(() => editGooglePost(d, who, data));
  });

export const deleteGooglePostFn = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((d: unknown) => Property.parse(d))
  .handler(async ({ data, context }): Promise<GooglePostResult> => {
    const { deleteGooglePost } = await import("./google-post.server");
    const [d, who] = await Promise.all([googlePostDeps(), googlePostCaller(context, data.propertyId)]);
    return run(() => deleteGooglePost(d, who));
  });
