-- TX2: scoate textele repetate din articolele de blog publicate. Se schimbă numai `content`; adresa, titlul,
-- coperta și published_at rămân neatinse.

-- lista identică de sub fiecare secțiune
UPDATE public.blog_posts
SET content = replace(content, $tx2$

**Listă practică:**

- notează situația actuală în câteva cuvinte clare;
- stabilește cine răspunde de următorul pas;
- alege un termen realist pentru revenire;
- păstrează deciziile importante lângă client sau proprietate.$tx2$, '')
WHERE slug IN ('cum-pornesti-o-agentie-imobiliara-primii-pasi', 'cum-devii-agent-imobiliar-si-cum-arata-o-zi-de-lucru', 'de-la-primul-apel-la-semnare-pasii-unei-vanzari-bine-conduse', 'de-ce-unele-proprietati-se-vand-in-zile-iar-altele-stau-luni', 'negocierea-in-imobiliare-cum-impaci-cumparatorul-cu-vanzatorul', 'crm-imobiliar-ghid-practic-pentru-agentii')
  AND position($tx2$

**Listă practică:**

- notează situația actuală în câteva cuvinte clare;
- stabilește cine răspunde de următorul pas;
- alege un termen realist pentru revenire;
- păstrează deciziile importante lângă client sau proprietate.$tx2$ in content) > 0;

-- paragraful „Procesul devine mai ușor de îmbunătățit…”
UPDATE public.blog_posts
SET content = replace(content, $tx2$

 Procesul devine mai ușor de îmbunătățit atunci când observațiile sunt notate imediat, nu reconstruite la finalul lunii. O discuție scurtă în echipă poate arăta unde se repetă întârzierile și ce informație lipsește. Schimbă un singur lucru odată, urmărește efectul și păstrează regula doar dacă ajută agentul și clientul.$tx2$, '')
WHERE slug IN ('cum-pornesti-o-agentie-imobiliara-primii-pasi', 'cum-devii-agent-imobiliar-si-cum-arata-o-zi-de-lucru', 'de-la-primul-apel-la-semnare-pasii-unei-vanzari-bine-conduse', 'de-ce-unele-proprietati-se-vand-in-zile-iar-altele-stau-luni', 'negocierea-in-imobiliare-cum-impaci-cumparatorul-cu-vanzatorul', 'crm-imobiliar-ghid-practic-pentru-agentii')
  AND position($tx2$

 Procesul devine mai ușor de îmbunătățit atunci când observațiile sunt notate imediat, nu reconstruite la finalul lunii. O discuție scurtă în echipă poate arăta unde se repetă întârzierile și ce informație lipsește. Schimbă un singur lucru odată, urmărește efectul și păstrează regula doar dacă ajută agentul și clientul.$tx2$ in content) > 0;

-- paragraful final „Un proces bun rămâne…”
UPDATE public.blog_posts
SET content = replace(content, $tx2$

Un proces bun rămâne suficient de flexibil pentru oameni, dar suficient de clar pentru ca nimic important să nu fie uitat. Revizuiește-l periodic împreună cu echipa și păstrează doar pașii care ajută cu adevărat conversația și decizia.$tx2$, '')
WHERE slug IN ('cum-pornesti-o-agentie-imobiliara-primii-pasi', 'cum-devii-agent-imobiliar-si-cum-arata-o-zi-de-lucru', 'de-la-primul-apel-la-semnare-pasii-unei-vanzari-bine-conduse', 'de-ce-unele-proprietati-se-vand-in-zile-iar-altele-stau-luni', 'negocierea-in-imobiliare-cum-impaci-cumparatorul-cu-vanzatorul', 'crm-imobiliar-ghid-practic-pentru-agentii')
  AND position($tx2$

Un proces bun rămâne suficient de flexibil pentru oameni, dar suficient de clar pentru ca nimic important să nu fie uitat. Revizuiește-l periodic împreună cu echipa și păstrează doar pașii care ajută cu adevărat conversația și decizia.$tx2$ in content) > 0;

-- articolul despre iPhone: trei propoziții care se repetau în articol, în întrebări sau în articolul despre Android
UPDATE public.blog_posts
SET content = replace(content, $tx2$Pe telefon alegi etapa dintr-o selecție, iar fiecare schimbare rămâne în istoric. Un lead sunat$tx2$, $tx2$Pe telefon o alegi dintr-o selecție, iar schimbarea rămâne în istoric. Un lead sunat$tx2$)
WHERE slug = 'crm-imobiliar-pe-iphone-raspuns-rapid-la-lead-uri'
  AND position($tx2$Pe telefon alegi etapa dintr-o selecție, iar fiecare schimbare rămâne în istoric. Un lead sunat$tx2$ in content) > 0;

UPDATE public.blog_posts
SET content = replace(content, $tx2$schimbi etapa dintr-o selecție. Detalii găsești pe pagina [Habitoo în browserul telefonului]$tx2$, $tx2$schimbi etapa dintr-o selecție. Mai multe vezi pe pagina [Habitoo în browserul telefonului]$tx2$)
WHERE slug = 'crm-imobiliar-pe-iphone-raspuns-rapid-la-lead-uri'
  AND position($tx2$schimbi etapa dintr-o selecție. Detalii găsești pe pagina [Habitoo în browserul telefonului]$tx2$ in content) > 0;

UPDATE public.blog_posts
SET content = replace(content, $tx2$Aplicația Habitoo pentru iPhone urmează să apară în App Store. Va avea aceleași funcții$tx2$, $tx2$Aplicația pentru iPhone va avea aceleași funcții$tx2$)
WHERE slug = 'crm-imobiliar-pe-iphone-raspuns-rapid-la-lead-uri'
  AND position($tx2$Aplicația Habitoo pentru iPhone urmează să apară în App Store. Va avea aceleași funcții$tx2$ in content) > 0;
