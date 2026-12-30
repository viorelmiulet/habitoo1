// Words the CRM still sends in English, said in Romanian on the phone. The operations and what they do stay the same.
const WORDS: Record<string, string> = {
  "Lead-uri fără follow-up": "Lead-uri fără revenire",
  "Task-uri": "Sarcini",
  Task: "Sarcină",
};

/** The phone's wording for a label that came from the CRM; any other label passes unchanged. */
export const roLabel = (label: string): string => WORDS[label] ?? label;
