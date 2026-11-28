import type { DescriptionContent, DescriptionInput } from "./schema";
import { normalizePortalText } from "@/lib/property-portal-texts";

export function validatePortalDescription(content: Pick<DescriptionContent, "title" | "description">, portal: NonNullable<DescriptionInput["portal"]> | undefined): string[] {
  if (!portal) return [];
  const warnings: string[] = [];
  if (content.title.length > portal.titleMax) warnings.push(`Titlul depășește limita de ${portal.titleMax} caractere pentru ${portal.name}.`);
  if (content.description.length > portal.descriptionMax) warnings.push(`Descrierea depășește limita de ${portal.descriptionMax} caractere pentru ${portal.name}.`);
  const title = normalizePortalText(content.title);
  const description = normalizePortalText(content.description);
  if (portal.avoidTexts.some(other => title === normalizePortalText(other.title))) warnings.push("Titlul trebuie să difere de textul general și de celelalte portaluri.");
  if (portal.avoidTexts.some(other => description === normalizePortalText(other.description))) warnings.push("Descrierea trebuie să difere de textul general și de celelalte portaluri.");
  return warnings;
}
