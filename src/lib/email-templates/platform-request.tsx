import { Text } from "@react-email/components";
import { HabitooEmail } from "./habitoo-email";
import type { TemplateEntry } from "./registry";
import type { PlatformRequestEmailData } from "../platform-request-email";

const label = { padding: "6px 12px 6px 0", width: "42%", verticalAlign: "top", fontSize: 13, color: "#5B6472" } as const;
const FOOTER = "Primești acest email deoarece o cerere nouă așteaptă în SuperAdmin.";
const value = { padding: "6px 0", verticalAlign: "top", fontSize: 14, fontWeight: 700, overflowWrap: "anywhere" } as const;

function PlatformRequestEmail(props: Partial<PlatformRequestEmailData>) {
  const data = { subject: "Cerere nouă", heading: "Cerere nouă", rows: [], note: "", actionLabel: "Vezi cererea", actionUrl: "https://crm.habitoo.ro/superadmin", actionNote: "", ...props };
  return <HabitooEmail preview={data.subject} heading={data.heading} actionLabel={data.actionLabel} actionUrl={data.actionUrl} footer={data.actionNote ? `${data.actionNote} ${FOOTER}` : FOOTER}>
    <table role="presentation" cellPadding="0" cellSpacing="0" style={{ borderCollapse: "collapse", width: "100%" }}><tbody>
      {data.rows.map((row) => <tr key={row.label}><td style={label}>{row.label}</td><td style={value}>{row.value}</td></tr>)}
    </tbody></table>
    {data.note ? <Text style={{ whiteSpace: "pre-wrap" }}>{data.note}</Text> : null}
  </HabitooEmail>;
}
export const template = {
  component: PlatformRequestEmail,
  subject: data => (data as Partial<PlatformRequestEmailData>).subject ?? "Cerere nouă",
  displayName: "Cerere către platformă",
  previewData: {
    subject: "Cerere de înscriere: Agenție demonstrativă (CUI 00000000)",
    heading: "Cerere nouă de înscriere",
    rows: [{ label: "Agenție", value: "Agenție demonstrativă" }, { label: "CUI", value: "00000000" }, { label: "Plan cerut și perioadă", value: "Pro · anual" }],
    actionLabel: "Vezi cererea",
    actionUrl: "https://crm.habitoo.ro/superadmin/agencies",
  },
} satisfies TemplateEntry;
