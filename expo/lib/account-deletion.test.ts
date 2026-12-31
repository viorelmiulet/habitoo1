import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { ACCOUNT_DELETION, ACCOUNT_DELETION_BODY, ACCOUNT_DELETION_SUBJECT, accountDeletionShown, accountDeletionTicket } from "./account-deletion";
import { googleButtonShown } from "./google-sign-in";

const read = (...parts: string[]) => readFileSync(join(import.meta.dir, "..", ...parts), "utf8");

test("IP1: „Șterge contul” apare în Cont pe iPhone; pe Android și în Quick view nu s-a schimbat nimic", () => {
  expect(accountDeletionShown("ios")).toBe(true);
  expect(accountDeletionShown("android")).toBe(false);
  expect(accountDeletionShown("web")).toBe(false);
  const account = read("app", "account.tsx");
  expect(account).toContain("accountDeletionShown(Platform.OS)");
  expect(account).toContain('router.push("/delete-account")');
  expect(read("app", "_layout.tsx")).toContain('<Stack.Screen name="delete-account"');
});

test("IP1: cererea de ștergere pleacă drept un singur tichet la „Cont și acces”, fără date în plus", () => {
  const ticket = accountDeletionTicket("cheie-1");
  expect(ticket).toEqual({ requestId: "cheie-1", subject: ACCOUNT_DELETION_SUBJECT, body: ACCOUNT_DELETION_BODY, category: "account_access" });
  // The CRM accepts a subject of 4+ and a message of 10+ characters.
  expect(ticket.subject.length).toBeGreaterThanOrEqual(4);
  expect(ticket.body.length).toBeGreaterThanOrEqual(10);
  expect(accountDeletionTicket("cheie-1")).toEqual(ticket);
});

test("IP1: ecranul cere o confirmare, spune că ștergerea nu se anulează și nu promite un termen", () => {
  const screen = read("app", "delete-account.tsx");
  expect(screen).toContain("setAsking(true)");
  expect(screen).toContain("lock.take()");
  expect(screen).toContain("requestId.current ??=");
  const said = [ACCOUNT_DELETION.intro, ...ACCOUNT_DELETION.points, ACCOUNT_DELETION.done].join(" ");
  expect(said).toContain("Ștergerea nu poate fi anulată.");
  expect(said).not.toMatch(/\d+\s*(de\s+)?(zile|ore)/);
  expect(said).not.toMatch(/email|telefon(ic)?\b|sună/i);
});

test("IP1: butonul Google rămâne ascuns pe iPhone", () => {
  expect(googleButtonShown("ios")).toBe(false);
  expect(googleButtonShown("android")).toBe(true);
});

test("IP1: ecranele aplicației nu trimit la Android, la Google Play sau la cumpărarea unui abonament", () => {
  const { readdirSync, statSync } = require("node:fs") as typeof import("node:fs");
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (/\.tsx$/.test(name) && !/\.test\./.test(name)) files.push(path);
    }
  };
  walk(join(import.meta.dir, "..", "app"));
  walk(join(import.meta.dir, "..", "components", "app"));
  for (const file of files) {
    // Only what a person reads: text between tags and quoted strings, not comments or platform checks.
    const shown = readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    expect({ file, hit: /Google Play|Play Store|pe Android|pentru Android|play\.google\.com/.test(shown) }).toEqual({ file, hit: false });
    expect({ file, hit: /Cumpără|Plătește|Alege (un )?plan\b|\/preturi|\/abonament/.test(shown) }).toEqual({ file, hit: false });
  }
});
