-- RZ2A: tipul „Contract de rezervare” (kind = 'reservation'): serie proprie pe agenție, numărul scurt tipărit
-- („RZ 12” sau „12”) și șablonul Habitoo. Șablonul rămâne inactiv până la RZ2B, ca tipul să nu apară încă în
-- formular sau în aplicația de telefon. Celelalte tipuri se numerotează exact ca până acum.

ALTER TABLE public.contract_number_series DROP CONSTRAINT IF EXISTS contract_number_series_kind_check;
ALTER TABLE public.contract_number_series ADD CONSTRAINT contract_number_series_kind_check
  CHECK (kind = ANY (ARRAY['commission'::text, 'viewing'::text, 'exclusive_representation'::text, 'reservation'::text]));

CREATE OR REPLACE FUNCTION public.contracts_c2_document_number() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE s text; n integer; used integer; st integer; freed integer;
BEGIN
 NEW.doc_series:=NULL; NEW.doc_number:=NULL;
 IF NEW.kind IN ('commission','viewing','exclusive_representation','reservation') THEN
  PERFORM 1 FROM public.organizations WHERE id=NEW.organization_id FOR UPDATE;
  INSERT INTO public.contract_number_series(organization_id,kind,start_number) VALUES(NEW.organization_id,NEW.kind,1) ON CONFLICT DO NOTHING;
  SELECT series,next_number,coalesce(start_number,1) INTO s,n,st FROM public.contract_number_series WHERE organization_id=NEW.organization_id AND kind=NEW.kind;
  SELECT coalesce(max(doc_number),0) INTO used FROM public.contracts WHERE organization_id=NEW.organization_id AND kind=NEW.kind AND coalesce(doc_series,'')=s AND NOT doc_number_released;
  n:=greatest(n,used+1);
  SELECT min(d.doc_number) INTO freed FROM public.contracts d
   WHERE d.organization_id=NEW.organization_id AND d.kind=NEW.kind AND coalesce(d.doc_series,'')=s AND d.doc_number_released
     AND d.doc_number>=st AND d.doc_number<n
     AND NOT EXISTS(SELECT 1 FROM public.contracts a WHERE a.organization_id=d.organization_id AND a.kind=d.kind
                     AND coalesce(a.doc_series,'')=s AND a.doc_number=d.doc_number AND NOT a.doc_number_released);
  NEW.doc_series:=s;
  IF freed IS NOT NULL THEN
   NEW.doc_number:=freed;
  ELSE
   NEW.doc_number:=n;
   UPDATE public.contract_number_series SET next_number=n+1,updated_at=now() WHERE organization_id=NEW.organization_id AND kind=NEW.kind;
  END IF;
 END IF;
 NEW.data:=coalesce(NEW.data,'{}'::jsonb)||jsonb_build_object('contractNumber',coalesce(NEW.doc_number::text,''),'contractSeries',coalesce(NEW.doc_series,''),'internalContractNumber',NEW.number);
 NEW.body:=replace(replace(replace(coalesce(NEW.body,''),'{{contract.numar_intern}}',NEW.number),'{{contract.serie}}',coalesce(NEW.doc_series,'')),'{{contract.numar}}',coalesce(NEW.doc_number::text,''));
 RETURN NEW;
END $fn$;

CREATE OR REPLACE FUNCTION public.save_contract_number_series(_kind text,_series text,_next_number integer) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE org uuid; used integer; s text;
BEGIN
 org:=public.current_org();
 IF auth.uid() IS NULL OR org IS NULL OR NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=auth.uid() AND organization_id=org AND role='agency_admin') THEN RAISE EXCEPTION 'Doar administratorul agenției poate modifica numerotarea.' USING ERRCODE='42501'; END IF;
 IF _kind IS NULL OR _kind NOT IN ('commission','viewing','exclusive_representation','reservation') OR _next_number IS NULL OR _next_number<1 THEN RAISE EXCEPTION 'Tip sau număr de început invalid.'; END IF;
 s:=btrim(coalesce(_series,''));
 IF length(s)>20 OR s ~ '[[:cntrl:]]' THEN RAISE EXCEPTION 'Seria trebuie să aibă maximum 20 de caractere, fără caractere de control.'; END IF;
 PERFORM 1 FROM public.organizations WHERE id=org FOR UPDATE;
 SELECT coalesce(max(doc_number),0) INTO used FROM public.contracts WHERE organization_id=org AND kind=_kind AND coalesce(doc_series,'')=s AND NOT doc_number_released;
 IF _next_number<=used THEN RAISE EXCEPTION 'Numărul de început trebuie să fie mai mare decât % (ultimul număr folosit în această serie).',used; END IF;
 INSERT INTO public.contract_number_series(organization_id,kind,series,next_number,start_number,updated_by) VALUES(org,_kind,s,_next_number,_next_number,auth.uid())
 ON CONFLICT(organization_id,kind) DO UPDATE SET series=excluded.series,next_number=excluded.next_number,start_number=excluded.start_number,updated_by=excluded.updated_by,updated_at=now();
END $fn$;

-- Numărul scurt se pune înaintea celui lung, fiindcă numele lui îl conține pe al celuilalt.
CREATE OR REPLACE FUNCTION public.contracts_c3_combined_number() RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $fn$
DECLARE formatted text; short text;
BEGIN
 formatted:=CASE WHEN NEW.doc_number IS NULL THEN '' WHEN coalesce(NEW.doc_series,'')='' THEN 'nr. '||NEW.doc_number ELSE 'seria '||NEW.doc_series||' nr. '||NEW.doc_number END;
 short:=CASE WHEN NEW.doc_number IS NULL THEN '' WHEN coalesce(NEW.doc_series,'')='' THEN NEW.doc_number::text ELSE NEW.doc_series||' '||NEW.doc_number END;
 NEW.body:=replace(replace(NEW.body,'{{contract.serie_numar_scurt}}',short),'{{contract.serie_numar}}',formatted);
 NEW.data:=coalesce(NEW.data,'{}'::jsonb)||jsonb_build_object('printedContractNumber',formatted);
 RETURN NEW;
END $fn$;

REVOKE ALL ON FUNCTION public.contracts_c2_document_number() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.save_contract_number_series(text, text, integer) FROM PUBLIC, anon, authenticated;
-- Drepturile rămân cele de până acum (funcție de trigger; fără PUBLIC și fără vizitatori).
GRANT EXECUTE ON FUNCTION public.contracts_c2_document_number() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.save_contract_number_series(text, text, integer) TO authenticated, service_role;

INSERT INTO public.contract_templates (organization_id, kind, name, body, is_active, standard_code)
SELECT NULL, 'reservation', 'Contract de rezervare (șablon Habitoo)', $rz2a$NR. {{contract.serie_numar_scurt}} / DATA: {{contract.data}}
CONTRACT DE REZERVARE APARTAMENT

Art. 1 Părțile contractante:
a) {{agentie.denumire_legala}}, CUI: {{agentie.cui}}, nr. de ordine în Registrul Comerțului {{agentie.registru}}, cu sediul în {{agentie.adresa}}{{rezervare.agentie_contact}}, reprezentată de {{agentie.reprezentant}}, în calitate de {{agentie.functie}}, în calitate de reprezentant vânzător,
și
b) {{client.nume}}, domiciliat(ă) în {{client.adresa}}, identificat(ă) cu {{client.act_tip}} seria {{client.serie}} nr. {{client.numar}}, eliberat(ă) de {{client.emitent}} la data de {{client.data_eliberarii}}, având CNP {{client.cnp}}{{rezervare.cumparator_contact}}, în calitate de cumpărător,
au convenit la încheierea prezentului contract de rezervare asupra imobilului situat în {{rezervare.adresa}}, având următoarele date de identificare:
- {{rezervare.rand_apartament}}
- {{rezervare.rand_carte_funciara}}
- {{rezervare.rand_parcare}}
- {{rezervare.rand_stadiu}}

Art. 2 Se vinde și cota indiviză din părțile comune ale imobilului, precum și cota indiviză corespunzătoare din terenul aferent imobilului, {{rezervare.cota_teren}}. Odată cu imobilul se va vinde și o cotă indiviză din drumul de acces, {{rezervare.cota_drum}}. Apartamentul va fi branșat la următoarele utilități: energie electrică, apă, canalizare, gaze naturale.

Art. 3 La interior, imobilul va dispune de:
- tencuială, glet, lavabil;
- instalații electrice, termice și sanitare;
- întrerupătoare și prize;
- gresie, faianță în bucătărie, baie, holuri, balcon;
- parchet;
- obiecte sanitare în baie;
- centrală proprie de apartament;
- uși interioare;
- tâmplărie PVC cu geam termopan;
- ușă de intrare.

Art. 4 Părțile au convenit că prețul final al apartamentului este de {{rezervare.pret}} EURO{{rezervare.tva}}, echivalent în lei conform cursului BNR din ziua plății. Suma de rezervare prevăzută la art. 5 este inclusă în preț și se deduce integral din acesta. Diferența de preț se achită la termenele stabilite prin actul autentic prevăzut la art. 8, din {{rezervare.sursa_plata}}.
Acest preț se va menține și prelua în antecontractul de vânzare-cumpărare și în contractul de vânzare-cumpărare final.

Art. 5 La data semnării acestui contract, cumpărătorul achită suma de {{rezervare.suma}} EUR, {{rezervare.echivalent_lei}}, {{rezervare.plata_suma}}, denumită în continuare „suma de rezervare”.

Art. 6 Toate taxele notariale, comisioanele și spezele bancare aferente plăților și creditului cumpărătorului și extrasele de informare vor fi suportate de către cumpărător. Costurile radierii ipotecilor și a altor sarcini existente asupra imobilului sunt suportate de vânzător.

Art. 7 Pe toată durata de valabilitate a prezentului contract, vânzătorul se obligă să nu vândă, să nu promită spre vânzare, să nu rezerve altei persoane, să nu greveze cu sarcini noi și să nu închirieze imobilul.

Art. 8 Părțile se obligă să se prezinte la notariatul ales {{rezervare.notariat}}, la data agreată de comun acord, prevăzută la art. 12, și să semneze în formă autentică {{rezervare.act_autentic}} (denumit în continuare „actul autentic”). Suma de rezervare se consideră plată din preț.

Art. 9 În conformitate cu dispozițiile art. 1538-1543 din Codul Civil, părțile inserază următoarele clauze penale și reguli de restituire:
a) În cazul în care vânzătorul va încheia, în perioada de valabilitate a prezentului contract, un antecontract/contract de vânzare-cumpărare cu un terț sau va refuza nejustificat încheierea actului autentic, va fi obligat la restituirea dublului sumei de rezervare, în cel mult 30 de zile, fără alte despăgubiri sau penalități;
b) În cazul în care cumpărătorul/cumpărătoarea va refuza nejustificat încheierea actului autentic, deși vânzătorul și-a îndeplinit obligațiile și l-a notificat în scris cu cel puțin 5 zile lucrătoare înainte, nu va putea cere vânzătorului restituirea sumei de rezervare, această sumă având caracter de daune-interese compensatorii pentru neexecutarea obligației, urmând a fi reținută de către vânzător, fără alte despăgubiri sau penalități;
c) În cazul în care, până la expirarea termenului de la art. 12, vânzătorul nu poate proceda la semnarea actului autentic, inclusiv din cauza lipsei cărții funciare individuale, a nefinalizării lucrărilor de construcție sau a branșamentelor la utilități, vânzătorul va restitui integral suma de rezervare în cel mult 30 de zile și părțile vor fi repuse în situația anterioară;
{{rezervare.clauza_credit}}
{{rezervare.litera_finala}}) În cazul în care actul autentic nu se încheie în termenul de la art. 12 din orice alt motiv care nu este imputabil cumpărătorului, suma de rezervare se restituie integral, în cel mult 30 de zile.

Art. 10 Intermediarul/agenția imobiliară, inclusiv atunci când semnează ca reprezentant al vânzătorului, are rolul de a facilita încheierea prezentului contract între părți, fără ca prin aceasta să dobândească calitatea de parte contractuală sau să preia obligațiile contractuale ale vânzătorului ori cumpărătorului. {{rezervare.comision_cumparator}}

Art. 11 Prezentul contract s-a încheiat la {{rezervare.localitate}}, în 2 (două) exemplare, din care 1 (unul) s-a înmânat fiecărei părți.

Art. 12 Termen de valabilitate
Prezentul contract de rezervare este valabil până la data de {{rezervare.data_act}}, dată stabilită de comun acord pentru perfectarea actului în formă autentică, fără a depăși 60 de zile de la semnare. Prelungirea se face numai prin act adițional scris, iar durata totală, cu tot cu prelungiri, nu poate depăși 60 de zile. În lipsa încheierii actului autentic în termenul menționat, prezentul contract încetează de drept, iar suma de rezervare urmează regulile de la art. 9.

Art. 13 Informare privind protecția datelor (GDPR)
În conformitate cu Regulamentul General privind Protecția Datelor (GDPR), vânzătorul și reprezentantul său, în calitate de operatori, prelucrează datele personale ale cumpărătorului pentru încheierea și executarea prezentului contract (art. 6 alin. (1) lit. b) GDPR) și pentru îndeplinirea obligațiilor legale, inclusiv fiscale (art. 6 alin. (1) lit. c) GDPR).
Datele personale colectate pot include: nume, prenume, adresă, cod numeric personal (CNP), seria și numărul actului de identitate, date de contact (telefon, e-mail).
Datele personale vor fi prelucrate în scopul executării prezentului contract și al programării actului autentic la biroul notarial și pot fi comunicate notarului, băncii finanțatoare, intermediarului și autorităților, în măsura necesară. Datele vor fi păstrate pe durata contractului și ulterior pe durata termenului de prescripție și a termenelor legale de arhivare a documentelor fiscale.
Persoanele vizate au următoarele drepturi:
- Dreptul de acces la datele personale
- Dreptul de rectificare a datelor inexacte
- Dreptul de ștergere a datelor („dreptul de a fi uitat”)
- Dreptul de restricționare a prelucrării
- Dreptul de opoziție la prelucrarea datelor
- Dreptul de portabilitate a datelor
- Dreptul de a depune plângere la Autoritatea Națională de Supraveghere a Prelucrării Datelor cu Caracter Personal (ANSPDCP)
Pentru exercitarea acestor drepturi, cumpărătorul poate contacta reprezentantul vânzătorului la: {{rezervare.agentie_contact_gdpr}}.
Prin semnarea acestui contract, cumpărătorul confirmă că a primit prezenta informare.

Art. 14 Declarația vânzătorului
Vânzătorul, prin reprezentant, declară pe propria răspundere că nu există litigii privind imobilul sau terenul și că imobilul nu este rezervat sau promis altei persoane. Dacă declarația se dovedește neadevărată, cumpărătorul poate denunța contractul printr-o notificare scrisă și primește restituirea integrală a sumei de rezervare, în cel mult 30 de zile.

Art. 15 Notificări, forță majoră și litigii
Notificările se transmit în scris, la adresele de e-mail din art. 1, și se consideră primite în ziua lucrătoare următoare transmiterii.
Forța majoră, dovedită conform legii, exonerează de răspundere partea care o invocă și o notifică în cel mult 5 zile. Dacă, din acest motiv, actul autentic nu se încheie în termenul de la art. 12, suma de rezervare se restituie integral.
Litigiile se soluționează pe cale amiabilă, iar în lipsa unui acord, de instanțele competente potrivit legii.$rz2a$, false, 'rz2_reservation'
WHERE NOT EXISTS (SELECT 1 FROM public.contract_templates WHERE organization_id IS NULL AND standard_code = 'rz2_reservation');
