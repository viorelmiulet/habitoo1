import { StatusButton } from "@/components/motion";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { InlineLoading } from "@/components/app/LoadingState";
import { QueryError } from "@/components/app/QueryError";
import { toast } from "@/components/ui/sonner";
import { toastError } from "@/lib/errors";
import { getAiModelSettings, saveAiModelSettings, testAiModel } from "@/lib/ai/models.functions";
import { AI_TEXT_PROVIDER_LABELS, museHealthText, museModelProblem, type AiModelSlot as TextSlot, type AiTextProvider } from "@/lib/ai/providers/models";
import type { AiMediaModelSlot } from "@/lib/ai/media/models";
import type { GeminiQuotaRefusal } from "@/lib/ai/media/gemini-quota";

type AiModelSlot = TextSlot | AiMediaModelSlot;

const FIELDS: { slot: AiModelSlot; label: string; hint: string }[] = [
  { slot: "fast", label: "Model rapid (Gemini)", hint: "Clasificare, extragere de date, răspunsuri scurte, scoruri." },
  { slot: "standard", label: "Model standard (Gemini)", hint: "Agenții CRM, Manager și Marketing, descrieri, ACP AI, imagini." },
  { slot: "fallback", label: "Model rezervă (Mistral)", hint: "Folosit doar când Gemini este temporar indisponibil." },
  { slot: "image", label: "Model imagini (Gemini)", hint: "Imagini de marketing în Studio AI. Testul verifică doar accesul la model." },
  { slot: "video", label: "Model video (fal)", hint: "Video din poză în Studio AI. Testul nu generează niciun clip." },
  { slot: "voice", label: "Model voce (Gemini TTS)", hint: "Narațiunea în română din videoclipuri." },
  { slot: "floor_plan", label: "Floor Planner (Gemini)", hint: "Planul 3D generat din schița cadastrală. Testul verifică doar accesul la model." },
];

const refusalDate = new Intl.DateTimeFormat("ro-RO", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Bucharest" });

/** Ultimul refuz de cotă de la Gemini pentru modelul câmpului; fără refuz nu se afișează nimic. */
function QuotaRefusalNote({ refusal }: { refusal: GeminiQuotaRefusal | undefined }) {
  if (!refusal) return null;
  return (
    <p data-testid="ai-model-quota-refusal" className="break-words text-xs text-destructive">
      Ultimul refuz de cotă: {refusalDate.format(new Date(refusal.at))} · metrica {refusal.metric ?? "necunoscută"} · limita {refusal.limit ?? "necunoscută"}
    </p>
  );
}

export function AiModelSettingsCard() {
  const load = useServerFn(getAiModelSettings);
  const save = useServerFn(saveAiModelSettings);
  const test = useServerFn(testAiModel);
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["superadmin", "ai-models"], queryFn: () => load() });
  const [values, setValues] = useState<Record<AiModelSlot, string>>({ fast: "", standard: "", fallback: "", image: "", video: "", voice: "", floor_plan: "" });
  const [results, setResults] = useState<Partial<Record<AiModelSlot, { ok: boolean; message: string }>>>({});
  const [testing, setTesting] = useState<AiModelSlot | "muse" | null>(null);
  // MU1 — furnizorul de text și modelul Muse.
  const [textProvider, setTextProvider] = useState<AiTextProvider>("gemini");
  const [museModel, setMuseModel] = useState("");
  const [museResult, setMuseResult] = useState<{ ok: boolean; message: string } | null>(null);

  useEffect(() => {
    if (!query.data) return;
    setValues(query.data.saved);
    setTextProvider(query.data.text?.provider ?? "gemini");
    setMuseModel(query.data.text?.museModel ?? "");
  }, [query.data]);

  const mutation = useMutation({
    mutationFn: () => save({ data: { ...values, textProvider, museModel } }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["superadmin", "ai-models"] });
      toast.success("Modelele AI au fost salvate.");
    },
    onError: (error: unknown) => toastError(error),
  });

  async function runTest(slot: AiModelSlot) {
    setTesting(slot);
    try {
      const result = await test({ data: { slot, model: values[slot] } });
      setResults((prev) => ({ ...prev, [slot]: result }));
    } catch (error) {
      toastError(error);
    } finally {
      setTesting(null);
    }
  }

  async function runMuseTest() {
    setTesting("muse");
    try {
      setMuseResult(await test({ data: { slot: "muse", model: museModel } }));
      void queryClient.invalidateQueries({ queryKey: ["superadmin", "ai-models"] });
    } catch (error) {
      toastError(error);
    } finally {
      setTesting(null);
    }
  }

  const text = query.data?.text;
  const museName = museModel.trim() || text?.museDefault || "";
  const museProblem = museName ? museModelProblem(museName) : null;
  const museTested = Boolean(text && text.museTestedModel === museName);
  // Muse se poate alege numai cu cheie, model acceptat și test reușit; dacă este deja pornit, rămâne de ales ca să poată fi oprit.
  // MU3 — refuzurile de la Meta (cheie, credit) și pauza în curs.
  const museHealth = museHealthText(text?.museHealth, Date.now(), (iso) => refusalDate.format(new Date(iso)));
  const museBlocked = !text?.museConfigured ? "Cheia Meta Model API nu este configurată." : museProblem ? museProblem : !museTested ? `Testează întâi modelul „${museName}”.` : null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Modele AI</CardTitle>
        <p className="text-sm text-muted-foreground">
          Text: Google Gemini sau Muse (Meta), cu rezervă la erori trecătoare. Media: imagini și voce cu Gemini, video cu fal. Un câmp gol folosește modelul implicit.
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        {query.isLoading ? (
          <InlineLoading label="Se încarcă modelele…" />
        ) : query.isError ? (
          <QueryError error={query.error} onRetry={() => void query.refetch()} />
        ) : query.data ? (
          <>
            <div className="flex flex-wrap gap-2 text-sm">
              <Badge variant={query.data.geminiConfigured ? "default" : "secondary"}>
                Gemini · {query.data.geminiConfigured ? "configurat" : "neconfigurat"}
              </Badge>
              <Badge variant={query.data.falConfigured ? "default" : "secondary"}>
                fal · {query.data.falConfigured ? "configurat" : "neconfigurat"}
              </Badge>
              <Badge variant={query.data.mistralConfigured ? "default" : "secondary"}>
                Mistral (rezervă) · {query.data.mistralConfigured ? "configurat" : "neconfigurat"}
              </Badge>
            </div>
            {text ? (
              <fieldset data-testid="ai-text-provider" className="space-y-3 rounded-lg border border-border p-4">
                <legend className="px-1 text-sm font-medium">Furnizor pentru text</legend>
                <div role="radiogroup" aria-label="Furnizor pentru text" className="flex flex-wrap gap-2">
                  {(["gemini", "muse"] as const).map((id) => (
                    <Button
                      key={id}
                      type="button"
                      role="radio"
                      aria-checked={textProvider === id}
                      variant={textProvider === id ? "default" : "outline"}
                      disabled={id === "muse" && textProvider !== "muse" && museBlocked !== null}
                      onClick={() => setTextProvider(id)}
                    >
                      {AI_TEXT_PROVIDER_LABELS[id]}
                    </Button>
                  ))}
                  <Badge variant={text.museConfigured ? "default" : "secondary"} className="self-center">
                    Cheia Muse · {text.museConfigured ? "configurată" : "neconfigurată"}
                  </Badge>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="ai-model-muse">Model Muse (Meta Model API)</Label>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <Input id="ai-model-muse" value={museModel} placeholder={text.museDefault} onChange={(event) => { setMuseModel(event.target.value); setMuseResult(null); }} />
                    <Button variant="outline" disabled={testing !== null} onClick={() => void runMuseTest()}>
                      {testing === "muse" ? "Se testează…" : "Testează"}
                    </Button>
                  </div>
                  <p className="text-xs text-muted-foreground">Numai modele din nivelul Standard: {text.museModels.join(", ")}. Modelele „contributor” sunt refuzate.</p>
                  {museResult ? <p className={museResult.ok ? "text-sm text-primary" : "text-sm text-destructive"}>{museResult.message}</p> : null}
                  {textProvider !== "muse" && museBlocked ? <p data-testid="ai-muse-blocked" className="text-xs text-muted-foreground">Muse nu poate fi pornit încă: {museBlocked}</p> : null}
                  {museHealth ? <p data-testid="ai-muse-health" role="status" className="text-sm text-destructive">{museHealth}</p> : null}
                  {museTested && text.museTestedAt ? <p className="text-xs text-muted-foreground">Ultimul test reușit: {refusalDate.format(new Date(text.museTestedAt))}.</p> : null}
                </div>
                <p className="text-xs text-muted-foreground">
                  Actele de identitate și contractele rămân întotdeauna pe Gemini, indiferent de alegere. Cu Muse pornit, Gemini este rezerva la erori trecătoare. Schimbarea se aplică în cel mult un minut, fără publicare.
                </p>
              </fieldset>
            ) : null}
            {FIELDS.map((field) => {
              const result = results[field.slot];
              return (
                <div key={field.slot} className="space-y-1">
                  <Label htmlFor={`ai-model-${field.slot}`}>{field.label}</Label>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <Input
                      id={`ai-model-${field.slot}`}
                      value={values[field.slot]}
                      placeholder={query.data.defaults[field.slot]}
                      onChange={(event) => setValues((prev) => ({ ...prev, [field.slot]: event.target.value }))}
                    />
                    <Button
                      variant="outline"
                      disabled={testing !== null}
                      onClick={() => void runTest(field.slot)}
                    >
                      {testing === field.slot ? "Se testează…" : "Testează"}
                    </Button>
                  </div>
                  <p className="text-xs text-muted-foreground">{field.hint}</p>
                  {field.slot === "image" || field.slot === "floor_plan" ? <QuotaRefusalNote refusal={query.data.quotaRefusals?.[field.slot]} /> : null}
                  {result ? (
                    <p className={result.ok ? "text-sm text-primary" : "text-sm text-destructive"}>{result.message}</p>
                  ) : null}
                </div>
              );
            })}
            <StatusButton disabled={mutation.isPending} onClick={() => mutation.mutate()} pending={mutation.isPending} failed={mutation.isError}>
              Salvează modelele
            </StatusButton>
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}
