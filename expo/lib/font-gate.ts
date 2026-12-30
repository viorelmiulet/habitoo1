/** How long the start-up screen waits for the font files before the app opens with the phone's own font. */
export const FONT_WAIT_MS = 3000;

/**
 * The start-up screen waits for Onest. It stops waiting when the files are loaded, when loading failed,
 * or when the wait ran out: the app then opens with the system font instead of staying blank.
 */
export function fontsSettled(loaded: boolean, error: unknown, timedOut: boolean): boolean {
  return loaded || Boolean(error) || timedOut;
}
