import { createLucideIcon } from "lucide-react";

/**
 * Glifa WhatsApp (receptor în bulă) pentru CRM: monocromă, în culoarea textului din jur
 * (`currentColor`), cu aceeași grilă de 24px și aceeași grosime de linie ca pictogramele lucide.
 * Fără verdele WhatsApp. Se folosește exact ca o pictogramă lucide (`className`, `size`).
 */
export const WhatsappIcon = createLucideIcon("whatsapp", [
  ["path", { d: "M7.9 20A9 9 0 1 0 4 16.1L2 22Z", key: "bubble" }],
  [
    "path",
    {
      d: "M13.832 16.568a1 1 0 0 0 1.213-.303l.355-.465A2 2 0 0 1 17 15h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2A18 18 0 0 1 2 4a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v3a2 2 0 0 1-.8 1.6l-.468.351a1 1 0 0 0-.292 1.233 14 14 0 0 0 6.392 6.384",
      transform: "translate(7.4 6.3) scale(0.42)",
      fill: "currentColor",
      strokeWidth: "1.6",
      key: "handset",
    },
  ],
]);
