import { StatusButton } from "@/components/motion";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useRef, useState } from "react";
import {
  Ban,
  Copy,
  Eye,
  EyeOff,
  FileDown,
  FileSignature,
  Languages,
  Loader2,
  PenLine,
  Send,
} from "lucide-react";
import { toast } from "@/components/ui/sonner";
import { toastError } from "@/lib/errors";
import { PageHeader } from "@/components/app/PageHeader";
import { ListSkeleton } from "@/components/app/LoadingState";
import { SectionCard } from "@/components/app/SectionCard";
import { StatusBadge } from "@/components/app/StatusBadge";
import { ConfirmDialog } from "@/components/app/ConfirmDialog";
import { InventoryEditor } from "@/components/app/contracts/InventoryEditor";
import { ContractBodyPreview } from "@/components/app/contracts/ContractBodyPreview";
import { commaDiacritics } from "@/lib/contracts/printed";
import { ContractCheckPanel } from '@/components/app/contracts/ContractCheckPanel';
import { ReservationNotices } from "@/components/app/contracts/ReservationNotices";
import { useCurrentUser } from "@/hooks/use-session";
import { BilingualText } from "@/components/app/contracts/BilingualText";
import { ContractInventoryView } from "@/components/app/contracts/ContractInventoryView";
import { alignText, isBilingualContract, readStoredTranslation } from "@/lib/contracts/bilingual";
import { contractLanguage } from "@/lib/contracts/languages";
import { languageLabel, translationReview, TRANSLATION_NOT_VERIFIED, type CorrectionIssue, type TranslationCorrection } from "@/lib/contracts/translation-edit";
import { gdprNoticeAttached } from "@/lib/contracts/gdpr-notice";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { appHead } from "@/components/app/app-head";
import { formatDateTime } from "@/lib/format";
import { contractKindLabels, contractStatusLabels, contractStatusTone } from "@/lib/contracts/templates";
import type { InventoryItem } from "@/lib/contracts/templates";
import { inventoryHasLocations, withoutInventoryLocations } from "@/lib/contracts/inventory";
import { printedContractNumber } from "@/lib/contracts/numbering";
import { FINAL_PDF_PENDING } from "@/lib/contracts/sign-document";
import { ContractDeletionPanel, DeleteContractButton, RequestContractDeletionButton } from "@/components/app/contracts/ContractDeletion";
import { DELETED_CONTRACT_LABEL, DELETION_REQUESTED_LABEL } from "@/lib/contracts/deletion";
import {
  cancelContract,
  contractDocumentUrl,
  generateContractPdf,
  getContract,
  saveContractTranslation,
  sendForSignature,
  setContractTranslationReview,
  updateContractBody,
  updateContractInventory,
} from "@/lib/contracts.functions";

export const Route = createFileRoute("/_authenticated/app/contracts/$id")({
  head: () => { const title = "Habitoo CRM — document"; const description = "Conținutul contractului, părțile semnatare și fișierele PDF."; const head = appHead(title); return { ...head, meta: [...head.meta, { name: "description", content: description }, { property: "og:title", content: title }, { property: "og:description", content: description }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }; },
  component: ContractDetailPage,
});

function ContractDetailPage() {
  const { id } = Route.useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const fetchContract = useServerFn(getContract);
  const { data: user } = useCurrentUser();
  const runUpdate = useServerFn(updateContractBody);
  const runInventoryUpdate = useServerFn(updateContractInventory);
  const runPdf = useServerFn(generateContractPdf);
  const runSend = useServerFn(sendForSignature);
  const runCancel = useServerFn(cancelContract);
  const runDocUrl = useServerFn(contractDocumentUrl);
  const runTranslationSave = useServerFn(saveContractTranslation);
  const runReview = useServerFn(setContractTranslationReview);
  // BI4: corecturile traducerii, după cheia „secțiune:rând[:câmp]”.
  const [correcting, setCorrecting] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [issues, setIssues] = useState<CorrectionIssue[]>([]);
  const reviewing = useRef(false);

  const [reveal, setReveal] = useState(false);
  const [editing, setEditing] = useState(false);
  const [body, setBody] = useState("");
  const [title, setTitle] = useState("");
  const [editingInventory, setEditingInventory] = useState(false);
  const [inventoryDraft, setInventoryDraft] = useState<InventoryItem[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [links, setLinks] = useState<{ fullName: string; email: string | null; url: string }[]>([]);
  const [cancelOpen, setCancelOpen] = useState(false);

  const detail = useQuery({
    queryKey: ["contract", id, reveal],
    queryFn: () => fetchContract({ data: { id, revealIdData: reveal } }),
  });

  useEffect(() => {
    if (detail.data && !editing) {
      setBody(detail.data.contract.body);
      setTitle(detail.data.contract.title);
    }
  }, [detail.data, editing]);

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["contract", id] });

  const save = useMutation({
    mutationFn: () => runUpdate({ data: { id, body, title } }),
    onSuccess: () => {
      toast.success("Document actualizat.");
      setEditing(false);
      invalidate();
    },
    onError: (e: Error) => toastError(e),
  });

  const saveInventory = useMutation({
    mutationFn: () => runInventoryUpdate({ data: { id, items: inventoryDraft } }),
    onSuccess: () => {
      toast.success("Inventar actualizat.");
      setEditingInventory(false);
      invalidate();
    },
    onError: (e: Error) => toastError(e),
  });

  const saveTranslation = useMutation({
    mutationFn: () => {
      const corrections = Object.entries(drafts).map(([key, translated]): TranslationCorrection => {
        const [section, index, field] = key.split(":");
        return section === "inventory"
          ? { section, index: Number(index), field: field === "notes" ? "notes" : "name", translated }
          : { section: section === "gdprNotice" ? "gdprNotice" : "body", index: Number(index), translated };
      });
      if (!corrections.length) return Promise.resolve({ ok: true as const, changed: 0 });
      return runTranslationSave({ data: { id, corrections } });
    },
    onSuccess: (result) => {
      if (!result.ok) {
        setIssues(result.issues);
        toast.error("Traducerea nu a fost salvată: corectează rândurile marcate.");
        return;
      }
      toast.success(result.changed ? "Traducere actualizată. Verificarea trebuie bifată din nou." : "Nicio schimbare în traducere.");
      setIssues([]);
      setDrafts({});
      setCorrecting(false);
      invalidate();
    },
    onError: (e: Error) => toastError(e),
  });

  const review = useMutation({
    mutationFn: (verified: boolean) => runReview({ data: { id, verified } }),
    onSuccess: (_result, verified) => {
      toast.success(verified ? "Traducerea a fost marcată ca verificată." : "Verificarea traducerii a fost scoasă.");
      invalidate();
    },
    onError: (e: Error) => toastError(e),
    onSettled: () => { reviewing.current = false; },
  });

  const pdf = useMutation({
    mutationFn: async () => {
      const { path } = await runPdf({ data: { id } });
      const { url } = await runDocUrl({ data: { id, path } });
      return url;
    },
    onSuccess: (url) => {
      invalidate();
      if (url) window.open(url, "_blank", "noopener");
      else toast.error("Nu s-a putut deschide documentul.");
    },
    onError: (e: Error) => toastError(e),
  });

  const send = useMutation({
    mutationFn: () => runSend({ data: { id, partyIds: selected } }),
    onSuccess: (result) => {
      setLinks(result.links);
      setSelected([]);
      toast.success("Linkurile de semnare au fost create.");
      invalidate();
    },
    onError: (e: Error) => toastError(e),
  });

  const cancel = useMutation({
    mutationFn: () => runCancel({ data: { id } }),
    onSuccess: () => {
      toast.success("Document anulat.");
      invalidate();
    },
    onError: (e: Error) => toastError(e),
  });

  const openDocument = async (path: string) => {
    try {
      const { url } = await runDocUrl({ data: { id, path } });
      if (url) window.open(url, "_blank", "noopener");
      else toast.error("Nu s-a putut deschide documentul.");
    } catch (e) {
      toastError(e as Error);
    }
  };

  if (detail.isLoading) return <ListSkeleton rows={6} />;
  // CR6: contractul șters nu mai are fișă; administratorul îl găsește în „Contracte șterse”.
  if (detail.isError && detail.error instanceof Error && detail.error.message === DELETED_CONTRACT_LABEL)
    return (
      <div className="space-y-3">
        <p role="status" className="text-sm font-semibold">{DELETED_CONTRACT_LABEL}</p>
        <p className="text-sm text-muted-foreground">Acest contract a fost șters și nu mai poate fi deschis de aici.</p>
        <Button variant="outline" asChild><Link to="/app/contracts">Toate documentele</Link></Button>
      </div>
    );
  if (detail.isError || !detail.data)
    return <p className="text-sm text-destructive">Documentul nu a putut fi încărcat.</p>;

  const { contract, parties, documents, deletion, reservationWarnings, reservationIbanMissing } = detail.data;
  const deletionSubject = {
    title: contract.title, number: contract.number, docSeries: contract.docSeries, docNumber: contract.docNumber, status: contract.status,
    partiesSigned: parties.filter((p) => p.signedAt).length, partiesTotal: parties.length,
  };
  const afterDelete = () => { void navigate({ to: "/app/contracts", search: { status: "all", kind: "all", search: "" } }); };
  const contractData =
    contract.data && typeof contract.data === "object" && !Array.isArray(contract.data)
      ? (contract.data as Record<string, unknown>)
      : {};
  const inventoryData =
    contractData["inventory"] && typeof contractData["inventory"] === "object" && !Array.isArray(contractData["inventory"])
      ? (contractData["inventory"] as Record<string, unknown>)
      : null;
  const inventoryItems = Array.isArray(inventoryData?.["items"])
    ? (inventoryData["items"] as InventoryItem[])
    : [];
  // INV1: locația se mai arată doar la inventarele vechi care o au completată.
  const inventoryLocations = inventoryHasLocations(inventoryItems);
  const unsigned = parties.filter((p) => !p.signedAt);
  const editable = contract.status === "draft";
  // BI4: contract bilingv — eticheta, paragrafele față în față și verificarea traducerii.
  const bilingual = isBilingualContract(contract.data);
  const translation = bilingual ? readStoredTranslation(contract.data) : null;
  const language = contractLanguage(translation?.language);
  const bodyRows = translation
    ? alignText(translation.body.paragraphs, contract.body.replace(/\r\n/g, "\n").split("\n"), translation.labels)
    : null;
  const gdprBody = gdprNoticeAttached(contract.data);
  const gdprRows = translation?.gdprNotice && gdprBody
    ? alignText(translation.gdprNotice.paragraphs, gdprBody.replace(/\r\n/g, "\n").split("\n"), translation.labels)
    : null;
  const translatedItems = translation?.inventory?.items ?? [];
  const translatedItem = (item: InventoryItem, index: number) => {
    const found = translatedItems[index];
    return found && found.source.name === item.name && found.source.condition === item.condition && found.source.notes === item.notes ? found : null;
  };
  const reviewed = translationReview(contract.data);
  const sendBlocked = bilingual && !reviewed;
  const editFor = (section: "body" | "gdprNotice") => correcting ? {
    drafts: Object.fromEntries(Object.entries(drafts).flatMap(([key, text]) => {
      const [name, index] = key.split(":");
      return name === section ? [[Number(index), text]] : [];
    })),
    onChange: (index: number, text: string) => setDrafts((current) => ({ ...current, [`${section}:${index}`]: text })),
    issues: Object.fromEntries(issues.filter((item) => item.section === section).map((item) => [item.index, item.message])),
  } : undefined;
  const inventoryIssue = (index: number, field: "name" | "notes") =>
    issues.find((item) => item.section === "inventory" && item.index === index && item.field === field)?.message;

  return (
    <div className="space-y-5">
      <ContractCheckPanel key={id} id={id} />
      <ReservationNotices warnings={reservationWarnings} ibanMissing={reservationIbanMissing} admin={user?.role === "agency_admin"} />
      {contract.finalPending ? (
        <p role="status" className="rounded-[14px] border border-border bg-muted px-4 py-3 text-sm font-medium text-foreground">
          {FINAL_PDF_PENDING}
        </p>
      ) : null}
      <ContractDeletionPanel contractId={id} contract={deletionSubject} deletion={deletion} onDeleted={afterDelete} />
      <PageHeader
        backTo="/app/contracts"
        backLabel="Toate documentele"
        eyebrow={`${contractKindLabels[contract.kind] ?? "Document"}${contract.propertyReference ? ` · ${contract.propertyReference}` : ""}`}
        title={commaDiacritics(contract.title)}
        description={`${contract.number ? `${contract.number} · ` : ""}${contract.docNumber != null ? `${printedContractNumber(contract.docSeries, contract.docNumber)} · ` : ""}Creat la ${formatDateTime(contract.createdAt)}${contract.signedAt ? ` · semnat la ${formatDateTime(contract.signedAt)}` : ""}`}
        meta={
          <>
            <StatusBadge dot tone={contractStatusTone[contract.status] ?? "neutral"}>
              {contractStatusLabels[contract.status] ?? contract.status}
            </StatusBadge>
            {bilingual ? (
              <StatusBadge tone="info">{languageLabel(translation?.language) ?? "Bilingv"}</StatusBadge>
            ) : null}
            {deletion.open ? <StatusBadge tone="warning">{DELETION_REQUESTED_LABEL}</StatusBadge> : null}
          </>
        }
        actions={
          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap [&>*]:h-11 [&>*]:w-full sm:[&>*]:h-10 sm:[&>*]:w-auto">
            <Button variant="outline" asChild>
              <Link to="/app/comisioane" search={{ nou: true, contract: id }}>Adaugă comision</Link>
            </Button>
            <Button data-tour="contract-pdf" variant="outline" onClick={() => pdf.mutate()} disabled={pdf.isPending}>
              {pdf.isPending ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <FileDown className="size-4" />
              )}
              PDF
            </Button>
            {editable ? (
              <Button data-tour="contract-edit" aria-pressed={editing} variant="outline" disabled={correcting} onClick={() => setEditing((v) => !v)}>
                <PenLine className="size-4" /> {editing ? "Renunță" : "Editează textul"}
              </Button>
            ) : null}
            {editable && translation && language && bodyRows ? (
              <Button
                aria-pressed={correcting}
                variant="outline"
                disabled={editing || editingInventory || saveTranslation.isPending}
                onClick={() => { setCorrecting((v) => !v); setDrafts({}); setIssues([]); }}
              >
                <Languages className="size-4" /> {correcting ? "Renunță la corecturi" : "Corectează traducerea"}
              </Button>
            ) : null}
            {contract.status !== "cancelled" && contract.status !== "signed" ? (
              <Button variant="outline" onClick={() => setCancelOpen(true)}>
                <Ban className="size-4" /> Anulează
              </Button>
            ) : null}
            {deletion.canDelete ? (
              <DeleteContractButton contractId={id} contract={deletionSubject} onDeleted={afterDelete} />
            ) : !deletion.open ? (
              <RequestContractDeletionButton contractId={id} title={contract.title} />
            ) : null}
          </div>
        }
      />

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <SectionCard
          title="Conținutul documentului"
          icon={FileSignature}
          action={
            editing ? (
              <StatusButton size="sm" onClick={() => save.mutate()} disabled={save.isPending} pending={save.isPending} failed={save.isError}>
                Salvează
              </StatusButton>
            ) : correcting ? (
              <StatusButton size="sm" onClick={() => saveTranslation.mutate()} disabled={saveTranslation.isPending} pending={saveTranslation.isPending} failed={saveTranslation.isError}>
                Salvează traducerea
              </StatusButton>
            ) : null
          }
        >
          {bilingual && !bodyRows ? (
            <p role="alert" className="mb-3 rounded-[12px] border border-gold/40 bg-gold-tint p-3 text-sm">
              Traducerea acestui contract lipsește sau nu mai corespunde textului. Salvează din nou textul românesc ca să fie retradus.
            </p>
          ) : null}
          {correcting && issues.length > 0 ? (
            <ul role="alert" className="mb-3 space-y-1 rounded-[12px] border border-destructive/40 bg-danger-tint p-3 text-sm text-destructive">
              {issues.map((item) => <li key={`${item.section}:${item.index}:${item.field ?? ""}`}>{item.message}</li>)}
            </ul>
          ) : null}
          {editing ? (
            <div className="space-y-3">
              <Input value={title} onChange={(e) => setTitle(e.target.value)} />
              <Textarea
                value={body}
                onChange={(e) => setBody(e.target.value)}
                className="min-h-[520px] font-mono text-xs"
              />
              {bilingual ? (
                <p className="text-[13px] text-muted-foreground">
                  La salvare se retraduc doar paragrafele pe care le-ai schimbat. Corecturile făcute la celelalte rămân, iar „Am verificat traducerea” trebuie bifată din nou.
                </p>
              ) : null}
            </div>
          ) : bodyRows && language ? (
            <BilingualText dataTour="contract-body" rows={bodyRows} language={language} edit={editFor("body")} />
          ) : (
            <ContractBodyPreview body={contract.body} />
          )}
        </SectionCard>
        {gdprBody ? (
          <SectionCard title="Notă de informare GDPR" description="Anexă la final, pe pagină nouă, semnată pentru primire de fiecare parte.">
            {gdprRows && language ? (
              <BilingualText rows={gdprRows} language={language} edit={editFor("gdprNotice")} />
            ) : (
              <ContractBodyPreview body={gdprBody} />
            )}
          </SectionCard>
        ) : null}

          {inventoryData?.["included"] === true ? (
            <SectionCard
              title="Anexa 1 — Inventar imobil"
              description={`${inventoryItems.length} articole inventariate`}
              action={editable ? (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={correcting}
                  onClick={() => {
                    if (editingInventory) {
                      setEditingInventory(false);
                    } else {
                      setInventoryDraft(withoutInventoryLocations(inventoryItems));
                      setEditingInventory(true);
                    }
                  }}
                >
                  <PenLine className="size-4" /> {editingInventory ? "Renunță" : "Editează"}
                </Button>
              ) : null}
            >
              {editingInventory ? (
                <div className="space-y-4">
                  <InventoryEditor items={inventoryDraft} onChange={setInventoryDraft} />
                  <Button onClick={() => saveInventory.mutate()} disabled={saveInventory.isPending}>
                    {saveInventory.isPending ? <Loader2 className="size-4 animate-spin" /> : null}
                    Salvează inventarul
                  </Button>
                </div>
              ) : (
                <ContractInventoryView
                  items={inventoryItems}
                  showLocations={inventoryLocations}
                  languageCode={language?.code}
                  translated={translation ? translatedItem : undefined}
                  correction={correcting ? {
                    value: (index, field) => drafts[`inventory:${index}:${field}`],
                    onChange: (index, field, text) => setDrafts((current) => ({ ...current, [`inventory:${index}:${field}`]: text })),
                    issue: inventoryIssue,
                  } : undefined}
                />
              )}
            </SectionCard>
          ) : null}

        <div className="space-y-5">
          {bilingual ? (
            <SectionCard title="Traducere" icon={Languages} description={languageLabel(translation?.language) ?? undefined}>
              <div className="flex items-start gap-3">
                <Checkbox
                  id="translation-verified"
                  className="mt-0.5"
                  checked={reviewed !== null}
                  disabled={!editable || !translation || correcting || editing || review.isPending}
                  onCheckedChange={(checked) => {
                    if (reviewing.current) return;
                    reviewing.current = true;
                    review.mutate(checked === true);
                  }}
                />
                <div className="min-w-0">
                  <label htmlFor="translation-verified" className="text-sm font-semibold">Am verificat traducerea</label>
                  <p className="text-[13px] text-muted-foreground break-words">
                    {reviewed
                      ? `Verificată de ${reviewed.verifiedByName} la ${formatDateTime(reviewed.verifiedAt)}.`
                      : editable
                        ? "Citește traducerea și bifează. Fără bifă, contractul nu poate fi trimis la semnat. Orice schimbare a textului sau a traducerii o anulează."
                        : "Traducerea nu a fost verificată."}
                  </p>
                  {!editable ? (
                    <p className="text-[13px] text-muted-foreground">După trimiterea la semnat, textul și traducerea nu mai pot fi schimbate.</p>
                  ) : null}
                </div>
              </div>
            </SectionCard>
          ) : null}
          <SectionCard
            title="Părți semnatare"
            action={
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setReveal((v) => !v)}
                aria-label={reveal ? "Ascunde datele actului" : "Afișează datele actului"}
              >
                {reveal ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              </Button>
            }
          >
            <ul data-tour="contract-parties" className="space-y-3">
              {parties.map((p) => (
                <li key={p.id} className="rounded-[14px] border border-border bg-card p-4">
                  <div className="flex items-start gap-2">
                    {!p.signedAt && contract.status !== "cancelled" ? (
                      <Checkbox
                        checked={selected.includes(p.id)}
                        onCheckedChange={(checked) =>
                          setSelected((prev) =>
                            checked ? [...prev, p.id] : prev.filter((v) => v !== p.id),
                          )
                        }
                        aria-label={`Selectează ${p.fullName}`}
                        className="mt-0.5"
                      />
                    ) : null}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">{commaDiacritics(p.fullName)}</p>
                      <p className="text-[13px] text-muted-foreground">{p.roleLabel}</p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {p.cnp ? `CNP ${p.cnp}` : "CNP nespecificat"}
                        {p.idSeries || p.idNumber
                          ? ` · act ${p.idSeries ?? "—"} ${p.idNumber ?? ""}`
                          : ""}
                      </p>
                      {p.email ? (
                        <p className="truncate text-xs text-muted-foreground">{p.email}</p>
                      ) : null}
                    </div>
                    {p.signedAt ? (
                      <StatusBadge tone="success">Semnat</StatusBadge>
                    ) : p.hasPendingLink ? (
                      <StatusBadge tone="warning">Link trimis</StatusBadge>
                    ) : (
                      <StatusBadge>În așteptare</StatusBadge>
                    )}
                  </div>
                  {p.signedAt ? (
                    <p className="mt-2 text-[11px] text-muted-foreground">
                      {formatDateTime(p.signedAt)}
                      {p.signatureIp ? ` · IP ${p.signatureIp}` : ""}
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>

            {unsigned.length > 0 && contract.status !== "cancelled" ? (
              <Button
                data-tour="contract-send"
                className="mt-4 h-11 w-full sm:h-10"
                onClick={() => send.mutate()}
                disabled={selected.length === 0 || send.isPending || sendBlocked}
              >
                {send.isPending ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Send className="size-4" />
                )}
                Trimite la semnat
              </Button>
            ) : null}
            {sendBlocked && unsigned.length > 0 && contract.status !== "cancelled" ? (
              <p className="mt-2 text-[13px] text-muted-foreground">{TRANSLATION_NOT_VERIFIED}</p>
            ) : null}
          </SectionCard>

          {links.length > 0 ? (
            <SectionCard title="Linkuri de semnare" description="Valabile 7 zile, o singură dată.">
              <ul className="space-y-2">
                {links.map((l) => (
                  <li key={l.url} className="space-y-1 rounded-[14px] border border-border bg-card p-4">
                    <p className="text-sm font-semibold">{l.fullName}</p>
                    <p className="text-xs text-muted-foreground">
                      {l.email ? `Trimis pe email la ${l.email}` : "Fără email — trimite manual"}
                    </p>
                    <div className="flex items-center gap-2">
                      <Input readOnly value={l.url} className="h-10 min-w-0 rounded-[10px] text-xs" />
                      <Button
                        size="sm"
                        variant="ghost"
                        className="size-11 shrink-0 sm:size-10"
                        aria-label="Copiază linkul"
                        onClick={() => {
                          navigator.clipboard.writeText(l.url);
                          toast.success("Link copiat.");
                        }}
                      >
                        <Copy className="size-4" />
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            </SectionCard>
          ) : null}

          <SectionCard title="Fișiere PDF">
            {contract.finalPending ? (
              <p className="mb-2 text-sm text-muted-foreground">{FINAL_PDF_PENDING}</p>
            ) : null}
            {documents.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Generează PDF-ul pentru a-l atașa proprietății și contactului.
              </p>
            ) : (
              <ul className="space-y-2">
                {documents.map((d) => (
                  <li key={d.id} className="flex min-h-11 items-center gap-2 text-sm">
                    <FileDown className="size-4 shrink-0 text-muted-foreground" />
                    <button
                      type="button"
                      className="min-w-0 flex-1 truncate text-left hover:underline"
                      onClick={() => openDocument(d.path)}
                    >
                      {d.kind === "signed" ? "Document semnat" : "Document nesemnat"} ·{" "}
                      {formatDateTime(d.createdAt)}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>

          {contract.propertyId ? (
            <SectionCard title="Legături">
              <Link
                to="/app/properties/$id"
                params={{ id: contract.propertyId }}
                className="text-sm text-primary hover:underline"
              >
                {contract.propertyTitle ?? "Vezi proprietatea"}
              </Link>
            </SectionCard>
          ) : null}
        </div>
      </div>

      <ConfirmDialog
        open={cancelOpen}
        onOpenChange={setCancelOpen}
        title="Anulezi documentul?"
        description="Linkurile de semnare active vor fi invalidate. Documentul rămâne în listă cu starea „Anulat”."
        confirmLabel="Anulează documentul"
        onConfirm={() => cancel.mutate()}
      />
    </div>
  );
}
