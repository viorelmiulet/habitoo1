// @vitest-environment jsdom
import { readdirSync, readFileSync, statSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { CardGridSkeleton, DetailSkeleton, InlineLoading, KpiSkeleton, ListSkeleton, LoadingLines, RoutePending } from "./LoadingState";
import { KpiCard } from "./KpiCard";
import { SummaryCard } from "@/components/superadmin/SuperadminUi";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const read = (path: string) => readFileSync(path, "utf8");
function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = `${dir}/${name}`;
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}
const isSource = (path: string) => path.endsWith(".tsx") && !path.includes(".test.");
const crmRoutes = readdirSync("src/routes/_authenticated").filter((f) => isSource(f) && !f.startsWith("-")).map((f) => `src/routes/_authenticated/${f}`);
const crmSources = [...crmRoutes, ...walk("src/components/app").filter(isSource), ...walk("src/components/superadmin").filter(isSource)];

let root: ReturnType<typeof createRoot> | null = null;
let host: HTMLElement;
beforeEach(() => {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root?.unmount());
  document.body.innerHTML = "";
});

describe("CRM: skeleton la încărcare", () => {
  it.each([
    ["ListSkeleton", <ListSkeleton key="a" rows={2} />],
    ["CardGridSkeleton", <CardGridSkeleton key="b" count={2} />],
    ["KpiSkeleton", <KpiSkeleton key="c" count={2} />],
    ["DetailSkeleton", <DetailSkeleton key="d" />],
    ["InlineLoading", <InlineLoading key="e" label="Se încarcă pipeline-ul…" />],
    ["LoadingLines", <LoadingLines key="f" />],
    ["RoutePending", <RoutePending key="g" />],
  ] as const)("%s arată skeleton, fără spinner, cu eticheta pentru cititoare de ecran", (_name, node) => {
    act(() => root!.render(node));
    expect(host.querySelectorAll(".skeleton").length).toBeGreaterThanOrEqual(3);
    expect(host.querySelector(".animate-spin, .animate-pulse")).toBeNull();
    expect(host.querySelector('[role="status"]')!.textContent).toContain("Se încarcă");
  });

  it("listele principale folosesc un skeleton comun", () => {
    const lists: Record<string, RegExp> = {
      "app.properties.index": /<ListSkeleton[\s\S]*<CardGridSkeleton/,
      "app.contacts.index": /<ListSkeleton/,
      "app.requests.index": /<ListSkeleton/,
      "app.leads": /<CardGridSkeleton/,
      "app.developments.index": /pendingComponent:[^,]*<ListSkeleton/,
      "app.matching": /<ListSkeleton/,
      "app.comisioane": /list\.isLoading \? \(\s*<ListSkeleton/,
      "app.index": /<DetailSkeleton \/>/,
      "app.team.$id": /<DetailSkeleton \/>/,
    };
    for (const [name, pattern] of Object.entries(lists)) {
      expect(read(`src/routes/_authenticated/${name}.tsx`), name).toMatch(pattern);
    }
  });

  it("nicio pagină sau componentă CRM nu mai arată un simplu text „Se încarcă…” în locul unei liste", () => {
    // Rămân: indiciul de sub un câmp de formular și textele din butoane sau din conversația cu Habi.
    const allowed = new Set(["src/components/app/LocationPicker.tsx", "src/components/app/MarketingAgentPanel.tsx", "src/components/app/ai-bubble/AiAssistantPanel.tsx"]);
    const offenders = crmSources.filter((path) => !allowed.has(path) && /<p className="[^"]*">Se încarcă[^<{]*<\/p>/.test(read(path)));
    expect(offenders).toEqual([]);
  });

  it("paginile din CRM nu folosesc ecranul cu spinner; el rămâne doar înainte să existe cadrul aplicației", () => {
    const shell = new Set(["app.tsx", "superadmin.tsx", "abonament.tsx", "onboarding.tsx"]);
    const offenders = crmRoutes.filter((path) => !shell.has(path.split("/").pop()!) && /<ShellLoading/.test(read(path)));
    expect(offenders).toEqual([]);
    expect(read("src/router.tsx")).toContain("defaultPendingComponent: RoutePending");
  });
});

describe("CRM: cifre, butoane și ferestre", () => {
  it("cardurile de statistici numără doar cifrele simple, nu textele deja formatate", () => {
    act(() => root!.render(<><KpiCard label="Lead-uri" value={42} /><KpiCard label="Valoare" value="12.500 €" /><SummaryCard label="Active" value={7} /><SummaryCard label="Probă" value="—" /></>));
    const counted = [...host.querySelectorAll("[data-count-up]")].map((el) => el.textContent);
    expect(counted).toEqual(["42", "7"]);
    expect(host.textContent).toContain("12.500 €");
    expect(host.querySelectorAll(".lift")).toHaveLength(4);
  });

  it("butoanele „Salvează” cu stare de trimitere folosesc StatusButton", () => {
    const plain = /<Button(?:=>|[^>])*\.isPending(?:=>|[^>])*>\s*(?:Salvează[^<{]*|\{[\w.]+\.isPending \? "Se salvează…" : "Salvează[^"]*"\})\s*<\/Button>/;
    // Rămân butoanele de pe rândurile limitelor de promovări: depind de două salvări diferite.
    const allowed = new Set(["src/components/app/ImobiliarePromotionsAdminCard.tsx"]);
    expect(crmSources.filter((path) => !allowed.has(path) && plain.test(read(path)))).toEqual([]);
    expect(crmSources.filter((path) => /<StatusButton/.test(read(path))).length).toBeGreaterThanOrEqual(30);
  });

  it("dialogurile, meniurile și panourile laterale au aceeași durată și curbă, oprite la mișcare redusă", () => {
    for (const name of ["dialog", "alert-dialog", "sheet", "dropdown-menu", "popover", "select", "tooltip", "context-menu", "hover-card"]) {
      expect(read(`src/components/ui/${name}.tsx`), name).toContain("overlay-motion");
    }
    const css = read("src/styles.css");
    expect(css).toContain(".overlay-motion { animation-duration: var(--dur-fast) !important; animation-timing-function: var(--ease-out) !important; }");
    expect(css).toContain(".overlay-motion { animation: none !important; }");
    expect(css).toMatch(/\[data-app-shell\] tbody tr:hover \{ background-color: var\(--muted\); \}/);
  });
});
