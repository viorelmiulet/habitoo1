import { useEffect, useState, type ReactNode } from "react";
import { Check, Code2, Copy, Download, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PROPERTYBOOK_SAMPLE_PATH } from "@/lib/portals/propertybook/sample";
import { apiSpec, operations, requestExample, responseExample, schemaRows, schemaType, type Schema, type Operation } from "@/lib/developer-docs";

const sections = [
  ["introducere", "Introducere"], ["site-agentie", "Site-ul propriu al agenției"], ["pornire", "Pornire rapidă"], ["onboarding", "Onboarding și chei"],
  ["autentificare", "Autentificare"], ["index", "Indexul agențiilor"], ["anunturi", "Feedul de anunțuri"],
  ["ansambluri", "Ansambluri"], ["agenti", "Agenți și agenție"], ["poze", "Poze"], ["xml", "Feed XML (Kyero v3)"], ["xml-propertybook", "Feed XML PropertyBook v1.4"],
  ["leaduri", "Trimiterea lead-urilor"], ["vizionari", "Vizualizări"], ["erori", "Erori și coduri de răspuns"],
  ["limite", "Limite de cereri"], ["practici", "Bune practici"], ["istoric", "Istoric versiuni"], ["contact-tehnic", "Contact tehnic"],
] as const;

export function CodeBlock({ text, label }: {text: string; label: string}) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  useEffect(() => { if (state === "idle") return; const t = setTimeout(() => setState("idle"), 2500); return () => clearTimeout(t); }, [state]);
  return <div className="my-4 min-w-0 max-w-full overflow-hidden rounded-lg bg-navy text-on-navy">
    <div className="flex items-center justify-between gap-2 border-b border-navy-foreground/20 px-4 py-2">
      <span className="min-w-0 text-xs text-navy-foreground">{label}</span>
      <Button variant="ghost" size="sm" className="shrink-0 text-on-navy hover:bg-sidebar-accent hover:text-on-navy" aria-label={`Copiază ${label}`} onClick={async () => {
        try { await navigator.clipboard.writeText(text); setState("copied"); } catch { setState("failed"); }
      }}>{state === "copied" ? <Check /> : <Copy />} {state === "copied" ? "Copiat" : "Copiază"}</Button>
    </div>
    <pre tabIndex={0} className="max-h-[420px] max-w-full overflow-auto p-4 text-xs leading-6 sm:text-sm"><code>{text}</code></pre>
    {state === "failed" && <p role="status" className="px-4 pb-3 text-xs text-navy-foreground">Copierea nu este disponibilă. Selectează codul pentru a-l copia.</p>}
  </div>;
}
function Description({schema}: {schema: Schema}) {
  const constraints = [schema.enum ? `Valori: ${schema.enum.map(String).join(", ")}.` : "", schema.const !== undefined ? `Valoare fixă: ${String(schema.const)}.` : "",
    schema.default !== undefined ? `Implicit: ${String(schema.default)}.` : "", schema.minimum !== undefined ? `Minim: ${schema.minimum}.` : "",
    schema.maximum !== undefined ? `Maxim: ${schema.maximum}.` : "", schema.maxLength !== undefined ? `Maximum ${schema.maxLength} caractere.` : "", schema.format ? `Format: ${schema.format}.` : ""];
  return <>{schema.description} {constraints.filter(Boolean).join(" ")}</>;
}
function FieldTable({schema}: {schema: Schema}) {
  const rows = schemaRows(schema);
  if (!rows.length) return null;
  const reserved = rows.filter(row => row.schema.type === "null");
  const fields = rows.filter(row => row.schema.type !== "null");
  return <div className="my-4 max-w-full">{reserved.length > 0 && !schema.description?.includes("Câmpuri rezervate pentru compatibilitate") && <p className="mb-4 break-words text-sm text-muted-foreground [overflow-wrap:anywhere]">Câmpuri rezervate pentru compatibilitate, întotdeauna <code>null</code>: {reserved.map(row => row.name).join(", ")}.</p>}<table className="w-full table-fixed text-left text-xs leading-5 sm:text-sm">
    <thead className="border-y bg-muted text-muted-foreground"><tr><th className="w-[35%] px-2 py-3 font-semibold">Câmp / tip</th><th className="px-2 py-3 font-semibold">Descriere</th></tr></thead>
    <tbody>{fields.map((row, i) => <tr key={`${row.name}-${i}`} className="border-b border-border align-top">
      <td className="break-words px-2 py-3 [overflow-wrap:anywhere]"><code className="font-semibold text-navy">{row.name}</code><div className="mt-1 text-muted-foreground">{schemaType(row.schema)}</div><div className="text-[11px] text-gold-dark">{row.required ? "Obligatoriu / prezent" : "Opțional"}</div></td>
      <td className="break-words px-2 py-3 text-muted-foreground [overflow-wrap:anywhere]"><Description schema={row.schema} /></td>
    </tr>)}</tbody>
  </table></div>;
}
function Endpoint({path, method, operation}: {path: string; method: string; operation: Operation}) {
  const response = responseExample(operation);
  return <article className="min-w-0 border-t border-border pt-7 first:border-0 first:pt-0">
    <h3 className="text-lg font-bold text-navy">{operation.summary}</h3>
    <div className="mt-3 flex items-start gap-3 rounded-md bg-muted px-3 py-3 text-sm"><span className={`shrink-0 font-bold ${method === "post" ? "text-gold-dark" : "text-success"}`}>{method.toUpperCase()}</span><code className="min-w-0 break-words font-semibold [overflow-wrap:anywhere]">{path}</code></div>
    <p className="mt-4 leading-7 text-muted-foreground">{operation.description}</p>
    <p className="mt-3 text-sm font-semibold">{operation["x-authentication"]?.description ?? (operation.security?.length ? `Bearer pe agenție · Scop: ${operation["x-required-scopes"] ?? "conform tokenului"}` : "Fără token")}</p>
    {(operation.parameters?.length ?? 0) > 0 ? <table className="mt-4 w-full table-fixed text-left text-xs leading-5 sm:text-sm"><thead className="border-y bg-muted"><tr><th className="w-[35%] p-2">Parametru</th><th className="p-2">Descriere</th></tr></thead><tbody>{operation.parameters?.map(p => <tr key={`${p.in}-${p.name}`} className="border-b align-top"><td className="p-2 [overflow-wrap:anywhere]"><code className="font-semibold">{p.name}</code><div className="text-muted-foreground">{p.in} · {schemaType(p.schema)}</div><div className="text-gold-dark">{p.required ? "Obligatoriu" : "Opțional"}</div></td><td className="p-2 text-muted-foreground [overflow-wrap:anywhere]">{p.description} <Description schema={p.schema} /></td></tr>)}</tbody></table> : <p className="mt-3 text-sm text-muted-foreground">Fără parametri în cale sau query.</p>}
    {operation.requestBody?.content["application/json"]?.schema && <><h4 className="mt-6 font-semibold">Corpul cererii</h4><FieldTable schema={operation.requestBody.content["application/json"].schema} /></>}
    <CodeBlock text={requestExample(path, method, operation)} label={`curl · ${method.toUpperCase()} ${path}`} />
    <CodeBlock text={response.body} label={`Răspuns ${response.code} · ${response.format}`} />
    {response.schema && <details className="my-4"><summary className="cursor-pointer py-3 font-semibold text-navy">Schema completă a răspunsului</summary><FieldTable schema={response.schema} /></details>}
    <h4 className="mt-5 font-semibold">Coduri de răspuns</h4>
    <table className="mt-2 w-full table-fixed text-left text-sm"><tbody>{Object.entries(operation.responses).map(([code, value]) => <tr key={code} className="border-b align-top"><th className="w-16 p-2 font-mono text-navy">{code}</th><td className="p-2 leading-6 text-muted-foreground [overflow-wrap:anywhere]">{value.description}</td></tr>)}</tbody></table>
  </article>;
}
function Section({id, title, children}: {id: string; title: string; children: ReactNode}) {
  return <section id={id} className="min-w-0 scroll-mt-20 border-b border-border py-10 last:border-0 lg:scroll-mt-6"><h2 className="mb-5 text-2xl font-bold text-navy">{title}</h2><div className="min-w-0 space-y-5 leading-7">{children}</div></section>;
}
function Endpoints({match}: {match: (path: string) => boolean}) {
  return <div className="space-y-10">{operations.filter(o => match(o.path)).map(o => <Endpoint key={o.path + o.method} {...o} />)}</div>;
}
function AuthenticationDocs() {
  const auth = apiSpec["x-developer-guide"].authentication;
  return <>
    <h3 className="text-xl font-bold text-navy">Cheia de index</h3>
    <p>{auth.index.description}</p>
    <CodeBlock text={auth.index.example} label="curl · Cheia de index în URL" />
    <p className="text-sm text-muted-foreground">{auth.index.storage}</p>
    <h3 className="pt-4 text-xl font-bold text-navy">Tokenul agenției (<code>feed.token</code>)</h3>
    <p>{auth.agency.description}</p>
    <CodeBlock text={auth.agency.example} label="curl · Authorization: Bearer" />
    <h4 className="font-semibold">Metode acceptate pentru compatibilitate</h4>
    <p className="text-sm text-muted-foreground">{auth.agency.compatibilityNote}</p>
    <table className="w-full table-fixed text-left text-xs leading-6 sm:text-sm">
      <thead className="border-y bg-muted"><tr><th className="w-[38%] p-2">Metodă / nume exact</th><th className="p-2">Exemplu și utilizare</th></tr></thead>
      <tbody>{auth.compatibility.map(method => <tr key={method.scheme} className="border-b align-top">
        <td className="break-words p-2 [overflow-wrap:anywhere]"><span className="font-semibold">{method.label}</span></td>
        <td className="break-words p-2 text-muted-foreground [overflow-wrap:anywhere]"><code className="text-navy">{method.example}</code><p className="mt-2">{method.description}</p></td>
      </tr>)}</tbody>
    </table>
    <h3 className="pt-4 text-xl font-bold text-navy">Feedul XML</h3>
    <p>{auth.xml.description}</p>
    <CodeBlock text={auth.xml.example} label="curl · XML cu parametrul token" />
    <p className="text-sm text-muted-foreground">{auth.xml.compatibilityNote}</p>
    <p className="border-l-2 border-gold pl-4 text-sm">{auth.responseNote}</p>
  </>;
}
const developmentExample = "{\n  \"data\": {\n    \"id\": \"33333333-3333-4333-8333-333333333333\",\n    \"nume\": \"Ansamblu fictiv\",\n    \"dezvoltator\": \"Dezvoltator fictiv\",\n    \"descriere\": {\n      \"ro\": \"Exemplu fictiv de integrare.\",\n      \"en\": null\n    },\n    \"localitate\": \"Localitate fictivă\",\n    \"judet\": \"Județ fictiv\",\n    \"zona\": null,\n    \"strada\": null,\n    \"numarstradal\": null,\n    \"latitudine\": null,\n    \"longitudine\": null,\n    \"stadiuconstructie\": \"În construcție\",\n    \"data_livrare\": \"2027-Q4\",\n    \"nr_cladiri\": 2,\n    \"nr_etaje\": 5,\n    \"nr_unitati\": 40,\n    \"facilitati\": [\n      \"Lift\"\n    ],\n    \"pret_de_la\": 100000,\n    \"pret_pana_la\": 150000,\n    \"moneda\": \"EUR\",\n    \"images\": [\n      {\n        \"src\": \"https://crm.habitoo.ro/api/public/sites/v1/media/44444444-4444-4444-8444-444444444444\",\n        \"tip\": \"principala\",\n        \"pozitie\": 0,\n        \"modificata\": \"2026-11-20T07:00:00Z\",\n        \"alt\": null,\n        \"width\": 1200,\n        \"height\": 800\n      }\n    ],\n    \"pret_la_cerere\": false,\n    \"site_dezvoltator\": \"https://dezvoltator.example\",\n    \"unitati\": [\n      \"HB-900001\",\n      \"HB-900002\"\n    ],\n    \"agent_id\": \"55555555-5555-4555-8555-555555555555\",\n    \"dataadaugare\": \"2026-11-01T07:00:00Z\",\n    \"datamodificare\": \"2026-11-20T07:00:00Z\"\n  },\n  \"api_version\": \"habitoo-site-feed/1.1\"\n}";
function DevelopmentsDocs() {
  return <>
    <p>Extensie strict aditivă în <code>habitoo-site-feed/1.1</code>: niciun câmp existent nu se modifică. Indexurile și Partner API rămân neschimbate.</p>
    <h3 className="pt-2 text-xl font-bold text-navy">GET /developments și GET /developments/{"{id}"}</h3>
    <p>Aceeași autentificare și scop <code>feed:read</code> ca <code>/properties</code>, sub aceeași bază <code>feed.base_url</code>. Lista acceptă <code>page</code> și <code>per_page</code> (implicit 50, maximum 200), are aceeași anvelopă de paginare și <code>api_version: habitoo-site-feed/1.1</code>. Ordinea este descrescătoare după <code>datamodificare</code>. Detaliul acceptă UUID și întoarce <code>{"{ data, api_version }"}</code>.</p>
    <h3 className="pt-2 text-xl font-bold text-navy">Eligibilitate și retragere</h3>
    <ul className="list-disc space-y-2 pl-5">
      <li>Un ansamblu apare doar dacă este <strong>activ</strong>, <strong>neșters</strong> și are <strong>cel puțin o ofertă eligibilă în acest feed</strong> (aceleași reguli de status, publicare, selecție și contact ca la <code>/properties</code>).</li>
      <li>Altă agenție, ID invalid sau ansamblu neeligibil → 404. În perioada de grație lista este goală.</li>
      <li>Retragerea înseamnă dispariția din lista completă: reconciliază numai după ce toate paginile au fost citite cu succes.</li>
      <li>O citire incompletă întoarce <code>503</code> cu <code>Retry-After: 300</code>, niciodată un inventar parțial.</li>
    </ul>
    <h3 className="pt-2 text-xl font-bold text-navy">Câmpuri noi la oferte</h3>
    <table className="w-full table-fixed text-left text-xs leading-5 sm:text-sm"><thead className="border-y bg-muted text-muted-foreground"><tr><th className="w-[35%] px-2 py-3">Câmp / tip</th><th className="px-2 py-3">Semnificație</th></tr></thead><tbody>
      <tr className="border-b align-top"><td className="px-2 py-3"><code className="font-semibold text-navy">ansamblu_id</code><div className="text-muted-foreground">string sau null</div></td><td className="px-2 py-3 text-muted-foreground">UUID-ul ansamblului, null fără ansamblu.</td></tr>
      <tr className="border-b align-top"><td className="px-2 py-3"><code className="font-semibold text-navy">piata</code><div className="text-muted-foreground">string sau null</div></td><td className="px-2 py-3 text-muted-foreground"><code>primara</code>, <code>secundara</code> sau null, după piața completată a proprietății.</td></tr>
      <tr className="border-b align-top"><td className="px-2 py-3"><code className="font-semibold text-navy">video_url</code><div className="text-muted-foreground">string sau null</div></td><td className="px-2 py-3 text-muted-foreground">Link video YouTube sau Vimeo, doar adrese complete https.</td></tr>
      <tr className="border-b align-top"><td className="px-2 py-3"><code className="font-semibold text-navy">tur_virtual_url</code><div className="text-muted-foreground">string sau null</div></td><td className="px-2 py-3 text-muted-foreground">Link de tur virtual (Matterport, Kuula, Cupix, YouTube, Vimeo).</td></tr>
      <tr className="border-b align-top"><td className="px-2 py-3"><code className="font-semibold text-navy">releveu</code><div className="text-muted-foreground">string sau null</div></td><td className="px-2 py-3 text-muted-foreground">Adresa pozei marcate releveu; aceeași poză apare și în <code>images</code>.</td></tr>
      <tr className="border-b align-top"><td className="px-2 py-3"><code className="font-semibold text-navy">pret_la_cerere</code><div className="text-muted-foreground">boolean</div></td><td className="px-2 py-3 text-muted-foreground"><code>true</code> pentru unitățile unui ansamblu cu prețul ascuns. Prețurile rămân în feed; site-ul decide dacă le afișează.</td></tr>
    </tbody></table>
    <Endpoints match={p => p.includes("/developments")} />
    <h3 className="pt-4 text-xl font-bold text-navy">Schema ansamblului</h3>
    <div data-testid="development-schema"><FieldTable schema={apiSpec.components.schemas.FeedDevelopment ?? {}} /></div>
    <p className="text-sm text-muted-foreground">Intervalul de preț se calculează la citire doar din unitățile active eligibile în feed; monedele diferite nu se amestecă, iar suprascrierile manuale au prioritate. <code>data_livrare</code> păstrează valoarea completată (an, trimestru sau dată ISO).</p>
    <h3 className="pt-2 text-xl font-bold text-navy">Fotografii prin /media/{"{id}"}</h3>
    <p><code>images[]</code> are exact schema ofertelor (<code>src</code>, <code>tip</code>, <code>pozitie</code>, <code>modificata</code>, <code>alt</code>, <code>width</code>, <code>height</code>), cu coperta prima. Fiecare <code>src</code> indică <code>/media/{"{id}"}</code>: redirect 302, același watermark al agenției, cache 60 de secunde și 404 când ansamblul nu mai este eligibil.</p>
    <CodeBlock text={developmentExample} label="Exemplu fictiv · GET /developments/{id}" />
  </>;
}
export function DeveloperDocs() {
  const [active, setActive] = useState("introducere");
  useEffect(() => {
    const update = () => {
      let current: string = "introducere";
      for (const [id] of sections) {
        const el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top <= 155) current = id;
      }
      setActive(current);
    };
    window.addEventListener("scroll", update, {passive: true});
    update();
    return () => window.removeEventListener("scroll", update);
  }, []);
  const guide = apiSpec["x-developer-guide"];
  const index = operations.find(o => o.path.includes("/index/"));
  const feed = operations.find(o => o.path.endsWith("/properties"));
  const jump = (id: string) => {setActive(id); document.getElementById(id)?.scrollIntoView({behavior: "instant", block: "start"}); history.replaceState(null, "", `#${id}`);};
  return <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
    <div className="sticky top-[73px] z-30 -mx-4 border-b bg-background px-4 py-3 lg:hidden">
      <Select value={active} onValueChange={jump}><SelectTrigger aria-label="Secțiunea documentației" className="h-11 bg-card"><SelectValue /></SelectTrigger><SelectContent>{sections.map(([id, label]) => <SelectItem key={id} value={id}>{label}</SelectItem>)}</SelectContent></Select>
    </div>
    <div className="grid min-w-0 gap-10 lg:grid-cols-[232px_minmax(0,1fr)] lg:gap-14">
      <aside className="hidden lg:block"><nav aria-label="Cuprins documentație API" className="sticky top-24 max-h-[calc(100vh-110px)] overflow-y-auto py-6">
        <div className="mb-4 flex items-center gap-2 text-xs font-bold uppercase text-gold-dark"><Code2 className="size-4" /> Documentație API</div>
        {sections.map(([id, label]) => <a key={id} href={`#${id}`} onClick={() => setActive(id)} aria-current={active === id ? "location" : undefined} className={`block border-l-2 px-4 py-2 text-sm transition-colors ${active === id ? "border-gold bg-gold-tint font-semibold text-navy" : "border-border text-muted-foreground hover:border-gold hover:text-navy"}`}>{label}</a>)}
        <p className="mt-6 px-4 text-xs text-muted-foreground">API v{apiSpec.info.version} · OpenAPI 3.1</p>
      </nav></aside>
      <div className="min-w-0 pb-12">
        <header className="border-b border-border py-10 sm:py-14">
          <p className="mb-4 flex items-center gap-2 text-sm font-semibold text-gold-dark"><Code2 className="size-5" /> Habitoo / Dezvoltatori</p>
          <h2 className="max-w-3xl text-3xl font-bold leading-tight text-navy sm:text-4xl">API Habitoo pentru portaluri imobiliare</h2>
          <p className="mt-5 max-w-2xl leading-7 text-muted-foreground">Anunțuri, ansambluri, agenți, fotografii și lead-uri. Un contract comun pentru agențiile care aleg portalul tău.</p>
          <div className="mt-7 flex flex-wrap items-center gap-4"><Button asChild className="btn-lift"><a href="/dezvoltatori/openapi.json" target="_blank" rel="noopener noreferrer"><Download /> Descarcă OpenAPI</a></Button><span className="text-xs text-muted-foreground">Versiunea {apiSpec.info.version}</span></div>
        </header>
        <Section id="introducere" title="Introducere"><p>{guide.introduction}</p><p className="text-sm text-muted-foreground">Exemplele sunt ilustrative, generate din scheme; toate identitățile și cheile sunt fictive. API-ul nu este apelat din această pagină.</p></Section>
        <Section id="site-agentie" title="Site-ul propriu al agenției">
          <p>Ai un site pentru agenția ta? Site-ul devine un portal privat al agenției: administratorul îl adaugă și generează cheia direct în Habitoo, fără cereri la suport și fără cheie de index. Feedul site-ului conține doar anunțurile bifate pentru site.</p>
          <ol className="list-decimal space-y-4 pl-6">
            <li>Administratorul agenției intră în <strong>Setări → Portaluri</strong>, la cardul <strong>„Site-ul agenției”</strong>, completează adresa site-ului și numele afișat și lasă site-ul <strong>Activ</strong>.</li>
            <li>Apasă <strong>„Generează cheie”</strong> și copiaz-o. Cheia se afișează o singură dată. Cheile generate anterior rămân valabile.</li>
            <li>Folosește tokenul în <code className="break-words [overflow-wrap:anywhere]">Authorization: Bearer {"{token}"}</code>, cu adresa de bază <code className="break-words [overflow-wrap:anywhere]">https://crm.habitoo.ro/api/public/sites/v1</code>. Cardul afișează adresele pe domeniul din care ai deschis Habitoo; aceasta este adresa când folosești crm.habitoo.ro.</li>
            <li>Verifică totul cu <strong>„Testează conexiunea”</strong> și urmărește lista <strong>„Ultimele accesări”</strong>.</li>
            <li>În fiecare anunț, rândul <strong>„Site-ul agenției — nume afișat”</strong> se bifează sau se debifează ca orice portal. La prima activare se bifează toate anunțurile publicate, iar anunțurile noi sunt bifate implicit. <code>GET /properties</code> conține doar anunțurile bifate; un anunț nebifat întoarce 404 la <code className="break-words [overflow-wrap:anywhere]">GET /properties/{"{id}"}</code>.</li>
            <li>Endpointurile disponibile: <code>GET /properties</code>, <code className="break-words [overflow-wrap:anywhere]">GET /properties/{"{id}"}</code>, <code>GET /agents</code>, <code>POST /contacts</code> și <code>POST /visits</code>. „visits” înseamnă vizualizări ale anunțurilor.</li>
          </ol>
          <CodeBlock text={'curl "https://crm.habitoo.ro/api/public/sites/v1/properties" \\\n  -H "Authorization: Bearer {token}"'} label="curl · Feed pentru site-ul agenției" />
          <div className="border-l-2 border-gold pl-4"><h3 className="mb-3 font-semibold text-navy">Protejează accesul site-ului</h3><ul className="list-disc space-y-3 pl-5 text-sm">
            <li>Cheia se folosește doar pe serverul site-ului, niciodată în cod vizibil în browser.</li>
            <li><strong>„Generează cheie nouă”</strong> invalidează cheia veche. Actualizeaz-o pe serverul site-ului.</li>
            <li><strong>„Revocă accesul”</strong> sau trecerea site-ului pe <strong>Inactiv</strong> oprește accesul site-ului la feed (răspuns 401).</li>
            <li>Partner API (cheile <code>hbpk_</code>) este pentru portaluri care preiau mai multe agenții, nu pentru site-ul unei agenții.</li>
          </ul></div>
        </Section>
        <Section id="pornire" title="Pornire rapidă">{guide.quickStart.map((text, i) => <div key={text}><h3 className="flex gap-3 text-base font-semibold"><span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-gold-tint text-gold-dark">{i+1}</span>{text}</h3>{i === 0 && index && <CodeBlock text={requestExample(index.path, index.method, index.operation)} label="1 · Citește indexul" />}{i === 1 && feed && <CodeBlock text={`# FEED_BASE este valoarea feed.base_url din index\nFEED_BASE="${apiSpec.servers[0]?.url}/api/public/sites/v1"\n${requestExample(feed.path, feed.method, feed.operation)}`} label="2 · Citește prima pagină" />}{i === 2 && feed && <CodeBlock text={responseExample(feed.operation).body} label="3 · Exemplu de inventar JSON" />}</div>)}</Section>
        <Section id="onboarding" title="Onboarding și chei">{guide.onboarding.map(p => <p key={p}>{p}</p>)}</Section>
        <Section id="autentificare" title="Autentificare"><AuthenticationDocs /></Section>
        <Section id="index" title="Indexul agențiilor"><Endpoints match={p => p.includes("/index/")} /></Section>
        <Section id="anunturi" title="Feedul de anunțuri"><p>{guide.recommendations[0]}</p><p>{guide.recommendations[3]}</p><Endpoints match={p => p.includes("/properties")} /><h3 className="pt-4 text-xl font-bold">Toate câmpurile anunțului</h3><p className="text-sm text-muted-foreground">{apiSpec.components.schemas.FeedProperty?.description}</p><FieldTable schema={apiSpec.components.schemas.FeedProperty ?? {}} /></Section>
        <Section id="ansambluri" title="Ansambluri rezidențiale"><DevelopmentsDocs /></Section>
        <Section id="agenti" title="Agenți și agenție"><Endpoints match={p => p.endsWith("/agents") || p.endsWith("/agency")} /></Section>
        <Section id="poze" title="Poze"><p>{guide.recommendations[2]}</p><Endpoints match={p => p.includes("/media/")} /></Section>
        <Section id="xml" title="Feed XML (Kyero v3)"><Endpoints match={p => p.endsWith("feed.xml")} /></Section>
        <Section id="xml-propertybook" title="Feed XML PropertyBook v1.4">
          <p>Un document XML complet pentru fiecare agenție, în formatul PropertyBook v1.4: agenția, agenții responsabili și anunțurile, fiecare legat de agenție și de agent prin ID. Conține exact anunțurile din feedul JSON al aceleiași chei. Formatul se activează per portal, la cerere; URL-ul fiecărei agenții apare în index, în câmpul <code>propertybook_xml_url</code>.</p>
          <p><a href={PROPERTYBOOK_SAMPLE_PATH} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 font-semibold text-navy underline underline-offset-4"><ExternalLink className="size-4" /> Exemplu complet: propertybook-exemplu.xml</a> <span className="text-sm text-muted-foreground">— date fictive, produs de același generator ca feedul real.</span></p>
          <Endpoints match={p => p.endsWith("propertybook.xml")} />
          <h3 className="pt-4 text-xl font-bold text-navy">Maparea câmpurilor anunțului</h3>
          <p className="text-sm text-muted-foreground">{apiSpec.components.schemas.PropertyBookListing?.description}</p>
          <div data-testid="propertybook-schema"><FieldTable schema={apiSpec.components.schemas.PropertyBookListing ?? {}} /></div>
        </Section>
        <Section id="leaduri" title="Trimiterea lead-urilor"><Endpoints match={p => p.endsWith("/contacts")} /></Section>
        <Section id="vizionari" title="Vizualizări"><p className="border-l-2 border-gold pl-4 font-semibold">În acest API, „visits” înseamnă vizualizări ale anunțurilor, nu programări de vizionare.</p><Endpoints match={p => p.endsWith("/visits")} /></Section>
        <Section id="erori" title="Erori și coduri de răspuns"><p>Codurile posibile sunt listate la fiecare endpoint. Erorile JSON urmează exemplul de mai jos; unele răspunsuri au corp gol sau text simplu, conform codului și formatului documentat la fiecare endpoint.</p><CodeBlock text={JSON.stringify({error: "Invalid or revoked API token.", api_version: apiSpec.components.schemas.Error?.properties?.api_version?.const}, null, 2)} label="Exemplu de eroare JSON · 401" /><h3 className="font-semibold">Particularități și limite pentru integrare</h3><ul className="list-disc space-y-3 pl-5 text-sm text-muted-foreground">{apiSpec["x-code-ambiguities"].map(p => <li key={p}>{p}</li>)}</ul></Section>
        <Section id="limite" title="Limite de cereri"><p>{apiSpec.info.description}</p></Section>
        <Section id="practici" title="Bune practici"><ul className="list-disc space-y-4 pl-5">{guide.recommendations.map(p => <li key={p}>{p}</li>)}</ul></Section>
        <Section id="istoric" title="Istoric versiuni">{guide.history.map(v => <div key={v.version}><h3 className="font-semibold">v{v.version} <span className="ml-3 text-sm font-normal text-muted-foreground">{v.date}</span></h3><p className="mt-2">{v.description}</p></div>)}</Section>
        <Section id="contact-tehnic" title="Contact tehnic"><p>Pentru acces pilot, rotirea cheilor și întrebări de integrare:</p><Button asChild variant="outline"><a href={`mailto:${guide.contact}`}>{guide.contact} <ExternalLink /></a></Button></Section>
      </div>
    </div>
  </div>;
}