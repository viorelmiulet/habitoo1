import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

export type BilingualRow = { ro: string; translated: string };
export type BilingualEdit = {
  /** Textul din câmp pentru rândul dat; lipsa = traducerea salvată. */
  drafts: Record<number, string>;
  onChange: (index: number, text: string) => void;
  /** Mesajul de sub rândul a cărui corectură a fost refuzată. */
  issues: Record<number, string>;
};

type Block =
  | { type: "row"; index: number; row: BilingualRow }
  | { type: "gap"; index: number }
  | { type: "table"; index: number; rows: { ro: string[]; translated: string[] }[] };

const cells = (line: string) => line.trim().split("|").slice(1, -1).map((cell) => cell.trim());
const isTableLine = (line: string) => line.trim().startsWith("|");
const isSeparator = (line: string) => /^\|(\s*-+\s*\|)+$/.test(line.trim());

/** Tabelele rămân câte un singur tabel, cu traducerea sub textul românesc, ca în PDF. */
function blocks(rows: readonly BilingualRow[], grouped: boolean): Block[] {
  const out: Block[] = [];
  for (let index = 0; index < rows.length; index += 1) {
    const row = rows[index]!;
    if (grouped && isTableLine(row.ro) && isSeparator(rows[index + 1]?.ro ?? "")) {
      const table: { ro: string[]; translated: string[] }[] = [];
      const start = index;
      while (index < rows.length && isTableLine(rows[index]!.ro)) {
        if (!isSeparator(rows[index]!.ro)) table.push({ ro: cells(rows[index]!.ro), translated: cells(rows[index]!.translated) });
        index += 1;
      }
      index -= 1;
      out.push({ type: "table", index: start, rows: table });
    } else if (row.ro.trim() === "") out.push({ type: "gap", index });
    else out.push({ type: "row", index, row });
  }
  return out;
}

/**
 * BI4: paragrafele contractului față în față (româna în stânga, a doua limbă în dreapta);
 * pe telefon, traducerea vine sub paragraful românesc.
 */
export function BilingualText({
  rows,
  language,
  edit,
  dataTour,
}: {
  rows: readonly BilingualRow[];
  language: { code: string; name: string };
  edit?: BilingualEdit | undefined;
  dataTour?: string;
}) {
  return (
    <div data-tour={dataTour} data-bilingual className="text-[15px] leading-[1.6]">
      <div className="hidden grid-cols-2 gap-6 border-b border-border pb-2 text-xs font-bold uppercase tracking-wide text-muted-foreground md:grid">
        <span>Română</span>
        <span>{language.name}</span>
      </div>
      <div className="max-h-[620px] overflow-auto pt-2">
        {blocks(rows, !edit).map((block) => {
          if (block.type === "gap") return <div key={block.index} className="h-3" />;
          if (block.type === "table") {
            return (
              <div key={block.index} className="my-4 overflow-x-auto">
                <table className="w-full border-collapse text-left">
                  <tbody>
                    {block.rows.map((line, rowIndex) => (
                      <tr key={rowIndex}>
                        {line.ro.map((cell, cellIndex) => {
                          const translated = line.translated[cellIndex];
                          const Cell = rowIndex === 0 ? "th" : "td";
                          return (
                            <Cell key={cellIndex} className={cn("border border-border p-2 align-top", rowIndex === 0 && "bg-muted font-semibold")}>
                              {cell}
                              {translated && translated !== cell ? (
                                <span lang={language.code} className="block text-[13px] font-normal text-muted-foreground">{translated}</span>
                              ) : null}
                            </Cell>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          }
          const { index, row } = block;
          const editable = edit && /\p{L}/u.test(row.ro);
          const problem = edit?.issues[index];
          return (
            <div key={index} data-pair className="grid grid-cols-1 gap-x-6 gap-y-1 py-1 md:grid-cols-2">
              <p className="min-w-0 whitespace-pre-wrap break-words">{row.ro}</p>
              {editable ? (
                <div className="min-w-0 space-y-1">
                  <Textarea
                    lang={language.code}
                    aria-label={`Traducerea paragrafului ${index + 1}`}
                    aria-invalid={problem ? true : undefined}
                    value={edit.drafts[index] ?? row.translated}
                    onChange={(event) => edit.onChange(index, event.target.value)}
                    rows={Math.min(12, Math.max(2, Math.ceil((edit.drafts[index] ?? row.translated).length / 48)))}
                    className={cn("text-[15px] leading-[1.6]", problem && "border-destructive")}
                  />
                  {problem ? <p role="alert" className="text-[13px] text-destructive">{problem}</p> : null}
                </div>
              ) : (
                <p
                  lang={language.code}
                  className="min-w-0 whitespace-pre-wrap break-words border-l-2 border-border pl-3 text-muted-foreground md:border-l-0 md:pl-0 md:text-foreground"
                >
                  {row.translated}
                </p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
