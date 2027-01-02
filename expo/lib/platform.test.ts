import { describe, expect, test } from "bun:test";

import { HOME_ICON_OF, HOME_ICONS, homeIcon } from "./home-icons";
import { PLATFORM_BAR, PLATFORM_GROUPS, PLATFORM_HELLO, PLATFORM_NAME, PLATFORM_PLUS, platformFigures, platformNoticeRoute, type PlatformSubscriptionRow, reasonMissing, shownSubscriptions } from "./platform";
import { samplePlatformHome, samplePlatformProfile, samplePlatformRegistration, samplePlatformRegistrationDecide, samplePlatformRegistrations, samplePlatformSubscriptionDecide, samplePlatformSubscriptions } from "./sample-platform";

const ID = "33333333-3333-4333-8333-333333333333";

describe("Acasă de administrator, ca în model", () => {
  test("salutul, grupurile, ordinea și denumirile sunt cele din model", () => {
    expect([PLATFORM_HELLO, PLATFORM_NAME]).toEqual(["Administrare", "Platforma Habitoo"]);
    expect(PLATFORM_GROUPS.map((group) => [group.title, group.items.map((item) => item.label)])).toEqual([
      ["Agenții", ["Cereri de înscriere", "Cereri abonament", "Agenții", "Stare agenții", "Utilizatori", "Cereri ștergere", "Tichete"]],
      ["Portaluri", ["Activări portaluri", "Portaluri", "Portaluri cu feed", "Portaluri API", "Setări portaluri", "Jurnal portaluri", "Importuri IMMOFLUX"]],
      ["Comunicare", ["Email", "Campanii email", "Newsletter", "Reclame", "Blog", "Noutăți", "Tarife calculator", "Muzică video"]],
      ["Sistem", ["Statistici", "Funcții AI", "Nomenclator localități", "Date de test", "Jurnal audit", "Elemente șterse"]],
      ["Cont", ["Setări notificări", "Mai mult în browser"]],
    ]);
  });

  test("fiecare funcție are desenul ei: cele din model și, din SA1, cele din meniul site-ului", () => {
    const keys = PLATFORM_GROUPS.flatMap((group) => group.items.map((item) => item.key));
    expect(keys.map((key) => HOME_ICON_OF[key])).toEqual(["inb", "abo", "age", "rap", "usr", "cos", "tic", "por", "plg", "fee", "api", "sli", "jur", "col", "env", "cam", "meg", "rec", "blo", "nou", "com", "muz", "rap", "habi", "pin", "eps", "sca", "cos", "bel", "web"]);
    for (const key of keys) expect(homeIcon(key)?.layers.length).toBeGreaterThan(0);
    expect([HOME_ICONS.inb.c1, HOME_ICONS.inb.c2]).toEqual(["#ff9f5a", "#dd5a12"]);
    expect([HOME_ICONS.abo.c1, HOME_ICONS.abo.c2]).toEqual(["#f2c464", "#a86f14"]);
    expect([HOME_ICONS.por.c1, HOME_ICONS.por.c2]).toEqual(["#4fd1a5", "#0d8a62"]);
    expect([HOME_ICONS.web.c1, HOME_ICONS.web.c2]).toEqual(["#8fd0c4", "#2f7d72"]);
    // Traseele sunt ale modelului, neschimbate.
    expect(HOME_ICONS.inb.layers.map((layer) => [layer.motion, layer.shapes[0]?.d])).toEqual([
      ["up", "M10.500 2h3v6H17l-5 5.500L7 8h3.500z"],
      [null, "M2 13h5.500a4.500 4.500 0 0 0 9 0H22v6a2.500 2.500 0 0 1-2.500 2.500h-15A2.500 2.500 0 0 1 2 19z"],
    ]);
    expect(HOME_ICONS.abo.layers[0]).toMatchObject({ motion: "up", shapes: [{ d: "m2 6 5.500 5L12 3l4.500 8L22 6l-2 11H4z" }] });
    expect(HOME_ICONS.por.layers[1]).toMatchObject({ motion: "draw", shapes: [{ paint: "sa", d: "M2.500 12h19M12 2c-6 6-6 14 0 20 6-6 6-14 0-20z" }] });
    expect(HOME_ICONS.web.layers[1]).toMatchObject({ motion: "r", shapes: [{ paint: "sa", d: "m10 17.500 5-5m-4 0h4v4" }] });
  });

  test("fiecare funcție are ecran pe telefon; doar „Mai mult în browser” deschide site-ul și o spune", () => {
    const items = PLATFORM_GROUPS.flatMap((group) => group.items);
    expect(items.filter((item) => "link" in item.target).map((item) => item.label)).toEqual(["Mai mult în browser"]);
    expect(items.find((item) => item.label === "Mai mult în browser")).toMatchObject({ target: { link: "web" }, name: "Mai mult în browser, se deschide în browser" });
    expect(items.filter((item) => "screen" in item.target).map((item) => [item.label, "screen" in item.target ? item.target.screen : null])).toEqual([
      ["Cereri de înscriere", "/platform/registrations"],
      ["Cereri abonament", "/platform/subscriptions"],
      ["Agenții", "/platform/agencies"],
      ["Stare agenții", "/platform/states"],
      ["Utilizatori", "/platform/users"],
      ["Cereri ștergere", "/platform/system-tools/deletion-requests"],
      ["Tichete", "/platform/tickets"],
      ["Activări portaluri", "/platform/portals"],
      ["Portaluri", "/platform/portal-tools/agencies"],
      ["Portaluri cu feed", "/platform/portal-tools/feed"],
      ["Portaluri API", "/platform/portal-tools/api"],
      ["Setări portaluri", "/platform/portal-tools/settings"],
      ["Jurnal portaluri", "/platform/portal-tools/logs"],
      ["Importuri IMMOFLUX", "/platform/portal-tools/immoflux"],
      ["Email", "/platform/comm-tools/mail"],
      ["Campanii email", "/platform/comm-tools/outreach"],
      ["Newsletter", "/platform/comm-tools/newsletter"],
      ["Reclame", "/platform/system-tools/ads"],
      ["Blog", "/platform/comm-tools/blog"],
      ["Noutăți", "/platform/comm-tools/news"],
      ["Tarife calculator", "/platform/system-tools/calculator"],
      ["Muzică video", "/platform/system-tools/music"],
      ["Statistici", "/platform/stats"],
      ["Funcții AI", "/platform/system-tools/ai"],
      ["Nomenclator localități", "/platform/system-tools/nomenclature"],
      ["Date de test", "/platform/qa"],
      ["Jurnal audit", "/platform/audit"],
      ["Elemente șterse", "/platform/deleted"],
      ["Setări notificări", "/notification-settings"],
    ]);
    // Un ecran al aplicației nu se anunță ca pagină de browser.
    for (const item of items.filter((i) => "screen" in i.target)) expect(item.name).toBe(item.label);
  });

  test("bara de jos: Acasă, Agenții, „+”, Tichete, Utilizatori, fiecare un ecran; „+” deschide cererile de înscriere", () => {
    expect(PLATFORM_BAR.map((item) => [item.title, item.screen])).toEqual([["Acasă", null], ["Agenții", "/platform/agencies"], ["Tichete", "/platform/tickets"], ["Utilizatori", "/platform/users"]]);
    expect(PLATFORM_PLUS).toEqual({ title: "Cereri de înscriere", screen: "/platform/registrations" });
  });

  test("cele trei cifre, în ordinea modelului; fără răspuns sau la eroare arată „–”, nu zero", () => {
    expect(platformFigures({ registrations: 3, subscriptions: 2, tickets: 5 }).map((f) => [f.value, f.label])).toEqual([["3", "înscrieri"], ["2", "abonamente"], ["5", "tichete"]]);
    expect(platformFigures(null).map((f) => f.value)).toEqual(["–", "–", "–"]);
    expect(platformFigures({ registrations: null, subscriptions: 0, tickets: Number.NaN }).map((f) => f.value)).toEqual(["–", "0", "–"]);
    const [registrations, subscriptions, tickets] = platformFigures({ registrations: 3, subscriptions: 2, tickets: 5 });
    expect(registrations?.target).toEqual({ screen: "/platform/registrations" });
    expect(subscriptions?.target).toEqual({ screen: "/platform/subscriptions" });
    expect(tickets?.target).toEqual({ screen: "/platform/tickets" });
    expect(platformFigures(null)[0]?.said).toBe("Număr necunoscut cereri de înscriere. Deschide Cereri de înscriere");
  });
});

describe("notificarea de administrator", () => {
  test("deschide cererea ei doar pentru un cont pe care serverul l-a numit administrator de platformă", () => {
    const subscription = { platform: { kind: "subscription", id: ID } };
    expect(platformNoticeRoute(subscription, true)).toEqual({ pathname: "/platform/subscriptions", params: { focus: ID } });
    expect(platformNoticeRoute({ platform: { kind: "subscription", id: null } }, true)).toBe("/platform/subscriptions");
    expect(platformNoticeRoute({ platform: { kind: "registration", id: null } }, true)).toBe("/platform/registrations");
    for (const role of [false, null, undefined]) expect(platformNoticeRoute(subscription, role)).toBeNull();
  });

  test("server vechi sau alt fel de notificare: rămâne cum era (se deschide pe site)", () => {
    expect(platformNoticeRoute({}, true)).toBeNull();
    expect(platformNoticeRoute({ platform: null }, true)).toBeNull();
    // Un fel de cerere pe care această versiune nu îl cunoaște.
    expect(platformNoticeRoute({ platform: { kind: "__unknown__", id: ID } }, true)).toBeNull();
  });
});

describe("cererile pe telefon", () => {
  const row = (id: string, pending: boolean) => ({ id, pending }) as PlatformSubscriptionRow;

  test("filtrul „În așteptare” păstrează cererea deschisă dintr-o notificare și pe cea abia rezolvată", () => {
    const rows = [row("a", true), row("b", false), row("c", false)];
    expect(shownSubscriptions(rows, "pending").map((r) => r.id)).toEqual(["a"]);
    expect(shownSubscriptions(rows, "pending", ["c", null]).map((r) => r.id)).toEqual(["a", "c"]);
    // Cea abia rezolvată pe acest ecran rămâne și ea, ca rezultatul să poată fi citit.
    expect(shownSubscriptions(rows, "pending", ["b", "c"]).map((r) => r.id)).toEqual(["a", "b", "c"]);
    expect(shownSubscriptions(rows, "all").map((r) => r.id)).toEqual(["a", "b", "c"]);
  });

  test("respingerea cu motiv obligatoriu nu pleacă fără motiv", () => {
    expect(reasonMissing({ reasonRequired: true }, "  ")).toBe(true);
    expect(reasonMissing({ reasonRequired: true }, "Plata lipsește")).toBe(false);
    expect(reasonMissing({ reasonRequired: false }, "")).toBe(false);
    expect(reasonMissing(null, "")).toBe(false);
  });

  test("datele de probă: aprobarea dublă nu schimbă nimic a doua oară și o spune", () => {
    expect(samplePlatformProfile).toMatchObject({ isPlatformAdmin: true, hasAgency: true });
    const before = samplePlatformHome();
    const first = samplePlatformRegistrations().requests[0];
    if (!first) throw new Error("fără cereri de probă");
    expect(samplePlatformRegistrationDecide(first.id, "approve", "")).toMatchObject({ done: true });
    const again = samplePlatformRegistrationDecide(first.id, "approve", "");
    expect(again.done).toBe(false);
    expect(again.message).toContain("deja aprobată");
    expect(samplePlatformRegistration(first.id).approve).toBeNull();
    expect(samplePlatformHome().registrations).toBe((before.registrations ?? 0) - 1);

    const waiting = samplePlatformSubscriptions().requests.find((r) => r.pending);
    if (!waiting) throw new Error("fără cereri de abonament de probă");
    expect(samplePlatformSubscriptionDecide(waiting.id, "reject", "Plata lipsește")).toMatchObject({ done: true, request: { pending: false, resolved: "Respins pe 29 dec. 2026. Motiv: Plata lipsește" } });
    expect(samplePlatformSubscriptionDecide(waiting.id, "approve", "")).toMatchObject({ done: false });
  });
});
