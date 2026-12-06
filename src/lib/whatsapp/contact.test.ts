import { describe, expect, it, vi } from "vitest";
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {} }));
import { whatsappTargetFor } from "./contact";
import { resolveTargetPhones } from "./messaging.server";

describe("ținta conversației WhatsApp", () => {
  it("fișa are prioritate față de număr", () => {
    expect(whatsappTargetFor({ contactId: "c1", leadId: "l1", phone: "0722111222" })).toEqual({ contactId: "c1" });
    expect(whatsappTargetFor({ leadId: "l1", phone: "0722111222" })).toEqual({ leadId: "l1" });
  });
  it("fără fișă se deschide după numărul normalizat; număr invalid = fără conversație", () => {
    expect(whatsappTargetFor({ phone: "0722 111 222" })).toEqual({ phone: "+40722111222" });
    expect(whatsappTargetFor({ phone: "123" })).toBeNull();
    expect(whatsappTargetFor({})).toBeNull();
  });
  it("pe server, ținta după număr nu citește nicio fișă", async () => {
    const from = vi.fn();
    expect(await resolveTargetPhones({ from } as never, { phone: "0722 111 222" })).toEqual({ contactId: null, phones: ["+40722111222"] });
    expect(await resolveTargetPhones({ from } as never, { phone: "12" })).toEqual({ contactId: null, phones: [] });
    expect(from).not.toHaveBeenCalled();
  });
});
