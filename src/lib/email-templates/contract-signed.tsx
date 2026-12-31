import * as React from "react";
import { Text } from "@react-email/components";
import { EmailLayout, PrimaryButton, paragraph, strongText } from "./layout";
import type { TemplateEntry } from "./registry";
import { FINAL_EMAIL_BUTTON } from "../contracts/final-email";

interface ContractSignedProps {
  partyName?: string;
  contractTitle?: string;
  agencyName?: string;
  url?: string;
}

const ContractSignedEmail = ({ partyName, contractTitle, agencyName, url }: ContractSignedProps) => {
  const title = contractTitle || "Contract";
  return (
    <EmailLayout
      preview={`${title} a fost semnat de toate părțile`}
      heading="Contract semnat de toate părțile"
      note="Linkul este personal și permite doar citirea documentului. Nu îl trimite altcuiva."
      // Ajunge la clienții agenției (părțile contractului): fără rândul cu paginile Habitoo.
      social={false}
    >
      <Text style={paragraph}>Bună{partyName ? `, ${partyName}` : ""},</Text>
      <Text style={strongText}>
        Documentul <strong>{title}</strong> a fost semnat de toate părțile.
      </Text>
      {agencyName ? <Text style={paragraph}>Agenție: {agencyName}</Text> : null}
      <Text style={paragraph}>Îl poți vedea și descărca oricând din linkul de mai jos.</Text>
      <PrimaryButton href={url || "https://crm.habitoo.ro"}>{FINAL_EMAIL_BUTTON}</PrimaryButton>
    </EmailLayout>
  );
};

export const template = {
  component: ContractSignedEmail,
  subject: (data) => `Contract semnat: ${(data as ContractSignedProps).contractTitle || "document"}`,
  displayName: "Contract semnat de toate părțile",
  previewData: {
    partyName: "Ana Exemplu",
    contractTitle: "Contract de închiriere – Strada Exemplu 1",
    agencyName: "Agenție demonstrativă",
    url: "https://crm.habitoo.ro/semnare?t=exemplu",
  },
} satisfies TemplateEntry;
