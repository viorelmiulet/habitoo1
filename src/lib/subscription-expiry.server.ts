/**
 * AB4 — emailul de la expirare: unul singur pe administrator și pe termen expirat. Agențiile vin revendicate din
 * baza de date (`subscription_expired_email_claim`), deci o a doua rulare nu mai are ce trimite; cheia de
 * idempotență păzește și o reluare a aceleiași cereri. Trimiterea este injectată, ca testele să nu trimită nimic.
 */
export type ExpiredOrg = { id: string; name: string; expires_at: string; is_trial?: boolean | null };
export type ExpiredAdmin = { id: string; email: string | null; full_name: string | null };
export type ExpiredEmail = { to: string; subject: string; html: string; text: string; idempotency_key: string };
export type ExpiredEmailDeps = {
  admins: (organizationId: string) => Promise<ExpiredAdmin[]>;
  send: (email: ExpiredEmail) => Promise<void>;
};

export const EXPIRED_EMAIL_APP_URL = "https://crm.habitoo.ro/abonament";

export async function expiredEmail(org: ExpiredOrg, admin: ExpiredAdmin & { email: string }): Promise<ExpiredEmail> {
  const [{ render }, React, { SubscriptionExpiredEmail, subscriptionExpiredSubject }] = await Promise.all([
    import("@react-email/render"),
    import("react"),
    import("@/lib/email-templates/subscription-expired"),
  ]);
  const isTrial = org.is_trial === true;
  const element = React.createElement(SubscriptionExpiredEmail, {
    appUrl: EXPIRED_EMAIL_APP_URL,
    agencyName: org.name,
    ...(admin.full_name ? { fullName: admin.full_name } : {}),
    expiresAt: org.expires_at,
    isTrial,
  });
  const [html, text] = await Promise.all([render(element), render(element, { plainText: true })]);
  return {
    to: admin.email,
    subject: subscriptionExpiredSubject(org.name, isTrial),
    html,
    text,
    idempotency_key: `subscription-expired-${org.id}-${new Date(org.expires_at).toISOString()}-${admin.id}`,
  };
}

export async function sendExpiredEmails(orgs: ExpiredOrg[], deps: ExpiredEmailDeps): Promise<{ emailsSent: number }> {
  let emailsSent = 0;
  for (const org of orgs) {
    const seen = new Set<string>();
    for (const admin of await deps.admins(org.id)) {
      if (!admin.email || seen.has(admin.id)) continue;
      seen.add(admin.id);
      try {
        await deps.send(await expiredEmail(org, { ...admin, email: admin.email }));
        emailsSent += 1;
      } catch {
        // Emailul este best-effort: notificarea din aplicație și ecranul de blocare rămân valabile.
      }
    }
  }
  return { emailsSent };
}
