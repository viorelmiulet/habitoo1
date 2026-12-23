import { describe, expect, it } from "vitest";
import type { CuiLookupState } from "@/components/auth/CuiLookupField";
import type { CompanyInfo } from "@/lib/company-lookup";
import {
  ACCOUNT_NEEDS_ANAF_HINT,
  SUBMIT_NEEDS_ANAF_HINT,
  canCreateAccount,
  canSubmitRegistration,
  needsManualTradeRegistry,
} from "./registration-gate";

const company = (over: Partial<CompanyInfo> = {}): CompanyInfo => ({
  cui: "18547290",
  legalName: "EXEMPLU SRL",
  tradeRegistryNumber: "J1/1/2000",
  address: null,
  postalCode: null,
  county: null,
  city: null,
  phone: null,
  status: "activa",
  vatPayer: true,
  ...over,
});
const found = (over: Partial<CompanyInfo> = {}): CuiLookupState => ({ kind: "found", company: company(over) });
const error = (reason: string): CuiLookupState => ({ kind: "error", reason, message: "x" });

// [stare, canSubmitRegistration, needsManualTradeRegistry, canCreateAccount]
const cases: [string, CuiLookupState, boolean, boolean, boolean][] = [
  ["idle", { kind: "idle" }, false, false, false],
  ["loading", { kind: "loading" }, false, false, false],
  ["found, firmă activă", found(), true, false, true],
  ["found, firmă inactivă", found({ status: "inactiva", inactiveSince: "2026-01-15" }), true, false, true],
  ["found, firmă radiată", found({ status: "radiata" }), false, false, false],
  ["found, fără număr de la Registrul Comerțului", found({ tradeRegistryNumber: null }), true, true, true],
  ["duplicate", { kind: "duplicate" }, false, false, false],
  ["error invalid", error("invalid"), false, false, false],
  ["error not_found", error("not_found"), false, false, false],
  ["error unavailable", error("unavailable"), false, false, true],
  ["error rate_limited", error("rate_limited"), false, false, true],
];

describe("regulile formularelor de înscriere", () => {
  it.each(cases)("%s", (_name, state, submit, manualRegistry, account) => {
    expect(canSubmitRegistration(state)).toBe(submit);
    expect(needsManualTradeRegistry(state)).toBe(manualRegistry);
    expect(canCreateAccount(state)).toBe(account);
  });
  it("număr gol de la Registrul Comerțului se tastează", () => {
    expect(needsManualTradeRegistry(found({ tradeRegistryNumber: "  " }))).toBe(true);
  });
  it("textele de sub butoane", () => {
    expect(SUBMIT_NEEDS_ANAF_HINT).toBe("Cererea se poate trimite după ce găsim firma la ANAF.");
    expect(ACCOUNT_NEEDS_ANAF_HINT).toBe("Contul se poate crea după ce găsim firma la ANAF.");
  });
});
