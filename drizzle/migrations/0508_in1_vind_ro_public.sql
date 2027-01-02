-- IN1: vind.ro apare pe site-ul public, cu descriere proprie. Numai aceste două câmpuri, numai pentru acest portal.
UPDATE public.dynamic_feed_portals
SET show_public = true,
    public_description = $in1$vind.ro preia din Habitoo anunțurile bifate de agenție: citește lista o dată pe oră, cu fotografiile, și trimite înapoi linkul fiecărui anunț publicat.

Introduci proprietatea o singură dată în Habitoo, iar agenții bifează vind.ro la ofertele pe care vor să le afișeze. Portalul citește lista agenției o dată pe oră și preia anunțurile noi, modificările de preț, de text și de fotografii și retragerile. O schimbare apare deci pe vind.ro la următoarea citire, nu pe loc.

Fotografiile ajung pe portal odată cu anunțul. După publicare, vind.ro trimite înapoi în Habitoo linkul anunțului, pe care îl vezi pe cardul portalului din fișa proprietății. Dacă ai apăsat „+ TVA” lângă preț, vind.ro arată prețul cu această mențiune; altfel îl arată ca preț final.

Cererile clienților de pe vind.ro vin deocamdată pe e-mailul agenției, nu în Habitoo. Pentru activare, agenția are nevoie de un cont gratuit pe vind.ro, făcut cu aceeași adresă de e-mail ca în Habitoo.$in1$
WHERE slug = 'vind-ro';