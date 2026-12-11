import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import * as settingsTabs from "./settings-tabs";
import * as commissionVat from "./agency-commission-vat";
import { visibleSettingsTabs, settingsTabGroups } from "./settings-tabs";

describe("filele din Setări", () => {
  it("HS2g: agentul vede doar Profil și Acces, fără grupa Agenția", () => {
    const user = { role: "agent", isAdmin: false };
    expect(visibleSettingsTabs(user)).toEqual(["profile", "access"]);
    expect(settingsTabGroups(user)).toEqual([{ title: "Contul meu", tabs: ["profile", "access"] }]);
  });
  it("HS2g: agentul vede și AI când agenția are AI activ, fără Agenție", () => {
    expect(
      visibleSettingsTabs({ role: "agent", isAdmin: false, organization: { ai_enabled: true } }),
    ).toEqual(["profile", "access", "ai"]);
    expect(visibleSettingsTabs({ role: "agent", isAdmin: false, organization: { ai_enabled: false } })).toEqual(["profile", "access"]);
  });
  it("managerul vede fila AI doar când AI e activat pentru agenție", () => {
    expect(
      visibleSettingsTabs({ role: "agency_admin", isAdmin: true, organization: { ai_enabled: true } }),
    ).toEqual(["profile", "access", "agency", "branding", "team", "portals", "promotion", "integrations", "ai"]);
    expect(
      visibleSettingsTabs({ role: "agency_admin", isAdmin: true, organization: { ai_enabled: false } }),
    ).not.toContain("ai");
    expect(visibleSettingsTabs({ role: "agency_admin", isAdmin: true })).not.toContain("ai");
  });
  it("superadminul rămâne exceptat", () => {
    expect(visibleSettingsTabs({ role: "agency_admin", isAdmin: true, isSuperadmin: true })).toContain("ai");
  });
});

type TestUser = { role: string; isAdmin: boolean; organization: { default_commission_sale: string; default_commission_rent: string; commission_vat: string; ai_enabled: boolean } };

/** Render the actual page with inert dependencies: no auth, queries, mutations or network calls. */
function settingsPageDocument(user: TestUser, tab: string) {
  const source = readFileSync("src/routes/_authenticated/app.settings.tsx", "utf8");
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const nodeRequire = createRequire(import.meta.url);
  const { JSDOM } = nodeRequire("jsdom") as { JSDOM: new (html: string) => { window: { document: Document } } };
  const passthrough = ({ children }: { children?: React.ReactNode }) => React.createElement(React.Fragment, null, children);
  const inert = new Proxy({}, { get: () => () => null });
  const exports: Record<string, unknown> = {};
  const resolve = (name: string): unknown => {
    if (name === "react") return React;
    if (name.startsWith("react/")) return nodeRequire(name);
    if (name === "@/lib/settings-tabs") return settingsTabs;
    if (name === "@/lib/agency-commission-vat") return commissionVat;
    if (name === "@/hooks/use-session") return { useCurrentUser: () => ({ data: user }) };
    if (name === "@tanstack/react-router") return {
      createFileRoute: () => (options: { component: React.ComponentType }) => ({ options, useSearch: () => ({ tab }) }),
      useNavigate: () => () => undefined,
      Link: passthrough,
    };
    if (name === "@tanstack/react-query") return {
      useQueryClient: () => ({}), useQuery: () => ({}), useMutation: () => ({}),
    };
    if (name === "@tanstack/react-start") return { useServerFn: () => () => undefined };
    if (name === "@/lib/plans") return { PLAN_LABELS: { basic: "Basic" }, normalizePlan: () => "basic", planAgentLimitLabel: () => "" };
    if (name === "@/lib/utils") return { cn: () => "" };
    if (name === "@/components/ui/input") return { Input: ({ id, value, disabled }: { id: string; value: string; disabled: boolean }) => React.createElement("input", { id, value, disabled, readOnly: true }) };
    if (name === "@/components/ui/label") return { Label: ({ children, htmlFor }: { children?: React.ReactNode; htmlFor: string }) => React.createElement("label", { htmlFor }, children) };
    // Keep every panel mounted so a removed agent card cannot pass just by being hidden.
    if (name === "@/components/ui/tabs") return new Proxy({}, { get: () => passthrough });
    if (name === "@/components/ui/select") return {
      Select: passthrough, SelectContent: passthrough, SelectItem: () => null, SelectValue: () => null,
      SelectTrigger: ({ id }: { id: string }) => React.createElement("select", { id }),
    };
    return inert;
  };
  runInNewContext(compiled, { exports, require: resolve });
  const route = exports["Route"] as { options: { component: React.ComponentType } };
  return new JSDOM(renderToStaticMarkup(React.createElement(route.options.component))).window.document;
}

describe("HS2g: pagina Setări pe roluri", () => {
  const organization = { default_commission_sale: "2%", default_commission_rent: "50%", commission_vat: "plus_vat", ai_enabled: true };

  it("agentul nu primește cardul comisioanelor nici prin linkul vechi tab=agency", () => {
    const document = settingsPageDocument({ role: "agent", isAdmin: false, organization }, "agency");
    expect(document.querySelector('[data-settings-nav="agency"]')).toBeNull();
    expect(document.querySelector('[id*="commission"]')).toBeNull();
    expect(document.querySelectorAll("h2")).toHaveLength(1);
    expect(document.querySelector('[data-settings-nav="ai"]')).not.toBeNull();
  });

  it("administratorul păstrează Agenție și cele trei controale cu comisioanele salvate", () => {
    const document = settingsPageDocument({ role: "agency_admin", isAdmin: true, organization }, "agency");
    expect(document.querySelector('[data-settings-nav="agency"]')).not.toBeNull();
    const sale = document.querySelector<HTMLInputElement>("#default_commission_sale");
    const rent = document.querySelector<HTMLInputElement>("#default_commission_rent");
    expect(sale?.value).toBe("2%");
    expect(rent?.value).toBe("50%");
    expect(sale?.disabled).toBe(false);
    expect(rent?.disabled).toBe(false);
    expect(document.querySelector("#commission_vat")).not.toBeNull();
  });
});
