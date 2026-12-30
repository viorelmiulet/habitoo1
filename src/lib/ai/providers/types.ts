import { AiCreditsExhaustedError } from "@/lib/ai/credits/credits";
/**
 * Abstracția de provider AI.
 *
 * Gateway-ul cunoaște doar `AIProvider`. Gemini este prima implementare;
 * OpenAI sau Anthropic se pot adăuga ulterior implementând aceeași interfață,
 * fără să atingem tool-urile, contextul sau componentele CRM.
 */

/** Atașament trimis modelului (imagine sau PDF), doar în memorie. */
export type AiProviderAttachment = { mimeType: string; base64: string; detail?: "auto" | "low" | "high" };

export type AiProviderMessage =
  | { role: "user"; content: string; attachments?: AiProviderAttachment[] }
  | { role: "assistant"; content: string; rawContent?: Record<string, unknown>[] }
  | {
      role: "assistant_tool_call";
      toolName: string;
      arguments: Record<string, unknown>;
      /**
       * Semnătura de raționament emisă de provider pentru acest apel. Gemini 3
       * o cere înapoi la turul următor, altfel refuză cererea (400).
       */
      signature?: string | null;
      callId?: string;
      /**
       * Apelul a venit în același răspuns al modelului cu cel dinaintea lui (apeluri în paralel). Gemini 3 semnează
       * numai primul apel al unui răspuns și le cere pe toate în același tur, altfel refuză cererea (400).
       */
      sameTurn?: boolean;
    }
  | { role: "tool_result"; toolName: string; content: string; callId?: string };

export type AiToolDeclaration = {
  name: string;
  description: string;
  /** JSON Schema al parametrilor (obiect, proprietăți simple). */
  parameters: Record<string, unknown>;
};

export type AiGroundingSource = { uri: string; title: string };
export type AiGroundingSupport = {
  startIndex: number | null;
  endIndex: number | null;
  text: string;
  sourceIndices: number[];
};
export type AiGroundingMetadata = { sources: AiGroundingSource[]; supports: AiGroundingSupport[] };

export type AiGenerateRequest = {
  /** Activează instrumentul Google Search numai pentru cererea curentă. */
  googleSearch?: boolean;
  /** Instrucțiunile de sistem: reguli, niciodată date CRM. */
  system: string;
  messages: AiProviderMessage[];
  tools: AiToolDeclaration[];
  maxOutputTokens?: number;
  /** Per-call controls; other AI features retain their existing defaults. */
  signal?: AbortSignal;
  timeoutMs?: number;
  retry503?: boolean;
  thinkingLevel?: "low" | "medium" | "high";
  /** Detaliul la care modelul citește imaginile cererii; lipsă = implicitul providerului (mare la Gemini 3). */
  mediaResolution?: "low" | "medium" | "high";
  /** `none` = modelul răspunde în text, fără să mai ceară instrumente (răspunsul de final). */
  toolChoice?: "none";
  /**
   * Textul răspunsului, pe măsură ce vine de la provider. Un provider care nu poate transmite pe bucăți îl ignoră:
   * rezultatul întors rămâne același, cu textul întreg.
   */
  onText?: (delta: string) => void;
  /**
   * MU1 — răspuns constrâns la o schemă JSON, acolo unde furnizorul o poate impune (Muse: `response_format`).
   * Un furnizor care nu o cunoaște o ignoră; apelantul verifică oricum JSON-ul primit.
   */
  responseSchema?: { name: string; schema: Record<string, unknown> };
  /** MU1 — cererea poartă date de contract sau de act: rămâne pe Gemini (`contract-rule.ts`). */
  contractData?: boolean;
};

export type AiGenerateResult = {
  text: string;
  toolCalls: {
    name: string;
    arguments: Record<string, unknown>;
    /** Semnătura de raționament a providerului, retrimisă la turul următor. */
    signature?: string | null;
    id?: string;
  }[];
  inputTokens: number | null;
  outputTokens: number | null;
  /** Tokenii de gândire, raportați separat de provider (nu intră în `outputTokens`). Lipsă = neraportat. */
  thinkingTokens?: number | null;
  /** Câți tokeni din cerere au venit din memoria providerului (prefixul neschimbat). Lipsă = neraportat. */
  cachedTokens?: number | null;
  /** Surse și susțineri Google Search, numai când grounding-ul este cerut. */
  grounding?: AiGroundingMetadata;
  /** Răspunsul s-a oprit la limita de lungime: textul este incomplet. */
  truncated?: boolean;
  /** Unmodified provider blocks, held in memory only for tool continuation. */
  rawAssistantContent?: Record<string, unknown>[];
};

export type AIProvider = {
  /** false = modelul nu acceptă imagini (apelantul trimite doar text). Implicit: acceptă. */
  supportsImages?: boolean;
  /** Identificator scurt salvat în usage și audit. */
  readonly id: string;
  readonly model: string;
  readonly supportsTools: boolean;
  readonly fallback?: AIProvider;
  generate(request: AiGenerateRequest): Promise<AiGenerateResult>;
};

/** Eroare de provider. Detaliile tehnice rămân în logurile serverului. */
export class AiProviderError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    readonly retryable = false,
  ) {
    super(message);
    this.name = "AiProviderError";
  }
}

/**
 * MU1 — cererea nu are voie sau nu poate fi servită de furnizorul ales (date de contract, căutare Google, fișier
 * neacceptat). Nimic nu a plecat la furnizor; `withAiProviderFallback` reia întrebarea de la capăt pe Gemini,
 * exact ca la un model indisponibil (404), fără reîncercări pe același furnizor.
 */
export class AiProviderRerouteError extends AiProviderError {
  constructor(readonly reason: string) {
    super("Cererea se reia pe Gemini.", 404, false);
    this.name = "AiProviderRerouteError";
  }
}

/**
 * MU3 — Meta a refuzat cheia sau s-a terminat creditul (401, 402, 403) cu Muse pornit. Nu ține de cerere, deci
 * `withAiProviderFallback` o reia o singură dată pe Gemini, ca la o eroare trecătoare; pe Muse nu se reîncearcă.
 * Aceleași coduri venite de la alt furnizor rămân erori obișnuite.
 */
export class AiProviderRefusedError extends AiProviderError {
  constructor(status: number) {
    super(`Providerul AI a răspuns cu ${status}.`, status, false);
    this.name = "AiProviderRefusedError";
  }
}

/** Utilizatorul a oprit răspunsul. Nu este o eroare de provider: nu se reîncearcă și nu trece la modelul de rezervă. */
export class AiStoppedError extends Error {
  constructor() {
    super("Răspunsul a fost oprit de utilizator.");
    this.name = "AiStoppedError";
  }
}

/** Traduce orice eroare de provider într-un mesaj sigur pentru interfață. */
export function safeAiProviderMessage(error: unknown): string {
  if (error instanceof AiCreditsExhaustedError) return error.message;
  if (error instanceof AiProviderError) {
    if (error.status === 401 || error.status === 403) {
      return "AI nu este configurat corect. Contactează administratorul platformei.";
    }
    if (error.status === 429) {
      return "Serviciul AI este momentan aglomerat. Încearcă din nou în câteva minute.";
    }
    if (error.status === 504) return "Serviciul AI nu a răspuns în timp util. Încearcă din nou.";
    if (error.retryable) return "Serviciul AI este temporar indisponibil. Încearcă din nou.";
    return "Serviciul AI nu a putut genera un răspuns.";
  }
  return "Serviciul AI nu a putut genera un răspuns.";
}
