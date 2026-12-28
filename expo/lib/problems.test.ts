// MB2 — mesajele de eroare ale aplicației: propoziția în română a serverului, altfel un text scurt pe situație.
import { describe, expect, test } from "bun:test";

import { isUserSentence, PROBLEM_TEXTS, problemKind, problemText, serverSentence } from "./problems";

/** What the generated client throws: the name, the status and the parsed answer. */
const api = (status: number, body: unknown = { error: "Internal error" }) => Object.assign(new Error(`Request failed with status ${status}`), { name: "ApiError", status, body });
const TECHNICAL = /Request failed|status \d|Internal error|Invalid input|Not found|Not allowed|Already exists|Sign-in required|Failed to fetch|Network request/;

describe("fără mesaj de la server", () => {
  const cases: [number, string, string][] = [
    [401, "session", "Sesiunea a expirat. Ieși din cont și intră din nou."],
    [403, "access", "Nu ai acces la această acțiune."],
    [404, "missing", "Nu am găsit ce căutai. Poate a fost șters între timp."],
    [409, "conflict", "Datele s-au schimbat între timp. Reîncarcă și încearcă din nou."],
    [422, "invalid", "Datele trimise nu sunt valide. Verifică-le și încearcă din nou."],
    [500, "server", "Eroare la server. Încearcă din nou peste câteva momente."],
  ];
  for (const [status, kind, text] of cases) {
    test(`${status}: ${kind}`, () => {
      const error = api(status, null);
      expect(problemKind(error)).toBe(kind as never);
      expect(problemText(error, "Nu am putut salva.")).toBe(text);
    });
  }

  test("răspunsurile în engleză ale serverului nu se arată", () => {
    for (const [status, english] of [[401, "Sign-in required"], [403, "Not allowed"], [404, "Not found"], [409, "Already exists"], [400, "Invalid input"], [500, "Internal error"], [413, "Request body too large"]] as const) {
      const text = problemText(api(status, { error: english }), "Nu am putut salva.");
      expect(text).not.toMatch(TECHNICAL);
      expect(serverSentence(api(status, { error: english }))).toBeNull();
    }
    expect(problemText(api(413, { error: "Request body too large" }), "Nu am putut salva.")).toBe("Nu am putut salva.");
  });

  test("fără internet", () => {
    expect(problemText(new TypeError("Network request failed"), "Nu am putut salva.")).toBe("Fără internet. Verifică conexiunea și încearcă din nou.");
    expect(problemText(new TypeError("Failed to fetch"))).toBe(PROBLEM_TEXTS.offline);
    expect(problemKind(Object.assign(new Error("Aborted"), { name: "AbortError" }))).toBe("offline");
  });

  test("previzualizare, actualizare, limită și eroare necunoscută", () => {
    expect(problemText(Object.assign(new Error("no backend address"), { name: "BackendUnavailableError" }))).toBe(PROBLEM_TEXTS.preview);
    expect(problemText(Object.assign(new Error("unsupported"), { name: "UpdateRequiredError" }))).toBe(PROBLEM_TEXTS.update);
    expect(problemText(api(429, null))).toBe(PROBLEM_TEXTS.busy);
    expect(problemText(new Error("Cannot read properties of undefined"), "Nu am putut salva.")).toBe("Nu am putut salva.");
    expect(problemText("ceva")).toBe("Ceva nu a mers. Încearcă din nou.");
  });
});

describe("cu mesaj în română de la server", () => {
  test("mesajul serverului se arată, la orice stare", () => {
    for (const [status, sentence] of [
      [400, "Alege întâi județul."],
      [403, "Contul agenției este suspendat."],
      [404, "Anunțul nu mai este disponibil."],
      [409, "Agenția nu are o cheie API Argus salvată. Adaug-o în Setări → Integrări → Argus."],
      [422, "Pretul trebuie sa fie mai mare ca zero."],
      [429, "Cota lunară Argus a fost depășită."],
      [424, "Argus nu a putut fi contactat. Încearcă din nou."],
    ] as const) {
      expect(problemText(api(status, { error: sentence }), "Nu am putut salva.")).toBe(sentence);
    }
  });

  test("textul tehnic nu trece drept mesaj", () => {
    for (const text of [
      "Request failed with status 500",
      'duplicate key value violates unique constraint "leads_pkey"',
      "TypeError: Cannot read properties of undefined (reading 'id')",
      "JWT expired",
      "Argus a respins cererea (HTTP 500).",
      "https://example.com/eroare",
      '{"code":"PGRST116"}',
      "",
    ]) {
      expect(isUserSentence(text)).toBe(false);
    }
    expect(serverSentence(api(400, { error: 42 }))).toBeNull();
    expect(serverSentence(api(400, "Eroare"))).toBeNull();
    expect(serverSentence(new Error("Nu e de la server."))).toBeNull();
  });
});
