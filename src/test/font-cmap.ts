import { brotliDecompressSync } from "node:zlib";

/** Tabelul `cmap` dintr-un fișier TTF sau WOFF2, ca să verificăm ce litere conține fontul livrat. */
function cmapTable(file: Buffer): Buffer {
  if (file.toString("latin1", 0, 4) !== "wOF2") {
    const count = file.readUInt16BE(4);
    for (let i = 0; i < count; i++) {
      const at = 12 + i * 16;
      if (file.toString("latin1", at, at + 4) === "cmap") return file.subarray(file.readUInt32BE(at + 8), file.readUInt32BE(at + 8) + file.readUInt32BE(at + 12));
    }
    throw new Error("cmap lipsă");
  }
  const count = file.readUInt16BE(12);
  const compressed = file.readUInt32BE(20);
  let at = 48;
  const base128 = () => {
    let value = 0;
    for (let i = 0; i < 5; i++) {
      const byte = file[at++] ?? 0;
      value = value * 128 + (byte & 0x7f);
      if (!(byte & 0x80)) break;
    }
    return value;
  };
  const tables: { tag: number; size: number }[] = [];
  for (let i = 0; i < count; i++) {
    const flags = file[at++] ?? 0;
    const tag = flags & 0x3f;
    if (tag === 63) at += 4;
    const version = flags >> 6;
    const original = base128();
    // glyf (10) și loca (11) sunt transformate la versiunea 0, hmtx (3) la versiunea 1; restul niciodată.
    const transformed = tag === 10 || tag === 11 ? version === 0 : version !== 0;
    tables.push({ tag, size: transformed ? base128() : original });
  }
  const data = brotliDecompressSync(file.subarray(at, at + compressed));
  let offset = 0;
  for (const table of tables) {
    if (table.tag === 0) return data.subarray(offset, offset + table.size);
    offset += table.size;
  }
  throw new Error("cmap lipsă");
}

/** Codurile de caractere pe care fontul le poate desena. */
export function fontCodepoints(file: Buffer): Set<number> {
  const cmap = cmapTable(file);
  const out = new Set<number>();
  const count = cmap.readUInt16BE(2);
  for (let i = 0; i < count; i++) {
    const sub = cmap.readUInt32BE(4 + i * 8 + 4);
    const format = cmap.readUInt16BE(sub);
    if (format === 4) {
      const segments = cmap.readUInt16BE(sub + 6) / 2;
      const ends = sub + 14;
      const starts = ends + segments * 2 + 2;
      for (let s = 0; s < segments; s++) {
        const end = cmap.readUInt16BE(ends + s * 2);
        const start = cmap.readUInt16BE(starts + s * 2);
        if (start === 0xffff) continue;
        for (let c = start; c <= end; c++) out.add(c);
      }
    } else if (format === 12) {
      const groups = cmap.readUInt32BE(sub + 12);
      for (let g = 0; g < groups; g++) {
        const start = cmap.readUInt32BE(sub + 16 + g * 12);
        const end = cmap.readUInt32BE(sub + 20 + g * 12);
        for (let c = start; c <= end; c++) out.add(c);
      }
    }
  }
  return out;
}
