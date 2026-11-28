import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { PortalFailureDetails } from "./PortalFailureDetails";
import { portalFailureDetail, safePortalFailureText } from "@/lib/portals/failure-detail";

describe("provider failure details on every portal card", () => {
  it("renders the provider message, exact timestamp and update operation", () => {
    const message = 'Modify error — {"internal_id":"Acest ID nu exista in baza noastra de date."}';
    const detail = portalFailureDetail({ message, occurredAt: "2026-11-28T07:39:16Z", operation: "update" });
    if (!detail) throw new Error("Expected portal failure");
    const html = renderToStaticMarkup(<PortalFailureDetails detail={detail} />);
    expect(detail.message).toBe(message);
    expect(html).toContain("Acest ID nu exista in baza noastra de date.");
    expect(html).toContain('dateTime="2026-11-28T07:39:16Z"');
    expect(html).toContain("Actualizare");
  });
  it("uses journal diagnostics for withdrawal errors with no publication error", () => {
    expect(portalFailureDetail({ latest: { success: false, errorMessage: "Delete denied", createdAt: "2026-11-28T12:00:00Z", operation: "withdraw" } })).toEqual({ message: "Delete denied", occurredAt: "2026-11-28T12:00:00Z", operation: "withdraw" });
  });
  it("does not show successful journal warnings as errors", () => {
    expect(portalFailureDetail({ latest: { success: true, errorMessage: "17 photos sent", createdAt: "2026-11-28T12:00:00Z", operation: "publish" } })).toBeNull();
  });
  it("removes tokens and keys while preserving provider text", () => {
    const text = safePortalFailureText('Rejected token=fixture-token key="fixture key" Bearer fixture-bearer');
    expect(text).toContain("Rejected");
    expect(text).not.toMatch(/fixture-token|fixture key|fixture-bearer/);
  });
});