import { createFileRoute } from "@tanstack/react-router";
import { appHead } from "@/components/app/app-head";
import { PageHeader } from "@/components/app/PageHeader";
import { WhatsappInbox } from "@/components/app/whatsapp/WhatsappInbox";
import { WhatsappConnectionCard } from "@/components/app/WhatsappConnectionCard";
import { WhatsappIcon } from "@/components/icons/WhatsappIcon";
import { normalizeWhatsappPhone } from "@/lib/whatsapp/templates";

export const Route = createFileRoute("/_authenticated/app/whatsapp")({
  head: () => {
    const title = "Habitoo CRM — WhatsApp";
    const description = "Toate conversațiile tale WhatsApp cu clienții, într-un singur loc.";
    const head = appHead(title);
    return { ...head, meta: [...head.meta, { name: "description", content: description }, { property: "og:title", content: title }, { property: "og:description", content: description }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] };
  },
  validateSearch: (search: Record<string, unknown>): { numar?: string } => {
    const raw = search["numar"];
    const phone = normalizeWhatsappPhone(typeof raw === "number" ? `+${raw}` : typeof raw === "string" ? raw : null);
    return phone ? { numar: phone } : {};
  },
  component: WhatsappPage,
});

function WhatsappPage() {
  const { numar } = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <div className="space-y-4">
      <PageHeader
        title={<span className="inline-flex items-center gap-2"><WhatsappIcon className="size-6 shrink-0 text-primary" aria-hidden /> WhatsApp</span>}
        description="Conversațiile tale cu clienții, inclusiv numerele care nu sunt încă în CRM."
      />
      {/* Conectarea stă aici: fluxul cu cod QR fără conexiune, rândul cu numărul și meniul când există una. */}
      <div data-tour="whatsapp-connection"><WhatsappConnectionCard /></div>
      <div data-tour="whatsapp-inbox">
        <WhatsappInbox selected={numar ?? null} onSelect={(phone) => void navigate({ to: ".", search: phone ? { numar: phone } : {}, resetScroll: false })} />
      </div>
    </div>
  );
}
