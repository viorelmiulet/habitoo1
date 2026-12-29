import type { ReactNode } from "react";

import { OFFER_SITE } from "@/lib/marketing/offer-seo";

/** Only predefined management links become interactive; never render arbitrary model HTML/URLs. */
const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
/** Paginile din Habitoo spre care un răspuns poate trimite: anunț, lead, contact, ansamblu, contract, rapoarte. */
const INTERNAL = new RegExp(`^/app/(?:properties/${UUID}|leads\\?lead=${UUID}|contacts/${UUID}|developments/${UUID}|contracts/${UUID}|reports)$`, "i");
/** Linkul public al unei oferte, singura adresă din afara aplicației care devine link. */
const PUBLIC_OFFER = new RegExp(`^${OFFER_SITE.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}/oferta/[a-z0-9-]{1,120}$`);
const LIST_LINE = /^- \[([^\]]+)\]\(([^()\s]+)\)$/;
const INLINE = /\[([^\]\n]+)\]\(([^()\s]+)\)/g;

function link(label: string, target: string, key: number | string): ReactNode | null {
  if (INTERNAL.test(target)) return <a key={key} href={target} className="underline">{label}</a>;
  if (PUBLIC_OFFER.test(target)) return <a key={key} href={target} target="_blank" rel="noopener noreferrer" className="underline">{label}</a>;
  return null;
}

/** Textul unui rând, cu legăturile permise făcute apăsabile; orice altă adresă rămâne text. */
function inline(line: string): ReactNode[] {
  const parts: ReactNode[] = [];
  let at = 0;
  for (const match of line.matchAll(INLINE)) {
    const node = link(match[1] ?? "", match[2] ?? "", match.index);
    if (!node) continue;
    if (match.index > at) parts.push(line.slice(at, match.index));
    parts.push(node);
    at = match.index + match[0].length;
  }
  if (at < line.length) parts.push(line.slice(at));
  return parts;
}

export function AgencyAnswerContent({ content }: { content: string }) {
  const lines = content.split("\n");
  return (
    <div className="space-y-1 whitespace-pre-wrap break-words">
      {lines.map((line, i) => {
        const match = LIST_LINE.exec(line);
        const whole = match ? link(match[1] ?? "", match[2] ?? "", i) : null;
        return <p key={i}>{whole ?? inline(line)}</p>;
      })}
    </div>
  );
}
