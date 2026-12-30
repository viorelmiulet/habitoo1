import { HABITOO_VERSION } from "@/lib/release";

/**
 * Eticheta de versiune de lângă siglă (V20): aceeași pe site și în CRM, în ambele teme (`.hb-ver` din `src/styles.css`).
 * E ascunsă de cititorul de ecran: legătura în care stă spune `HABITOO_VERSION_LABEL`.
 */
export function VersionTag() {
  return (
    <span className="hb-ver" data-testid="version-tag" aria-hidden="true">
      {HABITOO_VERSION}
    </span>
  );
}
