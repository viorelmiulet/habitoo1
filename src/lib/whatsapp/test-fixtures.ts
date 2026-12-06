// Notificări Meta fictive, comune testelor WhatsApp.
export const inboundPayload = {
  object: "whatsapp_business_account",
  entry: [{ id: "WABA1", changes: [{ field: "messages", value: {
    messaging_product: "whatsapp",
    metadata: { display_phone_number: "40311000000", phone_number_id: "PHONE1" },
    contacts: [{ profile: { name: "Client Test" }, wa_id: "40722111222" }],
    messages: [{ from: "40722111222", id: "wamid.IN1", timestamp: "1796540400", type: "text", text: { body: "Bună ziua, mai este disponibil?" } }],
  } }] }],
};
export const echoPayload = {
  object: "whatsapp_business_account",
  entry: [{ id: "WABA1", changes: [{ field: "smb_message_echoes", value: {
    messaging_product: "whatsapp",
    metadata: { display_phone_number: "40311000000", phone_number_id: "PHONE1" },
    message_echoes: [{ from: "40311000000", to: "40722111222", id: "wamid.OUT1", timestamp: "1796540460", type: "text", text: { body: "Da, este disponibil." } }],
  } }] }],
};
export const statusPayload = (status: string, ts: string, id = "wamid.OUT1") => ({
  object: "whatsapp_business_account",
  entry: [{ id: "WABA1", changes: [{ field: "messages", value: {
    messaging_product: "whatsapp",
    metadata: { display_phone_number: "40311000000", phone_number_id: "PHONE1" },
    statuses: [{ id, status, timestamp: ts, recipient_id: "40722111222" }],
  } }] }],
});

