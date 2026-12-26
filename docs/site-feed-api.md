# Habitoo — API feed pentru site-uri și portaluri imobiliare

Fundație compatibilă cu modelul ImmoFlux. Habitoo este sursa de adevăr: feedul
expune **doar** ofertele marcate ca publicate și primește înapoi cereri de
contact și vizualizări.

- Versiune: `habitoo-site-feed/1.1`
- Bază: `https://crm.habitoo.ro/api/public/sites/v1`
- Autentificare: `Authorization: Bearer <token>` (acceptat și `Basic` sau
  `X-Habitoo-Feed-Token`, pentru compatibilitate)

Tokenul se generează din CRM: **Setări → Integrări**. Se afișează o singură
dată, se stochează doar ca hash SHA-256 și este legat de o singură agenție.
Fiecare cerere este logată (endpoint, metodă, status, număr de elemente).

## Ce intră în feed

O proprietate apare doar dacă: `publish_status = published`, nu este ștearsă și
are statusul `active`, `reserved` sau `negotiation`. Imaginile apar doar cu
`include_in_publish = true` și `is_confidential = false`. Notele interne,
proprietarul, comisioanele interne și datele altor agenții nu sunt expuse
niciodată.

## Endpointuri

| Metodă | Cale                             | Descriere                                     |
| ------ | -------------------------------- | --------------------------------------------- |
| GET    | `/properties?page=1&per_page=50` | Listă paginată (max. 200/pagină)              |
| GET    | `/properties/{id}`               | O ofertă, după UUID sau referință (`RF-1001`) |
| GET    | `/developments?page=1&per_page=50` | Ansambluri eligibile, paginate (max. 200/pagină) |
| GET    | `/developments/{id}`             | Un ansamblu, după UUID                        |
| GET    | `/agents`                        | Agenții activi, doar câmpuri publice          |
| POST   | `/contacts`                      | Lead din site → contact + lead în pipeline    |
| POST   | `/visits`                        | Raportare vizualizări externe                 |
| GET    | `/visits`                        | Total vizualizări pe proprietate              |
| GET    | `/media/{imageId}`               | Redirect 302 către URL semnat al imaginii     |
| GET    | `/agency`                        | Numele și logo-ul agenției (`{ nume, logo }`) |
| GET    | `/media/agent/{profileId}`       | Redirect 302 către poza agentului (fără token)|
| GET    | `/media/agency/{organizationId}` | Redirect 302 către logo-ul agenției (fără token)|

Câmpul `poza` din `/agents` este un URL absolut stabil
(`{baseUrl}/api/public/sites/v1/media/agent/{profileId}`) sau `null` dacă agentul
nu are poză. `/agency` returnează `{ "data": { "nume", "logo" }, "api_version" }`,
cu `logo` = `{baseUrl}/api/public/sites/v1/media/agency/{organizationId}` sau `null`.
Ambele endpointuri sunt disponibile și pe prefixul `/api/public/portal/v1`. Rutele
media acceptă și extensia `.jpg/.png/.webp`, redirecționează 302 către un URL
semnat valabil 24h și răspund 404 când poza/logo-ul lipsește.

Listele returnează `total`, `per_page`, `current_page`, `last_page`,
`next_page_url`, `prev_page_url`, `from`, `to`, `data`.

### POST /contacts

```json
{
  "nume": "Ana Popa",
  "telefon": "0722000000",
  "email": "ana@example.com",
  "mesaj": "Doresc o vizionare",
  "id": "<property uuid>",
  "source": "habitoo.ro"
}
```

Necesită telefon sau email. Contactul se deduplică pe email/telefon în agenție.
Leadul deschis este reutilizat **doar** pentru exact aceeași combinație
contact + proprietate (sau contact fără proprietate); un lead nu este niciodată
mutat pe altă proprietate. La reutilizare se actualizează `last_interaction_at`
și se adaugă mesajul nou în `notes` — datele existente ale contactului nu sunt
suprascrise. Sursa devine `website` / `website:<source>`, iar acțiunea este auditată.

### POST /visits

```json
{
  "visits": [{ "id": "<property uuid>", "views": 12, "date": "2026-09-06", "source": "habitoo.ro" }]
}
```

Vizualizările se agregă pe zi și sursă printr-o operație atomică în baza de date
(`INSERT ... ON CONFLICT DO UPDATE`), deci raportările simultane nu pierd
incrementări. `date` este validată ca dată calendaristică reală (`2026-99-99`
este respinsă) și acceptată doar în fereastra ultimelor 365 de zile, maximum o zi
în viitor. Proprietățile din altă agenție sunt respinse silențios (`rejected`).

## Paginare — comportament garantat

`page` și `per_page` sunt normalizate: valorile 0, negative sau nenumerice devin
`page=1` / `per_page=50`, iar `per_page` este plafonat la 200. O pagină peste
`last_page` returnează **200** cu `data: []` și metadata consistentă (fără 404),
ca integratorul să poată itera în siguranță.

## URL-uri canonice

În producție linkurile sunt independente de hostul cererii:

- imagine: `https://crm.habitoo.ro/api/public/sites/v1/media/{imageId}`
- ofertă: `https://habitoo.ro/oferta/{propertyId}`

Pe preview/local rămân same-origin, pentru testare.

## `/media/{imageId}` — public intenționat

Acest endpoint este **singurul fără token**, ca portalurile și browserele
vizitatorilor să poată încărca imaginile fără să trimită credențiale la fiecare
cerere. Este restrâns strict: ID-ul trebuie să fie UUID valid, imaginea trebuie
să aibă `include_in_publish = true` și `is_confidential = false`, iar
proprietatea-părinte trebuie să treacă aceeași verificare de eligibilitate ca în
feed. Orice altceva primește 404. Răspunsul este un redirect 302 către un URL
semnat, temporar; nu se expun căi interne de storage sau credențiale.

## Limitări cunoscute

- Rate limit-ul (120 cereri/minut pe token prefix + IP) este **best-effort**, în
  memoria instanței de server — nu este un limiter distribuit. IP-ul este folosit
  doar pentru limitare, nu este stocat.
- Logurile de acces păstrează doar prefixul tokenului și un motiv generic
  (`unauthorized`, `rate_limited`). Tokenul, secretul și headerul `Authorization`
  nu sunt niciodată salvate.
- `token_hash` nu este accesibil utilizatorilor autentificați (grant pe coloane);
  doar service role îl poate citi.
- Câmpurile ImmoFlux fără echivalent real în Habitoo rămân `null`/goale — nu se
  derivează și nu se inventează valori: `pretfaratva` (modelul nu garantează
  prețul fără TVA), `comisioncumparator` (comision intern, nepublic), `caroiaj`,
  `titlu.en`, `descriere.en`, `custom1`, `custom2`, `vecinatati`,
  `eficienta_energetica`, `consum_specific`, `indice_emisii`,
  `consum_energie_regenerabila`, `energy.*`, iar pentru terenuri
  `nrfronturistradale`, `latimedrumacces` (nu există coloane). `frontstradal`
  vine din `properties.street_frontage` (metri) la terenuri. `tipteren` este
  tipul terenului din `properties.destination` (cu `category` ca rezervă), iar
  `clasificareteren` depinde de `properties.category`.
  `portals` provine din publicările active plus convenția de tag `portal:<nume>`.

## Comisionul ofertei — doar portalurile Imobiliare Militari și ClickImob

Feedul citit cu tokenul de index al portalului `imobiliaremilitari` sau
`clickimob` (listă și detaliu) are două câmpuri în plus. Niciun alt portal,
tokenul de site, Partner API sau mvaimobiliare nu le primește: acolo câmpurile
lipsesc cu totul, iar `comisioncumparator` rămâne `null` peste tot. Indexul
agențiilor nu conține oferte, deci nu are aceste câmpuri.

| Câmp | Când are valoare | Formă |
| --- | --- | --- |
| `comision_vanzare` | oferta este de vânzare (`devanzare`) | `{ "text": string, "procent": number \| null }` sau `null` |
| `comision_inchiriere` | oferta este de închiriat (`deinchiriere`) | `{ "text": string, "procent": number \| null }` sau `null` |

- Valoarea este comisionul efectiv al ofertei: comisionul de pe anunț; dacă e
  gol, comisionul implicit al agenției pentru acea tranzacție (vânzare sau
  închiriere); altfel `null`. Un comision propriu al anunțului se aplică ambelor
  tranzacții ale unei oferte de vânzare și închiriere.
- `text` este valoarea introdusă, fără spațiile de la capete.
- `procent` este număr doar când textul conține clar un singur procent: `0%`,
  `0`, `50%`, `2`, `2,5 % + TVA` → `0`, `0`, `50`, `2`, `2.5`. Pentru `1 chirie`,
  intervale (`2-3%`) sau text cu mai multe numere, `procent` este `null` și
  rămâne doar `text`.
- `0` înseamnă fără comision și este diferit de `null` (comision nedeclarat).
- Comisionul de colaborare între agenții nu se trimite niciodată.

### Cum află ClickImob de o schimbare de comision

Feedul nu are ETag, hash sau instantaneu salvat; răspunsurile se construiesc la
fiecare citire (cache privat de 60 de secunde), iar singurul semnal de schimbare
pe ofertă este `datamodificare`.

- Comisionul anunțului se schimbă: `datamodificare` se actualizează ca la orice
  editare a anunțului. Semnalul acesta este comun tuturor portalurilor și exista
  deja; celelalte portaluri recitesc o ofertă al cărei conținut, pentru ele, nu
  s-a schimbat.
- Comisionul implicit al agenției se schimbă: anunțurile nu sunt atinse. Doar în
  feedul ClickImob, o ofertă fără comision propriu are `datamodificare` egală cu
  cea mai nouă dintre modificarea ofertei și modificarea agenției. Celelalte
  portaluri, inclusiv Imobiliare Militari, văd `datamodificare` neschimbată.
- Data agenției se schimbă la orice editare a agenției, nu doar a comisionului,
  deci ClickImob poate reprocesa aceste oferte și fără o schimbare reală.
- Ordinea listei rămâne după modificarea ofertei; o ofertă semnalată astfel nu
  urcă pe prima pagină.

## Sincronizare

Feedul este pull-based: site-ul citește `/properties` periodic și folosește
`datamodificare` pentru a detecta schimbările. Imaginile sunt servite prin
`/media/{imageId}`, deci URL-urile rămân stabile chiar dacă storage-ul rotește
semnăturile.

## Portaluri imobiliare (model generic) — ClickImob

### Baza URL a feedului

Baza canonică rămâne `https://crm.habitoo.ro/api/public/sites/v1`. Prefixul
`/api/public/` este singurul care ocolește autentificarea site-ului publicat;
un alias `/api/sites/v1/*` ar fi blocat înainte de a ajunge la handler, deci nu
îl expunem. Structura răspunsurilor rămâne compatibilă cu modelul ImmoFlux
(`total`, `per_page`, `current_page`, `last_page`, `next_page_url`,
`prev_page_url`, `from`, `to`, `data`).

### Model generic de publicare

- `portal_integrations` — o configurare per agenție și portal: `portal_key`,
  `status` (`not_configured` | `ready` | `active` | `error`), `enabled`,
  `endpoint_url`, `external_agency_id`, `credential_prefix`,
  `credential_secret` (fără grant pentru `authenticated`), `last_sync_at`,
  `last_error`, `last_error_at`, `config`.
- `portal_publications` — publicarea unei oferte pe un portal: `property_id`,
  `portal_key`, `enabled`, `status`, `external_ref`, `last_synced_at`,
  `last_error`.
- Câmpul `portals` din feed provine din publicările active, unit cu tagurile
  legacy `portal:<nume>`. Nicio cheie de portal nu este presupusă în cod.

### Adaptorul ClickImob (doar pregătire)

`src/lib/portals/clickimob.ts` construiește notificarea documentată public:

```
POST https://www.clickimob.ro/api/public/crm-webhook
     ?agency=<agency_uuid>&token=<webhook_token>&provider=immoflux
body: {"id": "<property_id>"}
```

`notifyPropertyChanged` rulează implicit în dry-run: nu se face niciun request
real către ClickImob fără `allowLiveRequests: true`, integrare activă și
credențiale reale. Tokenul este mascat în orice URL folosit pentru diagnostic.
Dependențe externe rămase de confirmat de ClickImob: acceptarea Habitoo ca
provider (astăzi endpointul acceptă `provider=immoflux`), `agency` UUID și
tokenul de webhook.

### Pagina publică a ofertei

Fiecare ofertă publicată are o adresă stabilă pe site: `https://habitoo.ro/oferta/{propertyId}`
(`url` în feed). Pagina CRM rămâne pe `crm.habitoo.ro`; pagina publică citește
strict proprietăți publicate, nearhivate, cu status public, și doar fotografii
`include_in_publish = true` și `is_confidential = false`.

### Câmpuri noi în feed

`nrdormitoare`, `tvainclus`, `referintaexterna`, `strada`, `numarstradal`,
`cod_siruta_judet`, `cod_siruta_uat`, `cod_siruta_localitate`.

Extindere pentru compatibilitate maximă cu maparea ImmoFlux (nume exacte
documentate de ImmoFlux, aceleași în `/properties` și `/properties/{id}`):

| Câmp ImmoFlux      | Sursa Habitoo                                         |
| ------------------ | ----------------------------------------------------- |
| `tip`              | `properties.property_type`                            |
| `mobilat_value`    | `properties.furnishing` (același ca `mobilare_value`) |
| `utilitati_values` | `properties.utilities` (același ca `utilitati`)       |
| `dotari_values`    | `properties.features` (același ca `dotari`)           |

Câmpurile fără echivalent real rămân expuse explicit ca `null`/listă goală, ca
integratorul să vadă contractul complet: `stadiuconstructie_value`,
`tipconstructie_value`, `starefinisaje_value`, `bucatarie_values`,
`eficienta_energetica`, `consum_specific`, `indice_emisii`,
`consum_energie_regenerabila`, `nrfronturistradale`,
`latimedrumacces`, plus cele listate în „Limitări cunoscute”.

## Câmpuri alimentate din secțiunile de detalii ale anunțului

Formularul proprietății are secțiunile Detalii, Suprafețe, Clădire, Utilități,
Finisaje și Dotări (taxonomie apropiată de ImmoFlux, cu denumiri text în
română). Din ele se alimentează:

| Câmp ImmoFlux                                  | Sursa Habitoo                                                                                                                              |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `confort`                                      | `properties.comfort`                                                                                                                       |
| `nrbucatarii`                                  | `properties.kitchens`                                                                                                                      |
| `nrbalcoane`                                   | `properties.balconies`                                                                                                                     |
| `nrgaraje`                                     | `properties.garages`                                                                                                                       |
| `stadiuconstructie`, `stadiuconstructie_value` | `properties.construction_stage`                                                                                                            |
| `structurarezistenta`                          | `properties.building_structure`                                                                                                            |
| `tipconstructie_value`                         | `properties.building_type`                                                                                                                 |
| `starefinisaje_value`                          | `properties.finish_state`                                                                                                                  |
| `bucatarie_values`                             | `properties.kitchen_features`                                                                                                              |
| `mobilat_value` / `mobilare_value`             | `properties.furnishing`                                                                                                                    |
| `incalzire_value`                              | `properties.heating` sau prima valoare din `heating_systems`                                                                               |
| `finisaje`                                     | izolații + pereți + podele + ferestre + jaluzele + rulouri + ușă intrare + uși interior                                                    |
| `dotari`, `dotari_values`                      | `features` + spații adiționale + bucătărie + contorizare + electrocasnice + imobil + amenajare străzi + priveliște + diverse + climatizare |
| `utilitati`, `utilitati_values`                | `properties.utilities`                                                                                                                     |

Restul câmpurilor colectate în formular (destinație, orientare, an renovare,
parcări, geam la baie, bucătărie deschisă, pet friendly, cheia în agenție,
suprafețe pe balcoane/terase/grădină, risc seismic, înălțime S+/D+/P+/M/Pod,
etaje retrase) se stochează în Habitoo, dar nu au un câmp ImmoFlux documentat,
deci nu sunt inventate în feed.

## Tranzacție: vânzare, închiriere sau ambele

O proprietate poate fi listată simultan de vânzare și de închiriere. În formular
există două bife independente („De vânzare”, „De închiriere”), fiecare cu preț și
monedă proprii (`properties.for_sale`, `sale_price`, `sale_currency`,
`for_rent`, `rent_price`, `rent_currency`). `transaction_kind`, `price` și
`currency` rămân sincronizate cu tranzacția principală, pentru compatibilitate
cu filtrele și matching-ul existente.

În feed:

| Câmp                                 | Regulă                                    |
| ------------------------------------ | ----------------------------------------- |
| `devanzare`                          | true doar dacă „De vânzare” este bifat    |
| `deinchiriere`                       | true doar dacă „De închiriere” este bifat |
| `pretvanzare`, `monedavanzare`       | completate doar când vânzarea e activă    |
| `pretinchiriere`, `monedainchiriere` | completate doar când închirierea e activă |

Feedul trimite ambele seturi pe **aceeași** intrare din `/properties` — nu
duplicăm proprietatea. Portalul (ex. ClickImob, prin `mapImmofluxProperty`)
generează din același payload rândurile de care are nevoie. `status` (`active`,
`reserved`, `negotiation`) este independent de tipul de tranzacție.

Feedul iMove rămâne mono-tranzacție (`SALE|RENT`, conform documentației iMove) și
folosește tranzacția principală a proprietății.

## Imospot.ro — API REST cu push direct

Imospot este primul portal integrat prin **push direct**: Habitoo trimite
anunțul, nu așteaptă ca portalul să citească un feed.

- Base URL: `https://www.imospot.ro/api/v1`
- Autentificare: `Authorization: Bearer <cheie API>` — cheia este **emisă de
  Imospot** pentru contul agenției și se salvează criptat în Habitoo
  (`portal_connections.portal_credentials_encrypted`, câmpul `api_key` din
  Superadmin → Portaluri). Habitoo nu generează chei pentru Imospot.
- Idempotență: `external_id`.

| Operație Habitoo | Request                                                            |
| ---------------- | ------------------------------------------------------------------ |
| Publicare        | `POST /listings` (creează sau actualizează)                        |
| Actualizare      | `PUT /listings/{external_id}`, cu fallback `POST /listings` la 404 |
| Retragere        | `DELETE /listings/{external_id}` (anunțul devine `archived`)       |
| Test conexiune   | `GET /account` (validează cheia și afișează creditele)             |

### `external_id`

`HBT-<property.id>-SALE` / `HBT-<property.id>-RENT`. Sursa este UUID-ul intern al
proprietății, nu referința agenției (`reference` poate fi editată, UUID-ul nu).

### Tranzacții

O proprietate cu ambele bife active („De vânzare” + „De închiriere”) generează
**două anunțuri separate**, fiecare cu prețul și moneda tranzacției lui. Sunt
independente la Imospot și se retrag amândouă la debifarea portalului.

### Validare înainte de request (nu așteptăm eroarea API)

`title` ≥ 8 caractere, `description` ≥ 60 caractere, `price` întreg > 0 (prețurile
cu zecimale sunt rotunjite, cu avertisment), `contact.phone` (agent, altfel
telefonul agenției), `location.county` + `location.city`, minimum o imagine
publicabilă (maximum 40). Când ceva lipsește, oferta nu se trimite și
utilizatorul vede motivul exact.

### Erori tratate explicit

`401/403` → cheie invalidă; `422` → câmpurile din `errors`, afișate ca atare;
`404` la `PUT` → se creează prin `POST`; `404` la `DELETE` → anunțul nu exista, nu
e o eroare; `429` → se respectă `Retry-After`, altfel un backoff de 2 secunde.

### Ce NU trimitem

`exclusive`, `zero_commission`, `video_url` și `promotion` nu au echivalent real
în Habitoo, deci lipsesc complet din payload. Nu trimitem id-uri de taxonomie:
Imospot rezolvă oraș/cartier/categorie din text plus coordonate.


## Ansambluri (1.1)

`GET /developments` și `GET /developments/{id}` folosesc aceeași autentificare, paginare și versiune ca `/properties`. Ofertele primesc câmpurile aditive `ansamblu_id` și `piata`. Schema completă, regulile de eligibilitate și retragere, fotografiile și exemplul sunt în secțiunea 10 din [`feed-portaluri-habitoo.md`](./feed-portaluri-habitoo.md#10-ansambluri--extensie-strict-aditivă-11-ans3).
