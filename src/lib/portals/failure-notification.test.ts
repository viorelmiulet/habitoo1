import { describe, expect, it, vi } from "vitest";
import { notifyPortalFailure } from "./failure-notification.server";
import { homezzCallbackDeps } from "./homezz/callback.server";
import { notifyVrexaRejection } from "./vrexa/status.server";

describe("portal failure notification boundary", () => {
  it("HomeZZ moderation uses the same transactional alert, not a suppressed legacy insert", async () => {
    const rpc = vi.fn(async () => ({ error: null }));
    const deps = await homezzCallbackDeps({ rpc });
    await deps.notify({ organizationId: "org", propertyId: "prop", eventId: "event", title: "Refuzat", body: "Fotografii necorespunzătoare." });
    expect(rpc).toHaveBeenCalledExactlyOnceWith("record_portal_alert", expect.objectContaining({ _portal: "homezz", _message: "Fotografii necorespunzătoare.", _code: "MODERATION_REJECTED" }));
  });
  it("Vrexa passes the actual rejection reason to the common mechanism", async () => {
    const rpc = vi.fn(async () => ({ error: null }));
    const offer = { rejection_reason: "Fotografia 11 conține o față umană vizibilă…" } as Parameters<typeof notifyVrexaRejection>[3];
    await notifyVrexaRejection({ rpc }, "org", "prop", offer);
    expect(rpc).toHaveBeenCalledExactlyOnceWith("record_portal_alert", expect.objectContaining({ _portal: "vrexa", _message: offer.rejection_reason, _code: "MODERATION_REJECTED" }));
  });
  it("redacts credentials before sending diagnostics to the database", async () => {
    const rpc = vi.fn(async () => ({ error: null }));
    const admin = { rpc } as unknown as Parameters<typeof notifyPortalFailure>[0];
    await notifyPortalFailure(admin, { organizationId: "org", propertyId: "prop", portalKey: "homezz", portalName: "HomeZZ", error: "Rejected token=fixture-secret" });
    expect(rpc).toHaveBeenCalledExactlyOnceWith("record_portal_alert", expect.objectContaining({ _message: "Rejected token=[redacted]" }));
  });
  it("delegates the agency, property and failure to the existing transactional alert", async () => {
    const rpc = vi.fn(async () => ({ error: null }));
    const admin = { rpc } as unknown as Parameters<typeof notifyPortalFailure>[0];
    await notifyPortalFailure(admin, { organizationId: "org1", propertyId: "p1", portalKey: "storia", portalName: "Storia", error: "HTTP 401", code: "AUTH_ERROR", httpStatus: 401 });
    expect(rpc).toHaveBeenCalledExactlyOnceWith("record_portal_alert", {
      _org: "org1", _property: "p1", _portal: "storia", _operation: "publish", _success: false,
      _message: "HTTP 401", _code: "AUTH_ERROR", _http: 401, _name: "Storia",
    });
  });

  it("preserves explicit operation and nullable diagnostics", async () => {
    const rpc = vi.fn(async () => ({ error: null }));
    const admin = { rpc } as unknown as Parameters<typeof notifyPortalFailure>[0];
    await notifyPortalFailure(admin, { organizationId: "org2", propertyId: "p2", portalKey: "storia", portalName: "Storia", error: "failure", operation: "update" });
    expect(rpc).toHaveBeenCalledExactlyOnceWith("record_portal_alert", { _org: "org2", _property: "p2", _portal: "storia", _name: "Storia", _operation: "update", _success: false, _message: "failure" });
  });

  it("does not silently discard a failed alert", async () => {
    const error = new Error("alert failed");
    const admin = { rpc: vi.fn(async () => ({ error })) } as unknown as Parameters<typeof notifyPortalFailure>[0];
    await expect(notifyPortalFailure(admin, { organizationId: "org1", propertyId: "p1", portalKey: "storia", portalName: "Storia", error: "failure" })).rejects.toBe(error);
  });
});