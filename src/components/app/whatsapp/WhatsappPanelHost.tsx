import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { closeWhatsappPanel, useWhatsappPanelRequest } from "@/lib/whatsapp/contact";
import { WhatsappConversation } from "./WhatsappConversation";

/** Panoul lateral cu conversația WhatsApp, deschis de butoanele „WhatsApp” din CRM fără a părăsi pagina. */
export function WhatsappPanelHost() {
  const req = useWhatsappPanelRequest();
  return (
    <Sheet open={!!req} onOpenChange={(v) => (v ? null : closeWhatsappPanel())}>
      <SheetContent side="right" className="flex w-full flex-col gap-3 overflow-y-auto sm:max-w-lg" data-whatsapp-panel>
        <SheetHeader>
          <SheetTitle>{req?.title ? `WhatsApp · ${req.title}` : "WhatsApp"}</SheetTitle>
          <SheetDescription>{req?.text ? "Mesajul e pregătit. Verifică-l și apasă Trimite." : "Conversația cu acest client."}</SheetDescription>
        </SheetHeader>
        {req ? <WhatsappConversation key={req.nonce} target={req.target} initialText={req.text} /> : null}
      </SheetContent>
    </Sheet>
  );
}
