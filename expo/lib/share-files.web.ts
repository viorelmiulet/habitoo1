// Quick view (a browser): the same exports as `share-files.ts`, through the browser's own share and clipboard.
export const SHARE_MISSING = { photos: "Acest browser nu poate distribui fotografii; pe telefon se deschide meniul de distribuire.", poster: "Acest browser nu poate distribui imagini; pe telefon se deschide meniul de distribuire." } as const;
export type ShareOutcome = "shared" | "dismissed" | "unavailable";

export const canShareFiles = typeof navigator !== "undefined" && typeof navigator.share === "function";
export const canCopy = typeof navigator !== "undefined" && Boolean(navigator.clipboard);

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** A browser keeps no file: the image stays as an address in memory. */
export async function keepFile(base64: string, mime: string): Promise<string> {
  return `data:${mime};base64,${base64}`;
}

export async function fetchPhoto(url: string): Promise<string> {
  return url;
}

export async function shareFiles(uris: string[], text: string): Promise<ShareOutcome> {
  if (!canShareFiles || uris.length === 0) return "unavailable";
  try {
    const files = await Promise.all(
      uris.map(async (uri, i) => {
        const blob = await (await fetch(uri)).blob();
        return new File([blob], `imagine-${i + 1}.${blob.type.includes("png") ? "png" : "jpg"}`, { type: blob.type || "image/jpeg" });
      }),
    );
    const data = { files, ...(text.trim() ? { text: text.trim() } : {}) };
    if (!navigator.canShare?.(data)) return "unavailable";
    await navigator.share(data);
    return "shared";
  } catch {
    return "dismissed";
  }
}

export async function sendFile(uploadUrl: string, uri: string, mime: string): Promise<void> {
  const body = await (await fetch(uri)).blob();
  const answer = await fetch(uploadUrl, { method: "PUT", headers: { "content-type": mime, "cache-control": "max-age=3600" }, body });
  if (!answer.ok) throw new Error("The file did not reach storage");
}
