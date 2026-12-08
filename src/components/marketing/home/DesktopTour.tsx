import type { CSSProperties } from "react";
import { Building2, Check, Globe, Home, MessageCircle, Users } from "lucide-react";
import { CountUp } from "@/components/motion";
import { Container, Eyebrow, Section } from "@/components/marketing/Section";
import { cn } from "@/lib/utils";
import { ReplayButton, Seq, TourProgress, useDemoTour } from "./demo-tour";

/** Filele secțiunii „Toată agenția, pe un singur ecran”. Textele sunt mereu în pagină; ecranele sunt decor, cu date fictive. */
export const DESKTOP_TABS = [
  { id: "acasa", title: "Acasă", text: "Cifrele zilei și ce ai de făcut mai întâi." },
  { id: "leaduri", title: "Lead-uri", text: "Fiecare client, în etapa lui." },
  { id: "whatsapp", title: "WhatsApp", text: "Conversațiile cu clienții, în același loc." },
  { id: "portaluri", title: "Portaluri", text: "Publici o dată, pe portalurile alese." },
] as const;

/** Ordinea publicării din demonstrație: Imobiliare.ro este ultimul. */
export const DESKTOP_PORTALS = ["Storia", "HomeZZ", "Imopedia", "Imobiliare.ro"];

const MENU = [
  { label: "Acasă", icon: Home, tab: 0 },
  { label: "Proprietăți", icon: Building2, tab: -1 },
  { label: "Lead-uri", icon: Users, tab: 1 },
  { label: "WhatsApp", icon: MessageCircle, tab: 2 },
  { label: "Portaluri", icon: Globe, tab: 3 },
];

const line = "border-[color:var(--ds-line)]";
const heading = "font-display text-base font-semibold";
const small = "text-[11px] ds-text-3";
const card = cn("rounded-xl border bg-[color:var(--ds-wash-strong)]", line);

function HomeTab({ runKey }: { runKey: string }) {
  const stats: [number, string][] = [[48, "proprietăți active"], [12, "lead-uri noi"], [5, "vizionări azi"], [9, "mesaje necitite"]];
  const actions = ["Răspunde la 3 lead-uri noi", "Reactualizează 4 anunțuri", "Confirmă 2 vizionări"];
  return (
    <>
      <p className={heading}>Acasă</p>
      <div className="mt-3 grid grid-cols-2 gap-2 lg:grid-cols-4">
        {stats.map(([value, label]) => (
          <div key={label} className={cn(card, "p-3")}>
            <p className="font-display text-2xl font-bold"><CountUp key={runKey} value={value} /></p>
            <p className={small}>{label}</p>
          </div>
        ))}
      </div>
      <p className={cn(small, "mt-4 uppercase tracking-widest")}>Top acțiuni</p>
      <div className="mt-2 space-y-1.5">
        {actions.map((action, i) => (
          <Seq key={action} i={i * 2 + 2} className={cn(card, "flex items-center justify-between gap-2 px-3 py-2 text-xs")}>
            <span className="min-w-0 truncate">{action}</span>
            <span className="shrink-0 rounded-full border border-[color:var(--ds-gold)] px-2 py-0.5 text-[10px]">Deschide</span>
          </Seq>
        ))}
      </div>
    </>
  );
}

function LeadCard({ name, wish, moved = false }: { name: string; wish: string; moved?: boolean }) {
  return (
    <div className={cn(card, "h-14 px-2.5 py-2", moved && "border-[color:var(--ds-gold)]")}>
      <p className="truncate text-xs font-medium">{name}</p>
      <p className={cn(small, "truncate")}>{wish}</p>
    </div>
  );
}

function LeadsTab() {
  const column = "min-w-0 space-y-2";
  const label = cn(small, "uppercase tracking-widest");
  return (
    <>
      <p className={heading}>Lead-uri</p>
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3" style={{ "--gap": ".5rem" } as CSSProperties}>
        <div className={column}>
          <p className={label}>Nou</p>
          <LeadCard name="Client A" wish="Apartament 2 camere" />
          <LeadCard name="Client B" wish="Garsonieră, zonă centrală" />
        </div>
        <div className={column}>
          <p className={label}>Contactat</p>
          <LeadCard name="Client D" wish="Teren intravilan" />
          {/* Cardul pleacă din locul al treilea al coloanei „Nou” și ajunge aici. */}
          <Seq i={4} kind="demo-move" className="relative z-10" style={{ "--from-x": "calc(-100% - var(--gap))", "--from-y": "calc(100% + var(--gap))" } as CSSProperties}>
            <LeadCard name="Client C" wish="Casă, zonă de nord" moved />
          </Seq>
          <Seq i={8} kind="demo-on" className={cn(small, "flex items-center gap-1")}>
            <Check className="size-3 ds-ai" /> Mutat din „Nou”
          </Seq>
        </div>
        <div className={cn(column, "hidden sm:block")}>
          <p className={label}>Vizionare</p>
          <LeadCard name="Client E" wish="Apartament 3 camere" />
        </div>
      </div>
    </>
  );
}

function WhatsappTab() {
  const chats: [string, string][] = [["Client A", "Mâine după-amiază ar fi bine."], ["Client B", "Mulțumesc, revin."], ["Client C", "Am primit oferta."]];
  const bubble = "max-w-[80%] rounded-2xl px-3 py-2 text-xs leading-relaxed";
  const incoming = cn(bubble, "bg-[color:var(--ds-bubble)]");
  return (
    <>
      <p className={heading}>WhatsApp</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-[11rem_minmax(0,1fr)]">
        <div className="hidden space-y-1.5 sm:block">
          {chats.map(([name, last], i) => (
            <div key={name} className={cn(card, "relative px-2.5 py-2")}>
              <p className="text-xs font-medium">{name}</p>
              <div className={cn(small, "truncate")}>{i === 0 ? <Seq i={7} kind="demo-on" className="truncate">{last}</Seq> : last}</div>
              {i === 0 ? <Seq i={7} kind="demo-pop" className="absolute top-2.5 right-2.5 size-2 rounded-full bg-[color:var(--ds-gold)]" /> : null}
            </div>
          ))}
        </div>
        <div className={cn(card, "flex min-h-52 flex-col gap-2 p-3")}>
          <p className={small}>Client A</p>
          <p className={incoming}>Bună ziua, mai este disponibil apartamentul?</p>
          <p className={cn(bubble, "self-end bg-[color:var(--ds-navy-card)] text-[color:var(--ds-navy-card-text)]")}>Bună ziua, da. Când ați dori să îl vedeți?</p>
          <Seq i={7} className={incoming}>Mâine după-amiază ar fi bine.</Seq>
          <Seq i={9} kind="demo-on" className={cn(small, "mt-auto")}>Mesaj nou primit acum</Seq>
        </div>
      </div>
    </>
  );
}

function PortalsTab() {
  return (
    <>
      <p className={heading}>Portaluri</p>
      <p className={small}>Apartament 2 camere, zonă centrală · se publică</p>
      <div className="mt-3 space-y-1.5">
        {DESKTOP_PORTALS.map((portal, i) => (
          <div key={portal} className={cn(card, "flex items-center justify-between px-3 py-2 text-xs")}>
            <span className="font-medium">{portal}</span>
            <div className="flex items-center gap-2">
              <Seq i={i * 3 + 2} kind="demo-on" className={small}>Publicat</Seq>
              <Seq i={i * 3 + 2} kind="demo-pop" className="grid size-5 place-items-center rounded-full bg-[color:var(--ds-cyan)] text-[color:var(--ds-cyan-ink)]">
                <Check className="size-3" />
              </Seq>
            </div>
          </div>
        ))}
      </div>
      <Seq i={DESKTOP_PORTALS.length * 3 + 1} className="mt-3 text-xs ds-ai">Publicat pe {DESKTOP_PORTALS.length} portaluri</Seq>
    </>
  );
}

/**
 * „Toată agenția, pe un singur ecran”: o fereastră de browser desenată, cu meniul lateral și
 * patru file. Ciclul, pauza și repornirea vin din `useDemoTour`, ca la telefon.
 */
export function DesktopTour() {
  const tour = useDemoTour(DESKTOP_TABS.length);
  const { index, run, pause } = tour;

  return (
    <Section id="pe-desktop" className="pb-0 sm:pb-0 lg:pb-0">
      <Container>
        <Eyebrow>Desktop</Eyebrow>
        <h2 className="mt-4 max-w-3xl text-3xl text-balance sm:text-5xl">Toată agenția, pe un singur ecran</h2>
        <p className="mt-4 max-w-2xl text-base leading-relaxed ds-text-2 sm:text-lg">Proprietăți, clienți, mesaje și portaluri, fără să schimbi programul.</p>

        <div {...tour.root} className="demo-tour mt-10">
          <ul {...pause} className="grid grid-cols-2 gap-2 lg:grid-cols-4">
            {DESKTOP_TABS.map((tab, i) => {
              const active = i === index;
              return (
                <li key={tab.id}>
                  <button
                    type="button"
                    onClick={() => tour.select(i)}
                    aria-current={active ? "true" : undefined}
                    className={cn(
                      "h-full w-full rounded-2xl border px-4 py-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                      active ? "border-[color:var(--ds-line-strong)] bg-[color:var(--ds-wash-strong)]" : "border-transparent",
                    )}
                  >
                    <span className="block text-base font-semibold">{tab.title}</span>
                    <span className="mt-1 block text-sm leading-snug ds-text-2">{tab.text}</span>
                    <TourProgress tour={tour} i={i} className="mt-3" />
                  </button>
                </li>
              );
            })}
          </ul>

          <div aria-hidden {...pause} className="mt-4 overflow-hidden rounded-[20px] border border-[color:var(--ds-line-strong)] bg-background shadow-[0_40px_90px_-50px_rgba(14,30,43,0.6)]">
            <div className={cn("flex items-center gap-3 border-b px-4 py-2.5", line)}>
              <span className="flex gap-1.5">
                {[0, 1, 2].map((dot) => (
                  <span key={dot} className="size-2.5 rounded-full bg-[color:var(--ds-line-strong)]" />
                ))}
              </span>
              <span className={cn("mx-auto w-full max-w-xs truncate rounded-md border px-3 py-1 text-center text-[11px] ds-text-3", line)}>crm.habitoo.ro</span>
            </div>
            <div className="flex">
              <div className="hidden w-44 shrink-0 bg-[color:var(--ds-navy-card)] p-3 text-[color:var(--ds-navy-card-text)] sm:block">
                <p className="px-2 text-sm font-semibold text-[color:var(--ds-gold)]">Habitoo</p>
                <div className="mt-3 space-y-1">
                  {MENU.map((item) => (
                    <p key={item.label} className={cn("flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs", item.tab === index && "bg-[color:var(--ds-gold)] text-[color:var(--ds-gold-ink)]")}>
                      <item.icon className="size-3.5" /> {item.label}
                    </p>
                  ))}
                </div>
              </div>
              <div className="relative h-[400px] min-w-0 flex-1 sm:h-[340px]">
                {DESKTOP_TABS.map((tab, i) => (
                  <div key={`${tab.id}-${run}`} className="demo-screen overflow-hidden p-4 sm:p-5" data-screen={tab.id} data-active={i === index ? "true" : "false"}>
                    {i === 0 ? <HomeTab runKey={`${run}-${index === 0}`} /> : i === 1 ? <LeadsTab /> : i === 2 ? <WhatsappTab /> : <PortalsTab />}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2">
          <ReplayButton tour={tour} />
          <p className="text-xs ds-text-3">Ecran demonstrativ, cu date fictive.</p>
        </div>
      </Container>
    </Section>
  );
}
