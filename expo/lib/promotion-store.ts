// MB2 — the store's part for „Promovare”: each function is one generated operation, so rights, public-offer and
// connected-page rules, the journal and the posting itself stay the CRM's. Used only by `lib/store.tsx`.
import { useMemo } from "react";

import {
  deleteMobilePropertyGooglePost,
  getMobileLinks,
  getMobilePropertyGooglePost,
  getMobilePropertyPromotion,
  logMobilePromotionShare,
  postMobilePropertyToFacebook,
  postMobilePropertyToGoogle,
  postMobilePropertyToInstagram,
  startMobilePromotionFile,
  type LogMobilePromotionShareInput,
  type PostMobilePropertyToFacebookInput,
  type PostMobilePropertyToGoogleInput,
  type PostMobilePropertyToInstagramInput,
} from "./api.gen";
import type { PromoGoogle, Promotion } from "./promotion";
import { isSampleData } from "./sample-data";
import { sampleGoogle, samplePromotion } from "./sample-promotion";
import { sendFile } from "./share-files";

const SAMPLE_NOTE = "În modul de exemplu nu se postează nimic.";
const samplePosted = { message: SAMPLE_NOTE, url: null };

export function usePromotionApi() {
  return useMemo(
    () => ({
      fetchPromotion: async (id: string): Promise<Promotion> => {
        // The made-up record still needs the site's drawing page for the poster; its address carries no data.
        if (isSampleData()) return samplePromotion(await getMobileLinks().then((links) => links.studioUrl ?? "", () => ""));
        return getMobilePropertyPromotion({ id });
      },
      /** Null when the agency has no Google posting, and when the CRM does not answer it (an older server): no card then. */
      fetchGooglePost: async (id: string, photoId: string | null): Promise<PromoGoogle | null> => {
        if (isSampleData()) return sampleGoogle(photoId);
        return getMobilePropertyGooglePost({ id }).then(
          (answer) => answer.google,
          () => null,
        );
      },
      /** The property's journal line for a sharing; it never stops the sharing itself. */
      logPromotionShare: (id: string, what: LogMobilePromotionShareInput["what"]) => {
        if (isSampleData()) return;
        logMobilePromotionShare({ id, what }).catch(() => undefined);
      },
      /** The image goes to the address the CRM prepared; the answer names the file for the post that follows. */
      sendPromotionFile: async (id: string, uri: string, kind: "png" | "jpeg"): Promise<string> => {
        if (isSampleData()) return "exemplu";
        const { path, uploadUrl } = await startMobilePromotionFile({ id, kind });
        await sendFile(uploadUrl, uri, kind === "png" ? "image/png" : "image/jpeg");
        return path;
      },
      postToFacebook: async (input: PostMobilePropertyToFacebookInput) => (isSampleData() ? samplePosted : postMobilePropertyToFacebook(input)),
      postToInstagram: async (input: PostMobilePropertyToInstagramInput) => (isSampleData() ? samplePosted : postMobilePropertyToInstagram(input)),
      postToGoogle: async (input: PostMobilePropertyToGoogleInput) => (isSampleData() ? null : (await postMobilePropertyToGoogle(input)).google),
      deleteGooglePost: async (id: string, confirmed: boolean) => (isSampleData() ? null : (await deleteMobilePropertyGooglePost({ id, confirmed })).google),
    }),
    [],
  );
}

export type PromotionApi = ReturnType<typeof usePromotionApi>;
