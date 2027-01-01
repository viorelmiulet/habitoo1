import { Link } from "@tanstack/react-router";
import type { CollaborationRepresentative } from "@/lib/collaboration";

/**
 * CD1: textul ajutător al comutatorului Colaborare pentru o ofertă care este duplicatul alteia din aceeași agenție.
 * Oferta deja pornită spune „Reprezentată de HB-XXXX”; una pe care agentul tocmai a bifat-o spune ce va răspunde
 * serverul la „Publică”. Linkul duce la oferta reprezentantă.
 */
export function CollaborationRepresentativeNote({ representative, enabled }: { representative: CollaborationRepresentative; enabled: boolean }) {
  const reference = representative.reference?.trim() || "altă ofertă";
  const link = (
    <Link
      to="/app/properties/$id"
      params={{ id: representative.id }}
      className="pointer-events-auto font-medium text-foreground underline underline-offset-2 hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      {reference}
    </Link>
  );
  return enabled ? <>Reprezentată de {link}</> : <>Oferta este deja în Colaborare: {link}.</>;
}
