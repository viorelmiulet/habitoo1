import { describe, expect, it } from "vitest";
import { KEY_REQUEST_PORTALS, buildKeyRequestEmail, type ImospotCompanyData, type KeyRequestPortalId } from "./imospot-key-request";

/** Date exclusiv fictive. Snapshotul îngheață emailurile portalurilor cu cerere de cheie. */
const company: ImospotCompanyData = {
  organizationId: "11111111-1111-4111-8111-111111111111",
  agencyName: "Agenția Test & Co",
  legalName: "Test Imobiliare SRL",
  cui: "RO123456",
  tradeRegistryNumber: "J40/1/2020",
  adminName: "Ana <Pop>",
  adminEmail: "ana@test.ro",
  adminPhone: "0700000001",
  city: "Cluj-Napoca",
};

describe("emailurile cererilor de cheie rămân neschimbate", () => {
  it.each(["imospot", "vdi", "mvaimobiliare", "vrexa"] as KeyRequestPortalId[])("%s", (portal) => {
    expect(buildKeyRequestEmail(portal, company, KEY_REQUEST_PORTALS[portal].defaults)).toMatchSnapshot();
  });
});
