// HM2 — bula lui Habi în aplicația de telefon: mărimea și locul de pe site, când apare, ce deschide, cum urcă
// deasupra barelor de jos și unde este montată.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";

import { BUBBLE_GAP, BUBBLE_TOUR, type BubbleState, bubbleAssistantOn, bubbleBottom, bubbleOnScreen, bubbleOpens, bubbleRoom, bubbleShown, bubbleSize } from "./habi-bubble";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const site = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const ID = "00000000-0000-4000-8000-000000000123";
const ON: BubbleState = { signedIn: true, workspace: "agency", roleKnown: true, assistantOn: true, pathname: "/", keyboardUp: false, touring: false, tourAtBubble: false };

describe("bula lui Habi — mărime și loc, ca pe site", () => {
  test("70 pe 86, la 12 de marginea din dreapta sub 760; 92 și 26 de acolo, cu cifrele din foaia de stil a site-ului", () => {
    expect(bubbleSize(390)).toEqual({ width: 70, height: 86, right: 12 });
    expect(bubbleSize(759)).toEqual({ width: 70, height: 86, right: 12 });
    expect(bubbleSize(820)).toEqual({ width: 92, height: 113, right: 26 });
    const css = site("src/styles.css");
    expect(css).toContain(":root { --habi-w: 92px; --habi-right: 26px;");
    expect(css).toContain("@media (max-width: 759.98px) { :root { --habi-w: 70px; --habi-right: 12px; } }");
    expect(site("src/components/app/ai-bubble/bubble-lift.ts")).toContain(`export const BUBBLE_GAP = ${BUBBLE_GAP};`);
  });

  test("stă deasupra marginii sigure și a barei de jos, deci deasupra butonului „+”; urcă peste un rând de butoane fixe", () => {
    // Bara agenției: 60 + piciorul ei; spune înălțimea de la marginea sigură (components/app/TabBar.tsx).
    for (const inset of [0, 24, 34]) {
      const foot = Math.max(inset - 12, 22);
      const clearance = 60 + foot - inset;
      const bottom = bubbleBottom({ inset, clearance });
      // Marginea de jos a bulei este deasupra barei întregi, cu spațiul site-ului; „+” începe mai jos decât marginea barei.
      expect(bottom).toBe(60 + foot + BUBBLE_GAP);
    }
    // Un ecran fără bară: deasupra indicatorului de jos.
    expect(bubbleBottom({ inset: 34, clearance: 0 })).toBe(34 + BUBBLE_GAP);
    // Un rând de butoane fix, de 70 de puncte peste marginea sigură: bula urcă deasupra lui.
    expect(bubbleBottom({ inset: 34, clearance: 70 })).toBe(34 + 70 + BUBBLE_GAP);
    expect(bubbleBottom({ inset: -1, clearance: -5 })).toBe(BUBBLE_GAP);
    const bar = read("components/app/TabBar.tsx");
    expect(bar).toContain("useToastClearance(keyboardUp ? 0 : BAR + foot - insets.bottom)");
    // Butonul „+” este în bară pe toate platformele; `TabActionFab` nu desenează nimic peste ecran.
    expect(read("components/tab-action.tsx")).toContain("return null;");
    const bubble = read("components/app/HabiBubble.tsx");
    expect(bubble).toContain("useClaimedToastClearance()");
    expect(bubble).toContain("bubbleBottom({ inset: insets.bottom, clearance })");
  });

  test("listele lasă loc sub ultimul rând numai cât bula este pe ecran", () => {
    expect(bubbleRoom(390, false)).toBe(0);
    expect(bubbleRoom(390, true)).toBe(86 + BUBBLE_GAP + 6);
    expect(read("lib/screen.ts")).toContain("paddingBottom: space.group + habiRoom");
    expect(read("app/(tabs)/index.tsx")).toContain("24 + habiRoom");
    for (const screen of ["app/property/[id].tsx", "app/lead/[id].tsx", "app/contact/[id].tsx", "app/contracts/index.tsx", "app/notifications.tsx"]) expect([screen, read(screen).includes("+ habiRoom")]).toEqual([screen, true]);
  });
});

describe("bula lui Habi — când apare", () => {
  test("pe ecranele agenției: Acasă, o listă, o fișă", () => {
    for (const pathname of ["/", "/properties", "/leads", "/clients", `/property/${ID}`, `/lead/${ID}`, `/contact/${ID}`, "/contracts", "/calendar", "/account", "/owner-listings"])
      expect([pathname, bubbleShown({ ...ON, pathname })]).toEqual([pathname, true]);
  });

  test("nu apare în ecranul Habi, la autentificare, la alegerea lui Habi, în ferestrele deschise peste ecran și la administratorul platformei", () => {
    for (const pathname of ["/habi", "/habi/", "/sign-in", "/my-habi", "/ai-consent", "/delete-account", "/quick-add", "/new-lead", "/oauth-callback", "/google-return", "/platform/registrations", `/platform/registrations/${ID}`]) {
      expect([pathname, bubbleOnScreen(pathname)]).toEqual([pathname, false]);
      expect([pathname, bubbleShown({ ...ON, pathname })]).toEqual([pathname, false]);
    }
    // Un ecran al cărui nume doar începe la fel rămâne cu bulă.
    expect(bubbleOnScreen("/habitat")).toBe(true);
    expect(bubbleShown({ ...ON, workspace: "platform" })).toBe(false);
    expect(bubbleShown({ ...ON, signedIn: false })).toBe(false);
    expect(bubbleShown({ ...ON, roleKnown: false })).toBe(false);
  });

  test("nu apare cât tastatura este deschisă; în tur apare numai cât ghidul arată locul ei", () => {
    expect(bubbleShown({ ...ON, keyboardUp: true })).toBe(false);
    expect(bubbleShown({ ...ON, touring: true })).toBe(false);
    expect(bubbleShown({ ...ON, touring: true, tourAtBubble: true })).toBe(true);
  });

  test("asistent oprit pe agenție = fără bulă; cât serverul nu a răspuns, ultimul răspuns al contului (regula site-ului)", () => {
    expect(bubbleShown({ ...ON, assistantOn: false })).toBe(false);
    expect(bubbleAssistantOn({ answered: true, enabled: false, remembered: true })).toBe(false);
    expect(bubbleAssistantOn({ answered: true, enabled: true, remembered: false })).toBe(true);
    // Un server mai vechi nu spune nimic: nimic nu se ascunde, ca în grilă.
    expect(bubbleAssistantOn({ answered: true, enabled: undefined, remembered: null })).toBe(true);
    expect(bubbleAssistantOn({ answered: false, enabled: null, remembered: true })).toBe(true);
    expect(bubbleAssistantOn({ answered: false, enabled: null, remembered: false })).toBe(false);
    expect(bubbleAssistantOn({ answered: false, enabled: null, remembered: null })).toBe(false);
    const rule = site("src/components/app/ai-bubble/assistant-shown.ts");
    expect(rule).toContain("return input.answered ? input.enabled : input.remembered === true;");
    expect(rule).toContain('const KEY = "habitoo.habi.on.";');
    expect(read("lib/habi-bubble-store.ts")).toContain('const KEY = "habitoo.habi.on.";');
    expect(read("components/app/HabiBubble.tsx")).toContain("if (!agency || !assistantOn) return null;");
  });
});

describe("bula lui Habi — ce deschide și cum se poartă", () => {
  test("deschide ecranul /habi existent, cu Acasă, proprietatea, lead-ul sau contactul de pe ecran, ca pe site", () => {
    expect(bubbleOpens("/")).toEqual({ home: "1" });
    expect(bubbleOpens(`/property/${ID}`)).toEqual({ propertyId: ID });
    expect(bubbleOpens(`/lead/${ID}/`)).toEqual({ leadId: ID });
    expect(bubbleOpens(`/contact/${ID}`)).toEqual({ contactId: ID });
    for (const pathname of ["/properties", "/contracts", `/contracts/${ID}`, "/property/[id]", `/property/${ID}/photos`]) expect([pathname, bubbleOpens(pathname)]).toEqual([pathname, {}]);
    const bubble = read("components/app/HabiBubble.tsx");
    expect(bubble).toContain('router.push({ pathname: "/habi", params: bubbleOpens(pathname) })');
    // Aceleași chei pe care le citește ecranul Habi.
    expect(read("app/habi.tsx")).toContain("type Params = { propertyId?: string; leadId?: string; contactId?: string; home?: string; tour?: string };");
  });

  test("Habi ales de utilizator, întreg, cu salutul o singură dată; eticheta pentru cititorul de ecran poartă numele ales", () => {
    const bubble = read("components/app/HabiBubble.tsx");
    expect(bubble).toContain('<MyHabi full state={wave && !waved ? "hi" : "idle"} width={size.width} />');
    expect(bubble).toContain('accessibilityRole="button"');
    expect(bubble).toContain("accessibilityLabel={named(HABI_TEXT.ask)}");
    // Site-ul: salut o dată, apoi plutește; apăsat, se strânge la 0,95.
    const web = site("src/components/app/ai-bubble/AiAgentBubble.tsx");
    expect(web).toContain('<MyHabi state={busy ? "think" : wave ? "hi" : "idle"} />');
    expect(site("src/styles.css")).toContain(".habi-bub:active { transform: scale(.95); }");
    expect(bubble).toContain("onPressIn={() => squeeze(0.95)}");
  });

  test("cu „Reducerea mișcării” nu se strânge și nu alunecă; desenul se oprește prin regula comună", () => {
    const bubble = read("components/app/HabiBubble.tsx");
    expect(bubble).toContain("pressed.value = reduceMotion ? 1 : withTiming(to");
    expect(bubble).toContain("const glides = !reduceMotion && since.current !== null");
    expect(read("components/app/Habi.tsx")).toContain("habiMoves(useReduceMotion(), still)");
  });

  test("este montată o singură dată, sub tur, sub „Alege-ți asistentul” și sub mesajele scurte", () => {
    const layout = read("app/_layout.tsx");
    const at = (text: string) => layout.indexOf(text);
    expect(layout.split("<HabiBubble ").length).toBe(2);
    expect(at("</Stack>")).toBeLessThan(at("<HabiBubble "));
    for (const above of ["<HabiTourGate ", "<ChooseHabiGate ", "<RoleGate ", "<ToastHost />"]) expect([above, at("<HabiBubble ") < at(above)]).toEqual([above, true]);
  });

  test("turul arată locul bulei, marcat și cât bula este ascunsă", () => {
    expect(BUBBLE_TOUR).toEqual({ place: "corner", target: "habi" });
    const bubble = read("components/app/HabiBubble.tsx");
    expect(bubble).toContain("ref={tourRef(BUBBLE_TOUR.place, BUBBLE_TOUR.target)}");
    expect(bubble).toContain('tourAtBubble: tour.open && tour.view === "step" && tourTarget === tourKey');
    const layer = read("components/app/HabiTour.tsx");
    expect(layer).toContain("setTourTarget(pointedAt)");
    expect(layer).toContain("corner: overview?.assistantEnabled !== false");
    expect(layer).not.toContain("GRID_LEAD");
  });
});
