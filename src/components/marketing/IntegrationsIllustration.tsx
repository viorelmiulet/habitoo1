import type { CSSProperties } from "react";
import { Check, Building2 } from "lucide-react";
import { PortalLogo } from "@/components/app/PortalLogo";
import { StatusBadge } from "@/components/app/StatusBadge";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { CountUp, DrawLine } from "@/components/motion";
import { mockPhotos } from "./mock-data";
import { ReplayButton, Seq, useDemoTour } from "./home/demo-tour";
import { getPortalDefinition } from "@/lib/portals/registry";

const nodes = [
  { id: "storia", status: "Publicat", tone: "success" as const },
  { id: "imobiliare_ro", status: null, tone: "success" as const },
  { id: "vdi", status: "Lead nou", tone: "success" as const },
  { id: "romimo", status: null, tone: "success" as const },
  { id: "clickimob", status: "Se sincronizează", tone: "warning" as const },
  { id: "properstar", status: null, tone: "success" as const },
  { id: "imospot", status: "Publicat", tone: "success" as const },
  { id: "lacheie", status: null, tone: "success" as const },
];

/** Ordinea în care se aprind portalurile: Imobiliare.ro este ultimul. */
export const INTEGRATION_MAP_ORDER = [...nodes.filter((n) => n.id !== "imobiliare_ro"), ...nodes.filter((n) => n.id === "imobiliare_ro")].map((n) => n.id);

/** Momentele animației, în pași de `--dur-fast`: linia pleacă, apoi sigla se aprinde. */
const lineAt = (id: string) => 2 + INTEGRATION_MAP_ORDER.indexOf(id) * 2;
const litAt = (id: string) => lineAt(id) + 3;

/** Înălțimea la care ajunge linia fiecărui rând de portaluri (ca în `.integration-node-*`). */
const ROWS = [10, 37, 63, 90];

/**
 * „Un anunț → toate portalurile”: din fișa proprietății pleacă linii spre siglele portalurilor,
 * care se aprind pe rând. Serverul trimite starea finală; după încărcare rulează o dată, doar din
 * CSS, stă pe loc în afara ecranului și la hover/focus (`useDemoTour`) și poate fi repornită.
 */
export function IntegrationsIllustration() {
  const tour = useDemoTour(1);
  const playing = tour.root["data-play"] === "true";

  return (
    <div {...tour.root} {...tour.pause} className="demo-tour mx-auto mt-10 max-w-5xl">
      <div role="img" aria-label="Un anunț din Habitoo publicat pe mai multe portaluri imobiliare" className="integration-map">
        <div key={tour.run} aria-hidden="true" data-active="true" className="demo-screen demo-screen--flow integration-map-content">
          <div className="integration-map-lines">
            {nodes.map((n, i) => (
              <DrawLine
                key={n.id}
                immediate={playing}
                viewBox="0 0 100 100"
                strokeWidth={1}
                path={`M0 50 C 55 50 45 ${ROWS[i % 4]} 100 ${ROWS[i % 4]}`}
                className={`integration-wire ${i < 4 ? "integration-wire--left" : "integration-wire--right"}`}
                style={{ "--delay": `calc(var(--dur-fast) * ${lineAt(n.id)})` } as CSSProperties}
              />
            ))}
          </div>
          <div className="integration-map-listing rounded-lg border border-gold/40 bg-card p-4 shadow-float">
            <div className="mb-3 flex items-center justify-between gap-3"><BrandLogo className="h-5 w-auto" /><Building2 className="size-4 text-muted-foreground" /></div>
            <img src={mockPhotos.living} alt="" width={320} height={160} className="h-28 w-full rounded-md object-cover" />
            <p className="mt-3 text-sm font-semibold text-navy">Apartament 2 camere · 73.000 €</p>
            <div className="mt-2 flex items-center gap-1.5 text-xs text-success"><Check className="size-3.5" /> Pregătit pentru publicare</div>
          </div>
          <div className="integration-map-nodes">{nodes.map((node, i) => {
            const portal = getPortalDefinition(node.id);
            if (!portal) return null;
            return <Seq key={node.id} i={litAt(node.id)} kind="demo-lit" className={`integration-node integration-node-${i}`}>
              <div className="flex items-center gap-2.5"><PortalLogo portalId={node.id} name={portal.display_name} size={40} /><span className="text-xs font-semibold text-navy">{portal.display_name}</span></div>
              {node.status && <Seq i={litAt(node.id) + 1} kind="demo-pop" className="mt-2 w-fit origin-left"><StatusBadge tone={node.tone} dot className="text-[10px]">{node.status}</StatusBadge></Seq>}
            </Seq>;
          })}</div>
        </div>
      </div>
      <div className="mt-4 flex justify-center"><ReplayButton tour={tour} /></div>
    </div>
  );
}

/** Titlul paginii, cu numărul de portaluri care crește o dată; HTML-ul de server are textul întreg. */
export function CountedTitle({ title, count }: { title: string; count: number }) {
  const at = title.indexOf(String(count));
  if (at < 0) return <>{title}</>;
  return <>{title.slice(0, at)}<CountUp value={count} className="inline-block min-w-[2ch] text-right" />{title.slice(at + String(count).length)}</>;
}
