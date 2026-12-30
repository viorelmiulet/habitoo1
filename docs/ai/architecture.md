# Habitoo AI — arhitectură (Stage 11: agent, workflow, tracing)

Acest document descrie implementarea REALĂ a fundației AI din `src/lib/ai/`.
Nu descrie funcționalități planificate; ce nu apare aici nu există în cod.

## 1. Decizii arhitecturale

| Decizie | Stare |
| --- | --- |
| Runtime de agent / tool-uri | Mastra (`@mastra/core`), rulat server-side în procesul aplicației |
| Provider AI inițial | Google Gemini (`GEMINI_API_KEY`, model implicit `gemini-3.6-flash`, override prin `GEMINI_MODEL`) |
| Buget răspuns | `maxOutputTokens = 2048`, `thinkingLevel = "low"` — modelele Gemini 3 consumă tokeni de raționament din același buget; `gemini-2.5-flash` a fost retras pentru cheile noi |
| Providere viitoare | OpenAI, Anthropic — se adaugă implementând `AIProvider`, fără a atinge tool-urile sau UI-ul |
| Lovable AI | NU este runtime pentru utilizatorii Habitoo; este doar mediul de dezvoltare |
| Cost | fără serviciu cloud plătit suplimentar; Mastra rulează self-hosted, în workerul aplicației |

Modulul ACP folosește în continuare propriul provider (`src/lib/acp/ai/`) și nu
este afectat de acest layer.

## 2. Straturi

```
src/lib/ai/
  gateway/      types.ts (contractul AIResponse), gateway.server.ts (fluxul complet)
  providers/    types.ts (interfața AIProvider), gemini.server.ts, gemini.parse.ts, registry.server.ts
  tools/        registry.ts (definiții), executors.server.ts (interogări), mastra.server.ts (runtime)
  context/      builder.ts (funcție pură, listă albă de câmpuri)
  prompts/      system.ts (SYSTEM + SECURITY RULES + TOOL DEFINITIONS / CRM CONTEXT + USER REQUEST)
  security/     permissions.ts, injection.ts, audit.ts
  usage/        limits.ts, tracking.server.ts
  agent/        coordinator.server.ts (Habitoo AI Coordinator)
  workflows/    diagnostic.ts (pași puri), runtime.server.ts (persistență, suspend/resume)
  reliability/  retry.ts (clasificare erori + reîncercare doar tranzitorie)
  tracing/      trace.ts (AiTracer), trace.server.ts (scriere evenimente)
  memory/       conversation.server.ts (memorie de conversație pe termen scurt)
  scraping/     types.ts (interfață pentru viitor; niciun provider activ)
  tests/        provider, security, cost-control, retry, workflow, tracing, coordinator
  ai.functions.ts  server functions apelate de interfață
  ai-client.ts     singurul import permis din UI
```

Interfața nu apelează niciodată providerul: `src/routes/_authenticated/app.ai.tsx`
și `src/components/app/ai/AiSettingsCard.tsx` folosesc exclusiv server functions.
Cheia providerului trăiește doar în variabilele de mediu ale serverului și nu
apare în răspunsuri, în UI, în audit sau în loguri.

## 3. Fluxul unei cereri (AI Gateway)

`sendAiMessage` (server function, middleware `requireActiveOrgAuth`) →
`runAiChat` din `gateway/gateway.server.ts`:

1. **Actor** — `resolveActor` citește agenția din `profiles` și rolul din
   `user_roles`. Clientul nu poate trimite organizația sau rolul.
2. **Provider** — lipsă cheie → răspuns `not_configured` cu mesajul
   „AI nu este configurat." și codul `AI_NOT_CONFIGURED`. Nicio eroare brută.
3. **Dimensiune cerere** — `validateAiRequestSize` (max 4000 caractere).
4. **Rate limiting** — RPC `rate_limit_hit`: 6/minut și 40/oră per utilizator,
   200/oră per agenție.
5. **Conversație** — `ai_conversations` legat de user + agenție; un ID străin nu
   este acceptat.
6. **Anti dublu-click** — mesaj identic în 15 secunde → se reafișează răspunsul
   anterior, fără cerere nouă către provider.
7. **Context** — `buildAiContext` (funcție pură) produce doar categoriile cerute
   (`property`, `client`, `lead`, `acp`, `activity`, `document`), cu câmpuri pe
   listă albă și texte sanitizate. Nu se trimite niciodată baza de date.
8. **Prompt** — sistem = SYSTEM + SECURITY RULES + TOOL DEFINITIONS; mesajul
   utilizatorului = blocul „### DATE CRM" + „# USER REQUEST".
9. **Buclă de tool calling** — maximum 4 pași și 6 tool-uri pe cerere. Înainte
   de fiecare execuție: `authorizeAiTool` (capabilitatea vine din registry, nu
   de la model), apoi validare Zod, apoi interogare filtrată pe agenție.
10. **Persistență** — mesajele în `ai_messages`, consumul în `ai_usage_events`,
    evenimentele în `audit_logs` (`ai.chat.request`, `ai.chat.failed`,
    `ai.tool.executed`, `ai.tool.denied`).
11. **Răspuns** — `AIResponse`: `status`, `answer`, `toolCalls`, `contextUsed`,
    `sources`, `suggestions`, `warnings`, `confidence`, `conversationId`,
    `provider`, `model`, `usage`, `message`.

## 4. Tool-uri (doar citire în Stage 11A)

`search_properties`, `get_property`, `search_clients`, `get_client`,
`search_leads`, `get_lead`, `get_acp`, `get_acp_history`.

Fiecare tool: server-side, filtrat pe `organization_id` al actorului, validat cu
Zod, autorizat prin capabilități (`read:properties`, `read:contacts`,
`read:leads`, `read:acp`) și auditat. Tool-urile distructive nu există în
registry (`AI_FORBIDDEN_TOOL_NAMES` le enumeră explicit ca interzise), deci
modelul nu le poate cere nici după nume.

Lanțul obligatoriu: autentificare → apartenență la agenție → permisiune de rol →
autorizare tool → validare parametri → interogare filtrată.

## 4b. Agent, workflow, state, retry, memorie, tracing

**Habitoo AI Coordinator** (`agent/coordinator.server.ts`): buclă model → tool
autorizat → model → răspuns structurat. Agentul primește un `AIProvider` gata
construit, deci nu depinde de Gemini. Tool-urile rulează pe runtime-ul Mastra
(`tools/mastra.server.ts`) cu actorul verificat capturat în closure — modelul nu
poate trimite altă agenție prin argumente.

**Workflow** `habitooDiagnosticWorkflow` (`workflows/diagnostic.ts`, pași puri):
`authenticate → resolve_organization → build_context → agent → approval →
read_tool → validate → respond`. Pasul `approval` suspendă fluxul: agentul
propune o acțiune (în Stage 11 exclusiv de citire, `readOnly: true`, parametri
serializați în `argumentsJson`), utilizatorul aprobă sau respinge, iar fluxul se
reia din același pas.

**State**: backendul rulează serverless, fără proces Node permanent, deci starea
este persistată în `ai_workflow_runs` (status, `current_step`, `state` jsonb,
`pending_approval`, rezultat, `trace_id`). Un flux suspendat rămâne valid după
repornire sau după reîncărcarea paginii; `runtime.server.ts` expune
`startDiagnosticWorkflow`, `resumeDiagnosticWorkflow`, `getDiagnosticWorkflow`,
`listDiagnosticWorkflows`.

**Retry** (`reliability/retry.ts`): `classifyAiError` separă erorile tranzitorii
(timeout provider, 429, 5xx, rețea, eșec temporar de bază de date) de cele
terminale (configurare, validare). Se reîncearcă doar apelul modelului și
citirile — niciodată o operație care poate crea duplicate.

**Memorie** (`memory/conversation.server.ts`): doar istoricul recent al
conversației (`AI_HISTORY_MESSAGES`), separat de starea workflow-ului. Nu există
memorie permanentă și conversațiile nu devin automat memorie.

**Tracing** (`tracing/trace.ts` + `ai_trace_events`): fiecare cerere are un
`trace_id`; se înregistrează agent, workflow, pas, tool, cerere de model, eroare
și latență, deci traseul utilizator → agent → tool → bază de date → răspuns este
reconstituibil. `scrubTraceDetails` elimină orice câmp care ar putea conține un
secret.

**Semnătura de raționament**: Gemini 3 cere ca `thoughtSignature` primită într-un
apel de tool să fie retrimisă la turul următor; `gemini.parse.ts` o păstrează,
`gemini.server.ts` o retrimite, iar coordinatorul o transportă. Fără ea
providerul refuză cererea cu 400.

**Scraping**: `scraping/types.ts` definește doar interfața viitoare. Nu există
provider (nici Bright Data); orice cerere întoarce `SCRAPING_NOT_CONFIGURED`.

## 5. Securitate

- **Multi-tenancy**: fiecare interogare adaugă `organization_id = actor.organizationId`
  pe lângă identificatorul cerut. Un ID cunoscut din altă agenție returnează
  „nu există în agenția ta", nu date.
- **Prompt injection**: `security/injection.ts` neutralizează markerii de tip
  „ignoră instrucțiunile", `system:`, `<system>` etc., încadrează datele în
  blocuri marcate ca DATE și sanitizează cererea utilizatorului. Regulile de
  sistem declară explicit că datele CRM nu au autoritate.
- **RLS**: `ai_conversations`, `ai_messages` (citire doar de proprietar, în
  agenția proprie) și `ai_usage_events` (proprietar sau administrator de
  agenție). Scrierea este exclusiv server-side, prin rolul de serviciu.
- **Erori**: `safeAiProviderMessage` produce mesaje în română, fără stack trace,
  status code brut sau detalii de bază de date.

## 6. Cost și limite

`usage/limits.ts`: 6/minut și 40/oră per utilizator, 200/oră per agenție, 4000
caractere pe mesaj, 10 mesaje de istoric, 4 pași de tool calling, 6 tool-uri pe
cerere, fereastră de 15 secunde pentru dublu-click.

`ai_usage_events` reține agenția, utilizatorul, providerul, modelul,
capabilitatea, tokenurile (dacă providerul le raportează — altfel `null`, nu
estimări), latența, succesul și numărul de tool-uri.

## 7. Baza de date

Migrarea `0040_ai_foundation.sql` (aditivă): `ai_conversations`, `ai_messages`,
`ai_usage_events`, cu GRANT-uri și politici RLS.

Migrarea `0041_ai_workflow_state_and_tracing.sql` (aditivă): `ai_workflow_runs`
(starea fluxurilor, necesară pentru suspend/resume pe un backend serverless) și
`ai_trace_events` (observabilitate). Ambele cu GRANT-uri, indexuri și RLS strict
pe agenție (citire: propriile rânduri sau administratorul agenției; scriere doar
server-side). Nicio tabelă existentă nu a fost modificată.

## 8. Setări și interfață

- Setări → **AI**: stare (Configurat / Neconfigurat), furnizor, model, conexiune,
  limite, consum pe 30 de zile, lista instrumentelor de citire. Fără billing.
- `/app/ai`: conversație minimă, cu stări pentru încărcare, răspuns, eroare
  sigură, „Încearcă din nou", indicator de context („Date folosite: …") și
  „AI nu este configurat.".
- `/app/ai`: cardul „Flux cu aprobare" pornește `habitooDiagnosticWorkflow`,
  afișează pasul curent, propunerea agentului și butoanele Aprob / Resping.

## 9. Limitări cunoscute (Stage 11)

- `GEMINI_API_KEY` este configurat și verificat cu o cerere reală; free tier.
- Workflow-ul demonstrativ propune doar citiri; nu există acțiuni care modifică date.
- Fără scraping: interfața de scraping există, dar niciun provider nu este activ.
- Fără acțiuni: email, WhatsApp, publicare pe portaluri, ștergere, modificare
  preț, contracte, agenți autonomi, multi-agent, memorie AI permanentă.
- Fără streaming; răspunsul se afișează la final.
- Categoriile de context `activity` și `document` sunt definite, dar nu au încă
  tool-uri care să le alimenteze.

## 10. CRM Agent (Stage 14)

`src/lib/ai/agents/crm/` adaugă un agent specializat pe CRM, peste aceeași
infrastructură: interfață → server function autentificată → AI Gateway → Mastra
→ agent → tool registry → executori server-side → Supabase.

- **Module pure**: `filters.ts` (întrebare în română → filtre deterministe),
  `insights.ts` (scor de prioritate 0–100 explicabil), `matching.ts` (reutilizează
  `@/lib/matching`), `actions.ts` (scheme Zod + propunere cu diff), `workflow.ts`
  (`habitooCrmWorkflow`), `instructions.ts` (prompt CRM anti-injection).
- **Server-side**: `tools.server.ts` (10 tool-uri de citire + 5 acțiuni),
  `agent.server.ts`, `runtime.server.ts` (stare persistentă în `ai_workflow_runs`,
  suspend/resume), `crm.functions.ts`, `crm-client.ts`.
- **Acțiuni**: `create_task`, `create_note`, `update_lead_status`, `assign_lead`,
  `create_property_match`. Fiecare rulează numai cu `approvalGranted: true`, după
  aprobarea explicită a utilizatorului. Nu există comunicare automată sau ștergeri.
- **Securitate**: fiecare interogare filtrează `organization_id`; agentul poate
  modifica doar lead-uri nealocate sau alocate lui; `assign_lead` este rezervat
  administratorilor; activitățile sunt deduplicate pe zi/entitate/titlu, deci
  aprobarea repetată nu creează duplicate; audit `ai.crm.*`, tracing și usage
  `crm_agent`.
- **Interfață**: `/app/ai-crm`, în română, cu sugestii, istoric al rulărilor și
  card de aprobare care arată valoarea actuală → valoarea nouă.
- **Limitări**: fără outreach, fără modificări ACP, fără streaming; ACP rămâne
  sursa deterministă de adevăr și nu este atins de agent.

## 11. Furnizorul de text: Gemini sau Muse (MU1)

Funcțiile AI de text trec prin `src/lib/ai/providers/registry.server.ts`. Superadminul alege furnizorul din
SuperAdmin → AI → „Modele AI”: **Gemini** (implicit) sau **Muse**, prin Meta Model API.

| Ce | Unde |
| --- | --- |
| Furnizorul Muse (`https://api.meta.ai/v1`, Chat Completions) | `providers/muse.server.ts`, citirea pe bucăți în `providers/muse.stream.ts` |
| Modelele acceptate și regulile setării | `providers/models.ts` (`MUSE_STANDARD_MODELS`, `museModelProblem`, `textProviderChange`) |
| Regula contractelor | `providers/contract-rule.ts` |
| Alegerea la apel | `resolveAiProvider`, `resolveContractAiProvider`, `resolveGeminiTextProvider` |
| Setarea | `ai_model_settings.text_provider`, `muse_model`, `muse_tested_model`, `muse_tested_at` |

Reguli:

- Cheia este numai secretul de server `META_MODEL_API_KEY`. Nu apare în cod, jurnal, răspunsuri sau audit;
  interfața află doar dacă există.
- Se acceptă numai modelele din nivelul Standard, unde Meta declară că nu folosește conținutul la antrenare:
  `muse-spark-1.3` (implicit), `muse-spark-1.2`, `muse-ember-1.1`. Orice nume cu „contributor” și orice model din
  afara listei este refuzat la salvare, la test și la apel; baza de date refuză și ea „contributor”.
- Muse se pornește numai cu cheie și cu un test reușit pentru modelul ales. Schimbarea se scrie în jurnalul de audit
  (`platform.ai_text_provider_changed`) și se aplică în cel mult 60 de secunde (cache-ul setărilor), fără publicare.
- Cu Muse oprit sau fără cheie, `resolveAiProvider` întoarce exact lanțul dinainte (Gemini, cu rezerva lui).
- Cu Muse pornit, Gemini este rezerva, după aceleași reguli ca până acum (`shouldUseAiFallback`): erori trecătoare
  (limită de timp, 429, 5xx) și model indisponibil (404). Cererea greșită (400) nu trece pe rezervă. Cheia refuzată și creditul terminat
  (401, 402, 403) trec, din MU3 (mai jos).
- Contractele și actele de identitate rămân mereu pe Gemini: `contract_translation`, `id_document_vision` și orice
  funcție nouă de contract folosesc `resolveContractAiProvider`; un test caută orice apel direct. La căderea Gemini
  rămâne rezerva lui Gemini, niciodată Muse.
- În Habi, apelul sau rezultatul unui instrument de contract (`isContractTool`, azi `find_contracts`) nu pleacă la
  Muse: cererea este oprită înainte de trimitere (`AiProviderRerouteError`) și întrebarea se reia de la capăt pe
  Gemini. O conversație care a folosit deja un asemenea instrument continuă pe Gemini (`conversationUsedContracts`).
- Căutarea Google (descrierile de ansambluri) și înregistrările audio merg direct la Gemini și cu Muse pornit.
- Ce se trimite la Muse, după documentația Meta: `reasoning_effort` mic (`low`, sau nivelul cerut de apelant),
  `max_completion_tokens` cu rezervă pentru raționament, `tools` fără `tool_choice` (doar „auto” este acceptat;
  „fără instrumente” = cerere fără `tools`), `response_format` cu schemă JSON când apelantul dă `responseSchema`,
  imagini ca `image_url` și PDF ca `file`, `stream` cu `stream_options.include_usage`. Nu se trimit `temperature`,
  `top_p`, `stop`, `n`, `logprobs` sau penalizări.
- Semnăturile de raționament Gemini nu se trimit la Muse, iar Muse nu emite unele de retrimis. Istoricul dintre
  întrebări este text, deci o conversație continuă pe celălalt furnizor; în interiorul unei întrebări, trecerea pe
  rezervă reia totul de la capăt.
- Imaginile, planurile, clipurile, vocea și muzica nu țin de această setare.

### Cheia refuzată sau creditul terminat la Meta (MU3)

- Cu Muse pornit, un răspuns 401, 402 sau 403 de la Meta nu ține de cerere. `registry.server.ts` îl numără și aruncă
  `AiProviderRefusedError`, pe care `shouldUseAiFallback` îl tratează ca pe o eroare trecătoare: cererea se reia o
  singură dată pe Gemini. Aceleași coduri venite de la Gemini sau Mistral rămân erori obișnuite.
- După trei refuzuri la rând, cererile merg direct la Gemini 15 minute (`muse-health.server.ts`), apoi Muse se
  încearcă din nou; refuzat iar, pauza repornește imediat. Un răspuns reușit sau un test reușit din SuperAdmin
  șterge numărătoarea. `ai_model_settings.text_provider` nu se schimbă niciodată de aici.
- Starea stă în `ai_provider_health` (funcțiile `ai_muse_refusal` și `ai_muse_success`, numai `service_role`),
  fiindcă serverul rulează în mai multe instanțe; se recitește cel mult o dată la 30 de secunde. Dacă baza nu
  răspunde, numărătoarea continuă în memorie, deci cererea nu cade din cauza evidenței.
- Superadminii primesc cel mult o notificare pe zi (ziua României), la pornirea pauzei: „Meta a refuzat cheia”
  (401, 403) sau „S-a terminat creditul la Meta” (402). Cardul „Modele AI” arată aceeași stare. Nu se păstrează
  chei, texte ale utilizatorilor sau date de client.
- Neschimbat: contractele și actele nu ajung la Muse și nu citesc această stare; cererea greșită (400) și modelul
  refuzat nu se repetă și nu se numără.

## 12. „Scrie cu Habi” în Newsletter (NW3)

Funcția `draftNewsletterWithHabi` (`src/lib/announcements/announcements.functions.ts`, reguli în `habi-draft.ts`) este doar pentru SuperAdmin și nu ține de asistentul agențiilor. Folosește furnizorul de text ales (`resolveAiProvider("standard")`, cu rezerva lui), fără instrumente, și scrie în `ai_usage_events` cu `capability = newsletter_draft`, fără agenție și fără credite. Limita este de 20 de cereri pe oră pe utilizator, numărate din același jurnal. La AI ajung numai ideile scrise de superadmin și, la „Mai scurt” / „Mai prietenos”, textul secțiunilor; adresele de e-mail sunt scoase, iar destinatarii și agențiile nu sunt trimise niciodată. Răspunsul trece prin validarea secțiunilor și prin verificările lui Habi (cifre și linkuri doar din material, `{prenume}` doar în salut); ce nu trece nu ajunge în ciornă.
