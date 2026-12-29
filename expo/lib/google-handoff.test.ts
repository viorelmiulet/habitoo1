// GL2 — intrarea cu Google prin pagina Habitoo, pe telefon. Totul este inventat: secrete, coduri, sesiuni.
import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import {
  createGoogleHandoff,
  HANDOFF_NO_REQUEST,
  HANDOFF_OTHER_REQUEST,
  LINK_WAIT_MS,
  PENDING_MAX_MS,
  readReturnLink,
  type HandoffDeps,
  type Pending,
  type RedeemAnswer,
} from "./google-handoff";
import { createGoogleSignIn, GOOGLE_CANCELLED, GOOGLE_FAILED, GOOGLE_NO_AGENCY, GOOGLE_OFFLINE, type GoogleDeps } from "./google-sign-in";

const sha = (text: string) => createHash("sha256").update(text).digest("hex");
const SECRET = "5".repeat(64);
const CHALLENGE = sha(SECRET);
const PAGE = "https://crm.habitoo.ro/intrare-aplicatie";
const SCHEME = "p0ed0592c57ac4230b7c4f4a2bb5746c5";
const LINK_CODE = "L".repeat(43);
const linkUrl = (code = LINK_CODE, ref = CHALLENGE.slice(0, 16)) => `${SCHEME}://google-return?code=${code}&r=${ref}`;
const SESSION = { accessToken: "inventat.acces.token", refreshToken: "inventat-reimprospatare" };
const GOOD: RedeemAnswer = { ...SESSION, message: null, canRetry: false };
const refuse = (message: string, canRetry: boolean): RedeemAnswer => ({ accessToken: null, refreshToken: null, message, canRetry });

type World = {
  log: string[];
  stored: Pending | null;
  clock: number;
  browse: HandoffDeps["browse"];
  answer: (input: { secret: string; code: string }) => RedeemAnswer | Promise<RedeemAnswer>;
  check: GoogleDeps["check"];
  reach: GoogleDeps["reach"];
  waits: Array<() => void>;
  signedIn: boolean;
};

/** Un telefon inventat: seiful, browserul, CRM-ul și sesiunea, cu tot ce s-a întâmplat în `log`. */
function phone(over: Partial<World> = {}) {
  const world: World = {
    log: [],
    stored: null,
    clock: 1_000_000,
    browse: async () => ({ type: "link", url: linkUrl() }),
    answer: () => GOOD,
    check: async () => ({ allowed: true, message: null }),
    reach: async () => undefined,
    waits: [],
    signedIn: false,
    ...over,
  };
  const start = () => {
    const handoff = createGoogleHandoff({
      now: () => world.clock,
      newSecret: () => SECRET,
      digest: async (secret) => sha(secret),
      load: async () => world.stored,
      save: async (pending) => void (world.stored = pending),
      clear: async () => void (world.stored = null),
      pageUrl: async () => PAGE,
      browse: (url) => {
        world.log.push(`browse ${url}`);
        return world.browse(url);
      },
      redeem: async (input) => {
        world.log.push(`redeem ${input.code}`);
        expect(input.secret).toBe(world.stored?.secret ?? SECRET);
        return world.answer(input);
      },
      enter: async (session) => {
        expect(session).toEqual(SESSION);
        world.signedIn = true;
        world.log.push("enter");
      },
      wait: (ms) => {
        expect(ms).toBe(LINK_WAIT_MS);
        return new Promise<void>((resolve) => world.waits.push(resolve));
      },
    });
    const flow = createGoogleSignIn({
      reach: () => world.reach(),
      open: () => handoff.open(),
      check: () => {
        world.log.push("check");
        return world.check();
      },
      leave: async () => {
        world.signedIn = false;
        world.log.push("leave");
      },
      hold: (on) => void world.log.push(on ? "hold" : "release"),
      finish: handoff.finish,
      deliver: handoff.deliver,
      reclaim: handoff.reclaim,
    });
    return { handoff, flow };
  };
  return { world, ...start(), restart: start };
}

const redeems = (log: string[]) => log.filter((line) => line.startsWith("redeem"));
const tick = async () => {
  for (let i = 0; i < 8; i++) await Promise.resolve();
};

describe("linkul „Înapoi în aplicație”", () => {
  test("pagina primește doar amprenta secretului, iar codul din link se schimbă pe sesiune", async () => {
    const { world, flow, handoff } = phone();
    expect(await flow.run()).toEqual({ entered: true, message: null });
    expect(world.log).toEqual(["hold", `browse ${PAGE}?c=${CHALLENGE}`, `redeem ${LINK_CODE}`, "enter", "check", "release"]);
    expect(world.log.join(" ")).not.toContain(SECRET);
    expect(world.signedIn).toBe(true);
    // Secretul nu rămâne pe telefon după folosire.
    expect(world.stored).toBeNull();
    expect(handoff.hasPending()).toBe(false);
  });

  test("citește numai codul și amprenta scurtă; un link fără cod nu e luat în seamă", () => {
    expect(readReturnLink(linkUrl())).toEqual({ code: LINK_CODE, ref: CHALLENGE.slice(0, 16) });
    expect(readReturnLink(`${SCHEME}://google-return?code=a%2Db`)).toEqual({ code: "a-b", ref: null });
    expect(readReturnLink(`${SCHEME}://google-return`)).toBeNull();
    expect(readReturnLink(`${SCHEME}://google-return#code=x`)).toBeNull();
  });

  test("un link cu altă stare decât cererea pornită nu ajunge la CRM și nu lasă sesiune", async () => {
    const { world, flow } = phone({ browse: async () => ({ type: "link", url: linkUrl(LINK_CODE, "0123456789abcdef") }) });
    expect(await flow.run()).toEqual({ entered: false, message: HANDOFF_OTHER_REQUEST });
    expect(redeems(world.log)).toHaveLength(0);
    expect(world.signedIn).toBe(false);
    expect(world.log.at(-1)).toBe("release");
  });

  test("linkul sosit și la fereastră, și la ruta aplicației se schimbă o singură dată", async () => {
    let arrive: (() => void) | undefined;
    const { world, flow } = phone({ browse: () => new Promise((resolve) => (arrive = () => resolve({ type: "link", url: linkUrl() }))) });
    const running = flow.run();
    await tick();
    arrive?.();
    const fromRoute = flow.arrive({ code: LINK_CODE, ref: CHALLENGE.slice(0, 16) });
    expect(await running).toEqual({ entered: true, message: null });
    expect(await fromRoute).toEqual({ entered: true, message: null });
    expect(redeems(world.log)).toHaveLength(1);
    expect(world.log.filter((line) => line === "check")).toHaveLength(1);
  });

  test("Android anunță întâi revenirea aplicației: linkul venit imediat după termină intrarea", async () => {
    const { world, flow } = phone({ browse: async () => ({ type: "closed" }) });
    const running = flow.run();
    await tick();
    expect(world.waits).toHaveLength(1);
    const fromRoute = flow.arrive({ code: LINK_CODE, ref: null });
    world.waits[0]?.();
    expect(await running).toEqual({ entered: true, message: null });
    expect(await fromRoute).toEqual({ entered: true, message: null });
    expect(redeems(world.log)).toHaveLength(1);
  });

  test("linkul venit după ce fereastra s-a socotit închisă tot termină intrarea, o singură dată", async () => {
    const { world, flow, handoff } = phone({ browse: async () => ({ type: "closed" }) });
    const running = flow.run();
    await tick();
    world.waits[0]?.();
    expect(await running).toEqual({ entered: false, message: GOOGLE_CANCELLED });
    expect(handoff.hasPending()).toBe(true);
    expect(await flow.arrive({ code: LINK_CODE, ref: CHALLENGE.slice(0, 16) })).toEqual({ entered: true, message: null });
    expect(redeems(world.log)).toHaveLength(1);
  });
});

describe("fereastra închisă și apăsările repetate", () => {
  test("fereastra închisă fără intrare readuce ecranul normal și lasă câmpul pentru cod", async () => {
    const { world, flow, handoff } = phone({ browse: async () => ({ type: "closed" }) });
    const running = flow.run();
    await tick();
    // Câmpul pentru cod apare imediat ce s-a pornit intrarea.
    expect(handoff.hasPending()).toBe(true);
    world.waits[0]?.();
    expect(await running).toEqual({ entered: false, message: GOOGLE_CANCELLED });
    expect(world.log.at(-1)).toBe("release");
    expect(world.signedIn).toBe(false);
    expect(redeems(world.log)).toHaveLength(0);
    expect(handoff.hasPending()).toBe(true);
    // Ecranul nu e blocat: o nouă apăsare deschide din nou pagina.
    world.browse = async () => ({ type: "link", url: linkUrl() });
    expect(await flow.run()).toEqual({ entered: true, message: null });
  });

  test("două apăsări la rând deschid o singură fereastră", async () => {
    const { world, flow } = phone();
    const [first, second] = await Promise.all([flow.run(), flow.run()]);
    expect(first).toEqual({ entered: true, message: null });
    expect(second).toBe(first);
    expect(world.log.filter((line) => line.startsWith("browse"))).toHaveLength(1);
    expect(redeems(world.log)).toHaveLength(1);
  });

  test("fără internet nu se deschide nicio fereastră și nu se creează nicio cerere", async () => {
    const { world, flow, handoff } = phone({ reach: async () => Promise.reject(new TypeError("Network request failed")) });
    expect(await flow.run()).toEqual({ entered: false, message: GOOGLE_OFFLINE });
    expect(world.log).toEqual([]);
    expect(handoff.hasPending()).toBe(false);
  });
});

describe("codul scurt scris în aplicație", () => {
  test("codul bun intră, cu secretul telefonului care a pornit cererea", async () => {
    const { world, flow } = phone({ browse: async () => ({ type: "closed" }) });
    const running = flow.run();
    await tick();
    world.waits[0]?.();
    await running;
    expect(await flow.typed("abcd-efgh")).toEqual({ entered: true, message: null });
    expect(redeems(world.log)).toEqual(["redeem abcd-efgh"]);
    expect(world.stored).toBeNull();
  });

  test("codul greșit spune propoziția CRM-ului și lasă altă încercare; la blocare cererea se uită", async () => {
    const { world, flow, handoff } = phone({ stored: { secret: SECRET, startedAt: 1_000_000 } });
    await handoff.restore();
    world.answer = () => refuse("Codul nu este corect. Verifică-l și scrie-l din nou.", true);
    expect(await flow.typed("ZZZZZZZZ")).toEqual({ entered: false, message: "Codul nu este corect. Verifică-l și scrie-l din nou." });
    expect(handoff.hasPending()).toBe(true);
    world.answer = () => refuse("Prea multe încercări greșite. Apasă din nou „Continuă cu Google”.", false);
    expect((await flow.typed("ZZZZZZZZ")).message).toBe("Prea multe încercări greșite. Apasă din nou „Continuă cu Google”.");
    expect(handoff.hasPending()).toBe(false);
    expect(world.stored).toBeNull();
    expect(world.signedIn).toBe(false);
  });

  test("fără o cerere pornită de pe acest telefon, codul nu pleacă nicăieri", async () => {
    const { world, flow } = phone();
    expect(await flow.typed("ABCDEFGH")).toEqual({ entered: false, message: HANDOFF_NO_REQUEST });
    expect(redeems(world.log)).toHaveLength(0);
  });

  test("o cerere mai veche de 10 minute nu mai e folosită", async () => {
    const { world, flow, handoff } = phone({ stored: { secret: SECRET, startedAt: 1_000_000 }, clock: 1_000_000 + PENDING_MAX_MS });
    await handoff.restore();
    expect(handoff.hasPending()).toBe(false);
    expect(await flow.typed("ABCDEFGH")).toEqual({ entered: false, message: HANDOFF_NO_REQUEST });
    expect(world.stored).toBeNull();
  });
});

describe("aplicația închisă de Android între timp", () => {
  test("linkul termină intrarea cu secretul păstrat pe telefon", async () => {
    // Prima pornire: fereastra e deschisă, apoi aplicația dispare (nimic nu se mai întoarce din `browse`).
    const first = phone({ browse: () => new Promise(() => undefined) });
    void first.flow.run();
    await tick();
    expect(first.world.stored).toEqual({ secret: SECRET, startedAt: 1_000_000 });
    // A doua pornire, din link: alt proces, același seif.
    const second = phone({ stored: first.world.stored });
    await second.handoff.restore();
    expect(second.handoff.hasPending()).toBe(true);
    expect(await second.flow.arrive({ code: LINK_CODE, ref: CHALLENGE.slice(0, 16) })).toEqual({ entered: true, message: null });
    expect(second.world.log).toEqual(["hold", `redeem ${LINK_CODE}`, "enter", "check", "release"]);
    expect(second.world.stored).toBeNull();
  });

  test("și codul scurt termină intrarea după repornire", async () => {
    const { world, flow, handoff } = phone({ stored: { secret: SECRET, startedAt: 999_000 } });
    await handoff.restore();
    expect(await flow.typed("ABCD-EFGH")).toEqual({ entered: true, message: null });
    expect(world.signedIn).toBe(true);
  });
});

describe("contul fără agenție și erorile", () => {
  test("cont fără agenție: sesiunea abia primită se închide și nimic nu rămâne pe telefon", async () => {
    const { world, flow, handoff } = phone({ check: async () => ({ allowed: false, message: null }) });
    expect(await flow.run()).toEqual({ entered: false, message: GOOGLE_NO_AGENCY, otherAccount: true });
    expect(world.log.slice(-3)).toEqual(["check", "leave", "release"]);
    expect(world.signedIn).toBe(false);
    expect(world.stored).toBeNull();
    expect(handoff.hasPending()).toBe(false);
    // Alegerea altui cont: butonul pornește o cerere nouă.
    world.check = async () => ({ allowed: true, message: null });
    expect(await flow.run()).toEqual({ entered: true, message: null });
  });

  test("un server mai vechi, fără adresa paginii: mesajul obișnuit și niciun câmp pentru cod", async () => {
    const { world, flow, handoff } = phone();
    const bare = createGoogleHandoff({
      now: () => 1,
      newSecret: () => SECRET,
      digest: async (secret) => sha(secret),
      load: async () => null,
      save: async (pending) => void (world.stored = pending),
      clear: async () => void (world.stored = null),
      pageUrl: async () => undefined as unknown as string,
      browse: async () => Promise.reject(new Error("nu trebuia deschisă")),
      redeem: async () => GOOD,
      enter: async () => undefined,
      wait: async () => undefined,
    });
    const result = await bare.open();
    expect(result.error).toBeInstanceOf(Error);
    expect(bare.hasPending()).toBe(false);
    expect(world.stored).toBeNull();
    expect(handoff.hasPending()).toBe(false);
    expect(flow).toBeDefined();
  });

  test("CRM-ul nu răspunde la ridicare: nicio sesiune, mesajul obișnuit, ecranul liber", async () => {
    const { world, flow } = phone({ answer: () => Promise.reject(Object.assign(new Error("Request failed with status 500"), { name: "ApiError", status: 500 })) });
    expect(await flow.run()).toEqual({ entered: false, message: GOOGLE_FAILED });
    expect(world.signedIn).toBe(false);
    expect(world.log.at(-1)).toBe("release");
  });
});

describe("ecranul și ruta", () => {
  const root = join(import.meta.dir, "..");
  const read = (path: string) => readFileSync(join(root, path), "utf8");

  test("câmpul pentru cod stă pe ecranul de intrare cât așteaptă o cerere, niciodată în Quick view", () => {
    const screen = read("app/sign-in.tsx");
    expect(screen).toContain('const codeShown = useGooglePending() && Platform.OS !== "web";');
    expect(screen).toContain("{codeShown ? (");
    expect(screen).toContain("enterGoogleCode(code.trim())");
  });

  test("ruta linkului e deschisă și fără cont, așteaptă pornirea aplicației și iese mereu", () => {
    const layout = read("app/_layout.tsx");
    const guard = layout.indexOf("<Stack.Protected guard={!signedIn}>");
    expect(layout.indexOf('<Stack.Screen name="google-return" />')).toBeGreaterThan(layout.indexOf("</Stack.Protected>", guard));
    const route = read("app/google-return.tsx");
    expect(route).toContain("if (!ready || started.current) return;");
    expect(route).toContain(".then(leave, leave)");
    expect(read("lib/google-sign-in-phone.ts")).toContain('export const GOOGLE_RETURN_ROUTE = "google-return";');
  });

  test("butonul rămâne ascuns pe iPhone", () => {
    expect(read("lib/google-sign-in.ts")).toContain("export const GOOGLE_ON_IPHONE = false;");
  });
});
