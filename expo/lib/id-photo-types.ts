/** A photograph of an ID as text in memory; never a file. Kept apart from `id-photo.ts`, which loads native parts. */
export type IdPhoto = { contentType: "image/jpeg"; base64: string };
