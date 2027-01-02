// Fila „Promovare” a anunțului. Citește anunțul cu clientul utilizatorului (RLS ca restul filelor);
// rândul de catalog refolosește regulile feed-ului Facebook, doar pentru acest anunț.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireActiveOrgAuth } from "@/lib/org-access";
import type { CatalogRowReason, SocialPostData } from "@/lib/social-post";

export type PromotionPhoto = { id: string; storagePath: string | null; url: string | null; alt: string | null };

export type PropertyPromotion = {
  agencyName: string;
  post: SocialPostData;
  photos: PromotionPhoto[];
  catalog: { enabled: boolean; included: boolean; reason: CatalogRowReason | null };
  /** Linkul public cu slug al ofertei; null când oferta nu este publică. */
  offerLink: string | null;
};

type Db = {
  from: (t: string) => any; // eslint-disable-line @typescript-eslint/no-explicit-any
};

export const getPropertyPromotion = createServerFn({ method: "GET" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((data: unknown) => z.object({ propertyId: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }): Promise<PropertyPromotion> => {
    const { propertyPromotionFor } = await import("@/lib/property-promotion.server");
    return propertyPromotionFor((context as unknown as { supabase: Db }).supabase, data.propertyId);
  });
