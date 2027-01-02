// MB2 — formele operațiilor pentru fila „Promovare” (aplicația de telefon). Numai adăugiri.
import { z } from "zod/v4";

const Choice = z.object({ id: z.string(), label: z.string() });
const LastPost = z.object({ line: z.string(), url: z.string().nullable() }).nullable();
const Sheet = z.object({ title: z.string(), warning: z.string(), confirm: z.string() });

export const PromoNetworkId = z.enum(["facebook", "instagram", "whatsapp"]);

const PosterSettings = z.object({
  template: z.string(),
  format: z.string(),
  labelOn: z.boolean(),
  overtitleOn: z.boolean(),
  locationOn: z.boolean(),
  priceOn: z.boolean(),
  titleScale: z.number(),
  detailsOn: z.boolean(),
  agentOn: z.boolean(),
  bigPhotoOn: z.boolean(),
  stampOn: z.boolean(),
  stamp: z.string(),
  logoOn: z.boolean(),
  accent: z.string(),
  background: z.string(),
  text: z.string(),
  logoBackground: z.string(),
  transaction: z.string(),
  photoIndex: z.number(),
  labelText: z.string(),
  overtitleText: z.string(),
  title: z.string(),
  locationText: z.string(),
  priceText: z.string(),
  oldPriceOn: z.boolean(),
  oldPriceText: z.string(),
  viewingDateOn: z.boolean(),
  viewingDate: z.string(),
  viewingTimeOn: z.boolean(),
  viewingTime: z.string(),
});

const PosterListing = z.object({
  title: z.string(),
  location: z.string(),
  rooms: z.number().nullable(),
  surface: z.number().nullable(),
  floor: z.string().nullable(),
  forSale: z.boolean(),
  forRent: z.boolean(),
  salePrice: z.number().nullable(),
  rentPrice: z.number().nullable(),
  saleCurrency: z.string(),
  rentCurrency: z.string(),
  phone: z.string().nullable(),
  agentName: z.string().nullable(),
});

export const Promotion = z.object({
  agencyName: z.string(),
  offerLink: z.string().nullable(),
  notPublic: z.string().nullable(),
  intro: z.string(),
  networks: z.array(z.object({ id: z.string(), label: z.string(), limit: z.number(), text: z.string(), hashtags: z.array(z.string()), overLimit: z.string() })),
  photos: z.array(z.object({ id: z.string(), url: z.string() })),
  defaultPhotoIds: z.array(z.string()),
  maxPhotos: z.number(),
  noPhotos: z.string(),
  copied: z.string(),
  rewrite: z.string().nullable(),
  facebook: z.object({
    title: z.string(),
    text: z.string(),
    action: z.string(),
    pages: z.array(z.object({ id: z.string(), name: z.string() })),
    defaultPageId: z.string().nullable(),
    reason: z.string().nullable(),
    note: z.string().nullable(),
    lastPost: LastPost,
    kinds: z.array(Choice),
    maxPhotos: z.number(),
    linkNote: z.string(),
    sheet: Sheet,
  }),
  instagram: z.object({
    title: z.string(),
    text: z.string(),
    action: z.string(),
    accounts: z.array(z.object({ id: z.string(), name: z.string() })),
    reason: z.string().nullable(),
    note: z.string().nullable(),
    lastPost: LastPost,
    kinds: z.array(z.object({ id: z.string(), label: z.string(), needs: z.string() })),
    ratios: z.array(Choice),
    albumMin: z.number(),
    albumMax: z.number(),
    albumHint: z.string(),
    photoHint: z.string(),
    caption: z.string(),
    captionMax: z.number(),
    hashtagsMax: z.number(),
    captionNote: z.string(),
    sheet: Sheet,
  }),
  catalog: z.string(),
  poster: z.object({
    pageUrl: z.string(),
    listing: PosterListing,
    photos: z.array(z.string()),
    logoUrl: z.string().nullable(),
    avatarUrl: z.string().nullable(),
    settings: PosterSettings,
    templates: z.array(Choice),
    formats: z.array(z.object({ id: z.string(), label: z.string(), width: z.number(), height: z.number() })),
    stamps: z.array(Choice),
    options: z.array(z.object({ key: z.string(), label: z.string(), help: z.string().nullable(), disabled: z.boolean() })),
    transactions: z.array(z.object({ id: z.string(), label: z.string(), labelText: z.string(), priceText: z.string() })),
    empty: z.string().nullable(),
  }),
});

export const PromoPosted = z.object({ message: z.string(), url: z.string().nullable() });

export const PromoGoogle = z.object({
  google: z
    .object({
      title: z.string(),
      text: z.string(),
      profile: z.string().nullable(),
      reason: z.string().nullable(),
      state: z.string(),
      stateNote: z.string().nullable(),
      postedLine: z.string().nullable(),
      url: z.string().nullable(),
      posted: z.boolean(),
      draft: z.object({ text: z.string(), cta: z.string(), imageId: z.string().nullable() }),
      max: z.number(),
      ctas: z.array(z.object({ id: z.string(), label: z.string(), hint: z.string() })),
      actions: z.object({ publish: z.string(), confirm: z.string(), warning: z.string(), remove: z.string().nullable(), removeQuestion: z.string() }),
    })
    .nullable(),
});
export const PromoGoogleDone = PromoGoogle.extend({ gone: z.boolean() });
