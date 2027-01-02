// SA3 — the rules of the phone for the administrator's communication tools: nothing with a question leaves without
// its confirmation, a sending carries back the number of recipients the administrator saw, a second tap while the
// first is travelling sends nothing, and an article's text goes back exactly as it is. Made-up data only.
import { describe, expect, test } from "bun:test";

import { COMM_FAMILY, COMM_TOOL_NAMES, commAsk, commRequest, isCommTool } from "./comm-tools";
import { HOME_ICON_OF, homeIcon } from "./home-icons";
import { PORTAL_FAMILY, type AnyToolForm, type ToolItem, formDirty, formRequest, formStart, formValues, itemRequest, parentTitle, pressGate, targetOf, toolAsk } from "./portal-tools";
import { sampleCommSends, sampleCommTool, sampleCommToolAct } from "./sample-comm-tools";

const DRAFT = "00000000-0000-4000-8000-00000000c001";
const POST = "00000000-0000-4000-8000-00000000e001";
const LIST = "00000000-0000-4000-8000-00000000b001";
const target = (tool: string, id: string | null = null) => ({ tool: tool as never, id, agencyId: null });
const items = (tool: string, id: string) => sampleCommTool({ tool: tool as never, id }).sections.flatMap((section) => section.items);
const find = (tool: string, id: string, action: string): ToolItem => items(tool, id).find((item) => item.id === action) as ToolItem;

describe("uneltele de comunicare pe telefon", () => {
  test("ecranele au numele celor din CRM și fiecare ecran de pe Acasă are desenul lui", () => {
    expect(COMM_TOOL_NAMES.length).toBe(16);
    expect(isCommTool("newsletter-item")).toBe(true);
    expect(isCommTool("agencies")).toBe(false);
    expect(PORTAL_FAMILY.isTool("newsletter")).toBe(false);
    expect(Object.entries(COMM_FAMILY.homeKey).map(([tool, key]) => [tool, HOME_ICON_OF[key]])).toEqual([["mail", "env"], ["outreach", "cam"], ["newsletter", "meg"], ["news", "nou"], ["blog", "blo"]]);
    for (const key of Object.values(COMM_FAMILY.homeKey)) expect(homeIcon(key)?.layers.length).toBeGreaterThan(0);
    expect(targetOf({ tool: "blog-post", id: POST }, COMM_FAMILY.isTool)).toEqual({ tool: "blog-post" as never, id: POST, agencyId: null });
    expect(targetOf({ tool: "blog-post", id: POST })).toBeNull();
    expect(targetOf({ tool: "orice" }, COMM_FAMILY.isTool)).toBeNull();
    expect(parentTitle(COMM_FAMILY, "blog-post", "Un titlu lung de articol")).toBe("Blog");
    expect(parentTitle(COMM_FAMILY, "newsletter-preview", "Un subiect lung de newsletter")).toBe("Newsletter");
    expect(parentTitle(COMM_FAMILY, "ceva-nou", "Numele dat de CRM")).toBe("Numele dat de CRM");
    expect(parentTitle(COMM_FAMILY, "ceva-nou", null)).toBe("Comunicare");
    expect(parentTitle(PORTAL_FAMILY, "api-portal", "https://exemplu.invalid")).toBe("Portaluri API");
  });

  test("cererea către CRM nu poartă agenție sau siglă, iar căutarea și filtrele goale nu pleacă", () => {
    expect(commAsk(toolAsk(target("mail"), { search: "  ", filters: { folder: "trash", unread: "" } }))).toEqual({ tool: "mail", filters: { folder: "trash" } });
    expect(commAsk({ tool: "newsletter-item" as never, id: DRAFT, agencyId: "x", form: "schedule" })).toEqual({ tool: "newsletter-item", id: DRAFT, form: "schedule" });
    expect(commRequest({ tool: "blog-post" as never, id: POST, agencyId: "x", logoPath: "a/b.jpg", action: "toggle", confirmed: true })).toEqual({ tool: "blog-post", id: POST, action: "toggle", confirmed: true });
  });

  test("trimiterea unui newsletter pleacă numai după confirmare și duce înapoi numărul de destinatari văzut", () => {
    const send = find("newsletter-item", DRAFT, "send");
    expect(send.ask?.question).toBe("Trimiți către 37 de destinatari din 13 agenții?");
    expect(itemRequest(target("newsletter-item", DRAFT), send, {})).toBeNull();
    expect(itemRequest(target("newsletter-item", DRAFT), send, {}, { confirmed: false })).toBeNull();
    expect(itemRequest(target("newsletter-item", DRAFT), send, {}, { confirmed: true })).toEqual({ tool: "newsletter-item" as never, id: DRAFT, action: "send", target: "n:37", confirmed: true });
    const start = find("outreach-list", LIST, "start");
    expect(start.ask?.question).toBe("Pornești trimiterea către 40 de destinatari?");
    expect(itemRequest(target("outreach-list", LIST), start, {})).toBeNull();
    expect(itemRequest(target("outreach-list", LIST), start, {}, { confirmed: true })).toMatchObject({ action: "start", target: "n:40", confirmed: true });
    // Un rând care spune de ce nu se poate apăsa nu trimite nimic, nici confirmat.
    expect(itemRequest(target("newsletter-item", DRAFT), { ...send, refusal: "Niciun destinatar pentru alegerea făcută." }, {}, { confirmed: true })).toBeNull();
  });

  test("apăsarea dublă: cât timp prima cerere este pe drum, a doua nu pleacă", async () => {
    const gate = pressGate();
    expect([gate.enter(), gate.enter(), gate.enter()]).toEqual([true, false, false]);
    gate.leave();
    expect(gate.enter()).toBe(true);

    // Ca pe ecran: două apăsări una după alta pe „Trimite”, cu aceeași poartă.
    const press = pressGate();
    const send = find("newsletter-item", DRAFT, "send");
    const request = itemRequest(target("newsletter-item", DRAFT), send, {}, { confirmed: true });
    const tap = () => (request && press.enter() ? sampleCommToolAct(request).finally(press.leave) : null);
    const [first, second] = [tap(), tap()];
    expect(second).toBeNull();
    expect((await first)?.done).toBe(true);
    expect(sampleCommSends.newsletter).toBe(1);
    // Și dacă a doua cerere ar ajunge totuși la CRM, trimiterea este deja pornită.
    const late = request ? await sampleCommToolAct(request) : null;
    expect(late).toMatchObject({ done: false, message: "Trimiterea a pornit deja." });
    expect(sampleCommSends.newsletter).toBe(1);
    expect(items("newsletter-item", DRAFT).some((item) => item.id === "send")).toBe(false);
  });

  test("programarea are întrebarea ei: formularul nu pleacă fără răspuns", () => {
    const form = sampleCommTool({ tool: "newsletter-item" as never, id: "00000000-0000-4000-8000-00000000c003", form: "schedule" }).form as AnyToolForm | null;
    // Ciorna de exemplu a fost trimisă în testul de mai sus; formularul vine la fel pentru orice newsletter.
    expect(form?.ask?.question).toBe("Programezi pentru 37 de destinatari din 13 agenții?");
    if (!form) throw new Error("fără formular");
    const values = { ...formStart(form), day: "2027-01-15", time: "09:30" };
    expect(formDirty(form, formStart(form))).toBe(false);
    expect(formRequest(target("newsletter-item", DRAFT), form, values, null)).toBeNull();
    expect(formRequest(target("newsletter-item", DRAFT), form, values, null, true)).toEqual({ tool: "newsletter-item" as never, id: DRAFT, action: "schedule", values: { day: "2027-01-15", time: "09:30" }, confirmed: true });
  });

  test("un formular care creează ceva se poate trimite neschimbat; celelalte, numai schimbate", () => {
    const fresh = sampleCommTool({ tool: "newsletter" as never, form: "new" }).form as AnyToolForm;
    expect(formDirty(fresh, formStart(fresh))).toBe(true);
    const fields = sampleCommTool({ tool: "blog-post" as never, id: POST, form: "fields" }).form as AnyToolForm;
    expect(formDirty(fields, formStart(fields))).toBe(false);
    expect(formDirty(fields, { ...formStart(fields), title: "Alt titlu" })).toBe(true);
  });

  test("textul unui articol pleacă înapoi exact cum a venit: cu rândurile, spațiile și semnele lui", () => {
    const form = sampleCommTool({ tool: "blog-post" as never, id: POST, form: "content" }).form as AnyToolForm;
    const content = form.sections[0]?.fields[0]?.value ?? "";
    expect(content).toContain("## De ce contează fotografiile");
    expect(content).toContain("**fotografii bune**");
    expect(content).toContain("\n\n- lumină naturală\n- camere aranjate");
    expect(formValues(form, formStart(form))["content"]).toBe(content);
    const edited = `${content}\n\n  Un rând nou, cu două spații la început.  `;
    expect(formValues(form, { content: edited })["content"]).toBe(edited);
    expect(formDirty(form, { content })).toBe(false);
  });

  test("un e-mail primit ajunge pe ecran numai ca text; atașamentul respins nu se poate deschide", () => {
    const rows = items("mail-thread", "00000000-0000-4000-8000-00000000a001");
    const bodies = rows.filter((item) => item.kind === "body");
    expect(bodies.length).toBe(2);
    for (const body of bodies) expect(body.label).not.toMatch(/<[a-z!/]/i);
    expect(rows.find((item) => item.id === "images:1")?.label).toBe("2 imagini din mesaj nu sunt arătate.");
    const files = rows.filter((item) => item.id === "attachment");
    expect(itemRequest(target("mail-thread", "x"), files[0] as ToolItem, {})).toMatchObject({ action: "attachment", target: "f1" });
    expect(itemRequest(target("mail-thread", "x"), files[1] as ToolItem, {})).toBeNull();
    // Arhiva nu are nicio acțiune de trimitere.
    expect(rows.filter((item) => item.kind === "action").map((item) => item.id)).not.toContain("reply");
  });
});
