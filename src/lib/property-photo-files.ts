export const MAX_PROPERTY_PHOTO_BYTES = 15 * 1024 * 1024;

/** Keep picker and external drops on the same validation and ordering path. */
export function propertyPhotoFiles(files: FileList | readonly File[]) {
  const all = Array.from(files);
  const images = all.filter((file) => file.type.startsWith("image/"));
  const errors: string[] = [];
  if (images.length !== all.length) errors.push("Doar fișierele imagine pot fi încărcate.");
  if (images.some((file) => file.size > MAX_PROPERTY_PHOTO_BYTES)) {
    errors.push("Unele imagini depășesc 15 MB și au fost ignorate.");
  }
  return { files: images.filter((file) => file.size <= MAX_PROPERTY_PHOTO_BYTES), errors };
}