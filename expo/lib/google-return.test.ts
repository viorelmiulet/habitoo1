// GL4: ieșirea de pe ecranul `google-return`, verificată pe stiva reală a aplicației (routerul de stivă din
// expo-router, cu aceleași ecrane și aceeași gardă ca `app/_layout.tsx`), nu numai pe funcții simulate.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import {
  RETURN_BACK,
  RETURN_FALLBACK_MS,
  RETURN_NO_ANSWER_MS,
  returnExit,
  returnLeaveNow,
  returnSkipsRedeem,
  type ReturnExit,
} from "./google-return";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const routers = require("../node_modules/expo-router/build/react-navigation/routers/index.js") as {
  StackRouter: (options: object) => {
    getStateForAction(state: NavState, action: object, config: object): { state: NavState } | null | symbol;
  };
  StackActions: { replace(name: string, params?: object): object; push(name: string, params?: object): object; popToTop(): object };
  CommonActions: { goBack(): object };
  isActionHandled(result: unknown): result is { state: NavState };
};

type NavState = { type: string; key: string; index: number; routeNames: string[]; routes: { key: string; name: string }[]; routeKeySeq: number; stale: false };

const read = (file: string) => readFileSync(join(import.meta.dir, "..", file), "utf8");

// Ecranele din `app/_layout.tsx`, pe gărzile lor.
const layout = read("app/_layout.tsx");
const names = (block: string) => [...block.matchAll(/name="([^"]+)"/g)].map((match) => match[1]);
const accountBlock = layout.slice(layout.indexOf("<Stack.Protected guard={signedIn}>"), layout.indexOf("<Stack.Protected guard={!signedIn}>"));
const ACCOUNT = names(accountBlock);
const ALWAYS = ["oauth-callback", "google-return"];
const routeNames = (signedIn: boolean) => [...(signedIn ? ACCOUNT : ["sign-in"]), ...ALWAYS];

/** Stiva aplicației: aceleași acțiuni pe care le trimit `router.back()`, `router.replace()` și garda. */
class AppStack {
  private router = routers.StackRouter({});
  state: NavState;
  signedIn: boolean;

  constructor(signedIn: boolean, first: string) {
    this.signedIn = signedIn;
    this.state = { type: "stack", key: "stack-root", index: 0, routeNames: routeNames(signedIn), routes: [{ key: `${first}-0`, name: first }], routeKeySeq: 1, stale: false };
  }

  private config() {
    return { routeNames: this.state.routeNames, routeParamList: {}, routeGetIdList: {} };
  }

  /** Întoarce `false` când stiva nu a putut trata acțiunea (ecranul rămâne pe loc). */
  private send(action: object): boolean {
    const result = this.router.getStateForAction(this.state, action, this.config());
    if (!routers.isActionHandled(result)) return false;
    this.state = result.state;
    return true;
  }

  /** `Stack.Protected` își schimbă garda: sesiunea a trecut sau a fost închisă. */
  guard(signedIn: boolean): void {
    this.signedIn = signedIn;
    this.send({ type: "ROUTE_NAMES_CHANGED", payload: { routeNames: routeNames(signedIn) } });
  }

  link(): void {
    this.send(routers.StackActions.push("google-return"));
  }
  canGoBack(): boolean {
    return this.state.index > 0;
  }
  back(): boolean {
    return this.send(routers.CommonActions.goBack());
  }
  /** `router.replace("/")` duce la `(tabs)` cu sesiune; `router.replace("/sign-in")` la `sign-in`. */
  replace(name: string): boolean {
    return this.send(routers.StackActions.replace(name));
  }
  popToTop(): boolean {
    return this.send(routers.StackActions.popToTop());
  }

  /** Ce face ecranul nou cu o ieșire (`go` din `app/google-return.tsx`). */
  go(exit: ReturnExit): boolean {
    if (exit.kind === "home") {
      if (this.canGoBack()) this.popToTop();
      return this.replace("(tabs)");
    }
    if (exit.kind === "sign-in") return this.replace("sign-in");
    if (exit.kind === "back") return this.back();
    return true;
  }

  get shown(): string[] {
    return this.state.routes.slice(0, this.state.index + 1).map((route) => route.name);
  }
}

describe("cauza: întoarcerea în cursă cu schimbarea sesiunii", () => {
  test("gardă întâi, apoi întoarcerea cerută pe stiva veche: ecranul rămâne pe loc", () => {
    const stack = new AppStack(false, "sign-in");
    stack.link();
    expect(stack.shown).toEqual(["sign-in", "google-return"]);
    // Ecranul vechi întreba stiva înainte ca garda să fie aplicată, deci primea „da”.
    const couldGoBack = stack.canGoBack();
    expect(couldGoBack).toBe(true);
    stack.guard(true);
    // `sign-in` a fost scos, dar `google-return` a rămas singur: stiva nu mai pune Acasă.
    expect(stack.shown).toEqual(["google-return"]);
    expect(stack.back()).toBe(false);
    expect(stack.shown).toEqual(["google-return"]);
  });
});

describe("ieșirea nouă, pe stiva reală", () => {
  test("intrare reușită pornită din `sign-in`: Acasă, fără `google-return` și `sign-in` în istoric", () => {
    const stack = new AppStack(false, "sign-in");
    stack.link();
    // Cât sesiunea e ținută pe loc sau răspunsul lipsește, ecranul nu pleacă.
    expect(returnExit({ entered: null, hasSession: false, held: true, canGoBack: true })).toEqual({ kind: "wait" });
    expect(returnExit({ entered: true, hasSession: true, held: true, canGoBack: true })).toEqual({ kind: "wait" });
    stack.guard(true);
    const exit = returnExit({ entered: true, hasSession: true, held: false, canGoBack: stack.canGoBack() });
    expect(exit).toEqual({ kind: "home" });
    expect(stack.go(exit)).toBe(true);
    expect(stack.shown).toEqual(["(tabs)"]);
    expect(stack.canGoBack()).toBe(false);
  });

  test("navigarea nu se face în cursă: pe stiva de dinaintea gărzii, Acasă nu există încă", () => {
    const stack = new AppStack(false, "sign-in");
    stack.link();
    expect(stack.replace("(tabs)")).toBe(false);
    // De aceea ieșirea cere și sesiune lăsată să treacă, nu numai răspunsul.
    expect(returnExit({ entered: true, hasSession: false, held: false, canGoBack: true }).kind).not.toBe("home");
  });

  test("aplicație pornită de link: Acasă ia locul ecranului", () => {
    const stack = new AppStack(false, "google-return");
    stack.guard(true);
    const exit = returnExit({ entered: true, hasSession: true, held: false, canGoBack: stack.canGoBack() });
    expect(stack.go(exit)).toBe(true);
    expect(stack.shown).toEqual(["(tabs)"]);
  });

  test("intrare nereușită: înapoi pe ecranul de intrare; pornită de link, intrarea ia locul ecranului", () => {
    const stack = new AppStack(false, "sign-in");
    stack.link();
    const exit = returnExit({ entered: false, hasSession: false, held: false, canGoBack: stack.canGoBack() });
    expect(exit).toEqual({ kind: "back" });
    expect(stack.go(exit)).toBe(true);
    expect(stack.shown).toEqual(["sign-in"]);

    const cold = new AppStack(false, "google-return");
    const coldExit = returnExit({ entered: false, hasSession: false, held: false, canGoBack: cold.canGoBack() });
    expect(coldExit).toEqual({ kind: "sign-in" });
    expect(cold.go(coldExit)).toBe(true);
    expect(cold.shown).toEqual(["sign-in"]);
  });

  test("link de două ori, cât prima încercare e în curs: amândouă ecranele ies, rămâne numai Acasă", () => {
    const stack = new AppStack(false, "sign-in");
    stack.link();
    stack.link();
    expect(stack.shown).toEqual(["sign-in", "google-return", "google-return"]);
    stack.guard(true);
    const state = { entered: true, hasSession: true, held: false };
    expect(stack.go(returnExit({ ...state, canGoBack: stack.canGoBack() }))).toBe(true);
    // Al doilea ecran pleacă și el, la același răspuns.
    expect(stack.go(returnExit({ ...state, canGoBack: stack.canGoBack() }))).toBe(true);
    expect(stack.shown).toEqual(["(tabs)"]);
  });

  test("link sosit a doua oară, după intrare: nu cere nimic serverului și se întoarce pe Acasă", () => {
    expect(returnSkipsRedeem({ hasSession: true, held: false, code: "abc" })).toBe(true);
    expect(returnSkipsRedeem({ hasSession: false, held: false, code: "abc" })).toBe(false);
    // O sesiune încă ținută pe loc aparține încercării în curs: linkul i se dă ei.
    expect(returnSkipsRedeem({ hasSession: true, held: true, code: "abc" })).toBe(false);
    expect(returnSkipsRedeem({ hasSession: false, held: false, code: null })).toBe(true);

    const stack = new AppStack(true, "(tabs)");
    stack.link();
    const exit = returnExit({ entered: false, hasSession: true, held: false, canGoBack: stack.canGoBack() });
    expect(exit).toEqual({ kind: "back" });
    expect(stack.go(exit)).toBe(true);
    expect(stack.shown).toEqual(["(tabs)"]);

    // Linkul vechi pornește aplicația de la zero, cu sesiunea păstrată: Acasă.
    const cold = new AppStack(true, "google-return");
    expect(cold.go(returnExit({ entered: false, hasSession: true, held: false, canGoBack: false }))).toBe(true);
    expect(cold.shown).toEqual(["(tabs)"]);
  });

  test("cod scurt scris de mână: garda singură duce de pe `sign-in` pe Acasă", () => {
    const stack = new AppStack(false, "sign-in");
    stack.guard(true);
    expect(stack.shown).toEqual(["(tabs)"]);
    expect(stack.canGoBack()).toBe(false);
  });

  test("răspuns întârziat: butonul „Înapoi la intrare” duce la intrare, iar răspunsul sosit după aceea nu strică nimic", () => {
    const stack = new AppStack(false, "sign-in");
    stack.link();
    const leave = returnLeaveNow({ hasSession: false, held: true, canGoBack: stack.canGoBack() });
    expect(leave).toEqual({ kind: "back" });
    expect(stack.go(leave)).toBe(true);
    expect(stack.shown).toEqual(["sign-in"]);
    // Răspunsul bun sosește după plecare: garda duce singură pe Acasă.
    stack.guard(true);
    expect(stack.shown).toEqual(["(tabs)"]);

    expect(returnLeaveNow({ hasSession: false, held: false, canGoBack: false })).toEqual({ kind: "sign-in" });
    expect(returnLeaveNow({ hasSession: true, held: false, canGoBack: false })).toEqual({ kind: "home" });
  });

  test("ecran rămas deschis după răspuns: a doua plecare, la 5 secunde, ajunge unde trebuie", () => {
    // Prima plecare a nimerit înaintea gărzii și nu a fost tratată.
    const stack = new AppStack(false, "sign-in");
    stack.link();
    expect(stack.replace("(tabs)")).toBe(false);
    stack.guard(true);
    expect(stack.go(returnExit({ entered: true, hasSession: true, held: false, canGoBack: stack.canGoBack() }))).toBe(true);
    expect(stack.shown).toEqual(["(tabs)"]);
    expect(RETURN_FALLBACK_MS).toBe(5000);
    expect(RETURN_NO_ANSWER_MS).toBe(20_000);
    expect(RETURN_BACK).toBe("Înapoi la intrare");
  });
});

describe("celelalte schimbări de sesiune se bazează numai pe gardă", () => {
  test("ieșirea din cont, din „Cont” sau de pe ecranul de rol: rămâne numai ecranul de intrare", () => {
    const stack = new AppStack(true, "(tabs)");
    stack.replace("(tabs)");
    // „Cont” deschis peste Acasă.
    (stack as unknown as { send(action: object): boolean }).send(routers.StackActions.push("account"));
    expect(stack.shown).toEqual(["(tabs)", "account"]);
    stack.guard(false);
    expect(stack.shown).toEqual(["sign-in"]);
    expect(stack.canGoBack()).toBe(false);
    // Ieșirea din cont nu navighează: închide sesiunea și lasă garda să schimbe ecranele.
    for (const file of ["app/account.tsx", "components/app/RoleGate.tsx"]) {
      const source = read(file);
      const leave = source.slice(source.indexOf("const leave = () => {"), source.indexOf("  };", source.indexOf("const leave = () => {")));
      expect(leave).toContain("leaveThisPhone()");
      expect(leave).not.toContain("router.");
    }
    expect(read("app/sign-in.tsx")).not.toMatch(/router\.(back|replace|dismiss)/);
  });
});

describe("ecranul și stiva din cod", () => {
  const screen = read("app/google-return.tsx");

  test("ecranul nu mai întreabă stiva înainte de răspuns și nu se întoarce după o intrare reușită", () => {
    expect(screen).toContain("returnExit({ entered, hasSession, held, canGoBack: router.canGoBack() })");
    expect(screen).toContain("if (entered === null || held) return;");
    expect(screen).toContain("setTimeout(leave, RETURN_FALLBACK_MS)");
    expect(screen).toContain("setTimeout(() => setSlow(true), RETURN_NO_ANSWER_MS)");
    expect(screen).not.toContain(".then(leave, leave)");
  });

  test("stiva are ecranele pe aceleași gărzi ca în test", () => {
    expect(ACCOUNT[0]).toBe("(tabs)");
    expect(layout).toMatch(/<Stack\.Protected guard=\{!signedIn\}>\s*<Stack\.Screen name="sign-in" \/>\s*<\/Stack\.Protected>/);
    const after = layout.slice(layout.indexOf("<Stack.Protected guard={!signedIn}>"));
    expect(names(after.slice(after.indexOf("</Stack.Protected>")))).toEqual(ALWAYS);
  });
});
