import * as React from "react";

import { Text } from "@react-email/components";

import { EmailLayout, PrimaryButton, link, paragraph, strongText } from "./layout";
import { EXPIRED_CALL_HREF, EXPIRED_CALL_LINE, EXPIRED_DATA_KEPT, expiredHappened } from "../subscription-expiry";

interface SubscriptionExpiredEmailProps {
  appUrl: string;
  agencyName: string;
  fullName?: string;
  /** Data expirării, ISO. */
  expiresAt: string;
  isTrial?: boolean;
}

/** Subiectul emailului de la expirare. */
export function subscriptionExpiredSubject(agencyName: string, isTrial: boolean): string {
  return isTrial
    ? `Perioada gratuită a agenției ${agencyName} s-a încheiat — accesul este oprit`
    : `Abonamentul agenției ${agencyName} a expirat — accesul este oprit`;
}

/** Singurul email de la expirare (AB4): ce s-a întâmplat, accesul este oprit, datele sunt păstrate, telefonul. */
export const SubscriptionExpiredEmail = ({ appUrl, agencyName, fullName, expiresAt, isTrial = false }: SubscriptionExpiredEmailProps) => (
  <EmailLayout
    preview={subscriptionExpiredSubject(agencyName, isTrial)}
    heading={isTrial ? "Perioada gratuită s-a încheiat" : "Abonamentul a expirat"}
    note="Dacă abonamentul a fost activat între timp, poți ignora acest mesaj."
  >
    <Text style={paragraph}>Bună{fullName ? ` ${fullName}` : ""},</Text>
    <Text style={paragraph}>
      {expiredHappened(isTrial, expiresAt)} Agenția: <strong>{agencyName}</strong>.
    </Text>
    <Text style={strongText}>Accesul la aplicație este oprit. {EXPIRED_DATA_KEPT}</Text>
    <Text style={paragraph}>
      <a href={EXPIRED_CALL_HREF} style={link}>{EXPIRED_CALL_LINE}</a>. Poți cere abonamentul și din contul tău de administrator.
    </Text>
    <PrimaryButton href={appUrl}>Alege abonamentul</PrimaryButton>
  </EmailLayout>
);

export default SubscriptionExpiredEmail;
