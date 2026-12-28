/** CV0 — pașii de după creare, prin funcțiile reale ale site-ului: trimitere la semnat, semnare, anulare, editare. */
import { deflateSync } from "node:zlib";
import { actAs, AGENT_A, partiesOf } from "./world";

type Fn<T> = (input: { data: unknown }) => Promise<T>;
const site = async () => (await import("@/lib/contracts.functions")) as unknown as Record<string, Fn<never>>;
const signing = async () => (await import("@/lib/contracts-sign.functions")) as unknown as Record<string, Fn<never>>;
/** Rulează o operație și întoarce mesajul pe care îl vede omul când este refuzată. */
export async function refusal(run: () => Promise<unknown>): Promise<string | null> {
  try { await run(); return null; } catch (error) { return error instanceof Error ? error.message : String(error); }
}

export type Link = { partyId: string; fullName: string; email: string | null; url: string; token: string };
/** „Trimite la semnat”: întoarce linkurile, cu tokenul fiecăruia. */
export async function send(contractId: string, options: { userId?: string; partyIds?: string[]; inPerson?: boolean } = {}): Promise<Link[]> {
  const userId = options.userId ?? AGENT_A;
  actAs(userId);
  const partyIds = options.partyIds ?? (await partiesOf(contractId)).map((party) => party.id);
  let links: Omit<Link, "token">[];
  if (options.inPerson) {
    // „Semnează pe loc” există doar în aplicația de telefon; aceeași funcție de bază, cu livrarea „pe loc”.
    const { sendForSignatureCore } = await import("../core.server");
    const { renderAndStorePdf } = await import("@/lib/contracts.functions");
    const { cv0 } = await import("./state");
    links = (await sendForSignatureCore(cv0.context as never, { id: contractId, partyIds, delivery: "in_person" }, renderAndStorePdf)).links;
  } else {
    links = (await ((await site())["sendForSignature"] as Fn<{ links: Omit<Link, "token">[] }>)({ data: { id: contractId, partyIds } })).links;
  }
  return links.map((link) => ({ ...link, token: new URL(link.url).searchParams.get("t")! }));
}

/** O semnătură desenată: PNG real, 320×110, cu o linie ondulată. */
export function signaturePng(seed = 1): string {
  const width = 320, height = 110;
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let x = 12; x < width - 12; x += 1) {
    const y = Math.round(height / 2 + Math.sin(x / (9 + seed)) * 24 + Math.sin(x / 31) * 14 + ((x * 7919 * seed) % 5) - 2);
    for (let dy = -1; dy <= 1; dy += 1) {
      const row = Math.min(height - 1, Math.max(0, y + dy));
      const at = row * (width * 4 + 1) + 1 + x * 4;
      raw[at] = 16; raw[at + 1] = 24; raw[at + 2] = 64; raw[at + 3] = 255;
    }
  }
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (bytes: Buffer) => { let c = 0xffffffff; for (const b of bytes) c = crcTable[(c ^ b) & 0xff]! ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
    const length = Buffer.alloc(4); length.writeUInt32BE(data.length);
    const sum = Buffer.alloc(4); sum.writeUInt32BE(crc(body));
    return Buffer.concat([length, body, sum]);
  };
  const header = Buffer.alloc(13); header.writeUInt32BE(width, 0); header.writeUInt32BE(height, 4); header[8] = 8; header[9] = 6;
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", header), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
  return `data:image/png;base64,${png.toString("base64")}`;
}

/** Semnatarul deschide linkul (fără cont) și semnează. */
export async function sign(token: string, seed = 1): Promise<{ ok: boolean }> {
  return ((await signing())["submitSignature"] as Fn<{ ok: boolean }>)({ data: { token, signaturePngBase64: signaturePng(seed), agreed: true } });
}
/** Ce vede semnatarul când deschide linkul. */
export async function openLink(token: string) {
  return ((await signing())["getSignatureRequest"] as Fn<{ state: string; hasDocument?: boolean; final?: boolean; pendingSignatures?: boolean; finalByEmail?: boolean }>)({ data: { token } });
}
export async function linkDocument(token: string, mode: "view" | "download" = "view") {
  return ((await signing())["getSignatureDocumentUrl"] as Fn<{ url: string | null; error: string | null }>)({ data: { token, mode } });
}
export async function cancel(contractId: string, userId = AGENT_A) {
  actAs(userId);
  return ((await site())["cancelContract"] as Fn<{ ok: boolean }>)({ data: { id: contractId } });
}
export async function editBody(contractId: string, body: string, title: string, userId = AGENT_A) {
  actAs(userId);
  return ((await site())["updateContractBody"] as Fn<{ ok: boolean }>)({ data: { id: contractId, body, title } });
}
export async function editInventory(contractId: string, items: unknown[], userId = AGENT_A) {
  actAs(userId);
  return ((await site())["updateContractInventory"] as Fn<{ ok: boolean }>)({ data: { id: contractId, items } });
}
export async function reviewTranslation(contractId: string, verified = true, userId = AGENT_A) {
  actAs(userId);
  return ((await site())["setContractTranslationReview"] as Fn<unknown>)({ data: { id: contractId, verified } });
}
export async function regeneratePdf(contractId: string, userId = AGENT_A) {
  actAs(userId);
  return ((await site())["generateContractPdf"] as Fn<unknown>)({ data: { id: contractId } });
}
