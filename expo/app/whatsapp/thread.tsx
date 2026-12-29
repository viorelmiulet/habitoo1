import { type Href, Redirect, useLocalSearchParams } from "expo-router";

import { formerChatRoute } from "@/lib/whatsapp";

/** A conversation is written in the WhatsApp app on the phone. An old address to one opens the lead or the contact it was about, otherwise Acasă. */
export default function ThreadScreen() {
  const params = useLocalSearchParams<{ leadId?: string; openLead?: string; contactId?: string; openContact?: string }>();
  return <Redirect href={formerChatRoute(params) as Href} />;
}
