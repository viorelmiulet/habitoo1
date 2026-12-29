// AB4 — fără cele 5 zile de după expirare: starea abonamentului, banda dinaintea expirării, mesajele cu telefonul
// Habitoo (ecran, aplicația de telefon, notificare, email) și emailul unic. Numai date inventate; niciun email real.
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CONTACT_PHONE, CONTACT_PHONE_DISPLAY, WHATSAPP_URL } from "@/components/marketing/structured-data";
import * as subscription from "@/lib/subscription";
import { EXPIRY_WARNING_DAYS, expiryWarning, subscriptionState, subscriptionSummary } from "@/lib/subscription";
import { expiredAccessContent, expiredAccessMessage, expiredNotice, expiryDate } from "@/lib/subscription-expiry";
import { ORG_BLOCKED_CODE, ORG_BLOCKED_MESSAGES, orgBlockedError, orgBlockedMessage, parseOrgBlocked } from "@/lib/org-access";
import { parseSignInBlock, signInDecision } from "@/lib/mobile-sign-in";
import { isOperationalAgency } from "@/lib/superadmin-status";
import { subscriptionBannerState } from "@/components/app/SubscriptionBanner";
import { trialBannerState } from "@/components/app/TrialBanner";
import { sendExpiredEmails, type ExpiredEmail } from "@/lib/subscription-expiry.server";
import type { CurrentUser } from "@/hooks/use-session";

const NOW = new Date("2026-12-29T10:00:00.000Z").getTime();
const MINUTE = 60_000, DAY = 86_400_000;
const at = (offset: number) => new Date(NOW + offset).toISOString();
const EXPIRED_AT = "2026-12-28T21:30:00.000Z"; // 28.12.2026, 23:30 ora României
const CALL = "Sună la 0767 941 512 pentru activare";

const rows = vi.hoisted(() => ({ profile: null as unknown, roles: [] as { role: string }[], org: null as unknown }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => {
      const result = () => (table === "profiles" ? { data: rows.profile } : table === "user_roles" ? { data: rows.roles } : { data: rows.org });
      // Citirea rolurilor se așteaptă direct după `eq`; celelalte două se încheie cu `maybeSingle`.
      const filtered = () => Object.assign(Promise.resolve(result()), { maybeSingle: async () => result() });
      return { select: () => ({ eq: filtered }) };
    },
  },
}));

type OrgRow = Partial<{ subscription_term: string | null; subscription_expires_at: string | null; subscription_grace_until: string | null; is_trial: boolean | null }>;
const user = (org: OrgRow | null, extra: Partial<CurrentUser> = {}) => ({ isSuperadmin: false, isAdmin: true, organization: org, ...extra }) as unknown as CurrentUser;

describe("AB4: starea abonamentului", () => {
  it("cu un minut înainte de expirare este activ, la un minut după este expirat — abonament și perioadă gratuită", () => {
    for (const term of ["30d", "trial_90d"]) {
      expect(subscriptionState({ subscription_expires_at: at(MINUTE) }, NOW).kind, term).toBe("active");
      expect(subscriptionState({ subscription_expires_at: at(-MINUTE) }, NOW).kind, term).toBe("expired");
      expect(subscriptionSummary({ subscription_expires_at: at(-MINUTE), subscription_term: term }, NOW)).toMatchObject({ status: "expired", detail: null, tone: "danger" });
    }
    expect(subscriptionState({ subscription_expires_at: at(-4 * DAY) }, NOW).kind).toBe("expired");
  });

  it("agenția fără termen nu expiră", () => {
    expect(subscriptionState({ subscription_expires_at: null }, NOW)).toEqual({ kind: "none" });
    expect(subscriptionSummary({ subscription_expires_at: null }, NOW).status).toBe("unlimited");
    expect(expiryWarning({ subscription_expires_at: null }, NOW)).toBeNull();
  });

  it("numai agenția care a păstrat cele 5 zile anunțate mai apare „în perioada de grație”, cât îi rămâne timp", () => {
    const kept = { subscription_expires_at: at(-2 * DAY), subscription_grace_until: at(3 * DAY), subscription_term: "30d" };
    expect(subscriptionState(kept, NOW)).toMatchObject({ kind: "grace", daysLeft: 3 });
    expect(subscriptionSummary(kept, NOW).detail).toBe("în perioada de grație, 3 zile rămase");
    expect(isOperationalAgency({ status: "active", ...kept }, NOW)).toBe(true);
    // După cele 5 zile și după o reînnoire urmată de altă expirare: regula nouă.
    expect(subscriptionState({ ...kept, subscription_grace_until: at(-MINUTE) }, NOW).kind).toBe("expired");
    expect(subscriptionState({ subscription_expires_at: at(-MINUTE), subscription_grace_until: at(-20 * DAY) }, NOW).kind).toBe("expired");
    expect(subscriptionSummary({ subscription_expires_at: at(-2 * DAY), subscription_term: "30d" }, NOW).detail).toBeNull();
    expect(isOperationalAgency({ status: "active", subscription_expires_at: at(-MINUTE) }, NOW)).toBe(false);
  });

  it("numărul de zile de după expirare nu mai există în cod", () => {
    expect("GRACE_DAYS" in subscription).toBe(false);
    for (const file of ["src/lib/subscription.ts", "src/routes/api/public/cron/subscriptions.ts", "src/components/app/SubscriptionBanner.tsx", "src/components/app/OrgBlocked.tsx"]) {
      expect(readFileSync(file, "utf8"), file).not.toMatch(/GRACE_DAYS|subscription-grace|încă 5 zile|rămâne funcțional/);
    }
  });
});

describe("AB4: banda dinaintea expirării", () => {
  const paid = (days: number) => user({ subscription_term: "12m", subscription_expires_at: at(days * DAY), is_trial: false });
  const trial = (days: number, extra: Partial<CurrentUser> = {}) => user({ subscription_term: "trial_90d", subscription_expires_at: at(days * DAY), is_trial: true }, extra);

  it("cu 8 zile înainte nu apare; cu 7 zile și cu o zi înainte apare, cu data și urmarea", () => {
    expect(EXPIRY_WARNING_DAYS).toBe(7);
    expect(subscriptionBannerState(paid(8), NOW)).toBeNull();
    expect(subscriptionBannerState(paid(7), NOW)).toEqual({ kind: "warning", text: `Abonamentul expiră pe ${expiryDate(at(7 * DAY))}. După această dată accesul se oprește.` });
    expect(subscriptionBannerState(paid(1), NOW)).toEqual({ kind: "warning", text: "Abonamentul expiră pe 30.12.2026. După această dată accesul se oprește." });
    expect(subscriptionBannerState(user({ subscription_term: "12m", subscription_expires_at: at(MINUTE) }), NOW)?.kind).toBe("warning");
  });

  it("la fel pentru perioada gratuită", () => {
    expect(subscriptionBannerState(trial(8), NOW)).toBeNull();
    expect(subscriptionBannerState(trial(7), NOW)).toEqual({ kind: "warning", text: "Perioada gratuită expiră pe 05.01.2027. După această dată accesul se oprește." });
    expect(subscriptionBannerState(trial(1), NOW)?.text).toBe("Perioada gratuită expiră pe 30.12.2026. După această dată accesul se oprește.");
  });

  it("o vede numai administratorul agenției; după expirare nu mai există bandă", () => {
    expect(subscriptionBannerState(paid(3), NOW)?.kind).toBe("warning");
    expect(subscriptionBannerState(user({ subscription_term: "12m", subscription_expires_at: at(3 * DAY) }, { isAdmin: false }), NOW)).toBeNull();
    expect(subscriptionBannerState(user({ subscription_term: "12m", subscription_expires_at: at(3 * DAY) }, { isSuperadmin: true }), NOW)).toBeNull();
    expect(subscriptionBannerState(paid(-1), NOW)).toBeNull();
    expect(subscriptionBannerState(user({ subscription_expires_at: null }), NOW)).toBeNull();
  });

  it("în ultimele 7 zile de perioadă gratuită administratorul vede o singură bandă; agentul o păstrează pe a lui", () => {
    expect(trialBannerState(trial(8), NOW)).toMatchObject({ daysLeft: 8 });
    expect(trialBannerState(trial(7), NOW)).toBeNull();
    expect(trialBannerState(trial(7, { isAdmin: false }), NOW)).toMatchObject({ daysLeft: 7, canActivate: false });
  });

  it("agenția care a păstrat cele 5 zile vede banda de până acum", () => {
    const kept = user({ subscription_term: "30d", subscription_expires_at: at(-2 * DAY), subscription_grace_until: at(3 * DAY), is_trial: false });
    expect(subscriptionBannerState(kept, NOW)).toMatchObject({ kind: "grace", text: "Contul va fi suspendat în 3 zile" });
  });

  it("banda are butonul de reînnoire și telefonul, din constanta site-ului", () => {
    const source = readFileSync("src/components/app/SubscriptionBanner.tsx", "utf8");
    expect(source).toContain("<SubscriptionRequestAction user={user} />");
    expect(source).toContain("href={EXPIRED_CALL_HREF}");
    expect(source).toContain("{CONTACT_PHONE_DISPLAY}");
    expect(source).not.toMatch(/0767/);
  });
});

describe("AB4: mesajele de la expirare", () => {
  it("telefonul vine din constanta site-ului, nu este scris a doua oară", () => {
    expect(CONTACT_PHONE_DISPLAY).toBe("0767 941 512");
    for (const file of ["src/lib/subscription-expiry.ts", "src/lib/org-access.ts", "src/components/app/OrgBlocked.tsx", "src/lib/email-templates/subscription-expired.tsx", "src/lib/subscription-expiry.server.ts", "src/lib/mobile-sign-in.ts"]) {
      expect(readFileSync(file, "utf8"), file).not.toMatch(/0767|941 512|40767941512/);
    }
  });

  it("notificarea administratorului: a expirat, accesul este oprit, datele sunt păstrate, telefonul", () => {
    expect(expiredNotice(false, EXPIRED_AT)).toEqual({ title: "Abonamentul a expirat", body: `Abonamentul agenției a expirat pe 28.12.2026. Accesul este oprit, iar datele agenției sunt păstrate. ${CALL}.` });
    expect(expiredNotice(true, EXPIRED_AT)).toEqual({ title: "Perioada gratuită s-a încheiat", body: `Perioada gratuită a agenției s-a încheiat pe 28.12.2026. Accesul este oprit, iar datele agenției sunt păstrate. ${CALL}.` });
  });

  it("ecranul de blocare: ce s-a întâmplat, data, apel la apăsare, WhatsApp la același număr, datele păstrate", () => {
    const adminView = expiredAccessContent({ trial: false, expiresAt: EXPIRED_AT, isAdmin: true });
    expect(adminView).toEqual({
      title: "Abonamentul a expirat",
      body: "Abonamentul agenției a expirat pe 28.12.2026. Accesul la aplicație este oprit. Datele agenției sunt păstrate.",
      call: { label: CALL, href: `tel:${CONTACT_PHONE}` },
      whatsapp: { label: "Scrie pe WhatsApp", href: WHATSAPP_URL },
      tellAdmin: null,
    });
    expect(WHATSAPP_URL.replace(/\D/g, "")).toBe(CONTACT_PHONE.replace(/\D/g, ""));
    const agentView = expiredAccessContent({ trial: true, expiresAt: EXPIRED_AT, isAdmin: false });
    expect(agentView.title).toBe("Perioada gratuită s-a încheiat");
    expect(agentView.body).toBe("Perioada gratuită a agenției s-a încheiat pe 28.12.2026. Accesul la aplicație este oprit. Datele agenției sunt păstrate.");
    expect(agentView.tellAdmin).toBe("Anunță administratorul agenției.");
    // Fără dată cunoscută, ecranul spune tot ce s-a întâmplat.
    expect(expiredAccessContent({ trial: false, expiresAt: null, isAdmin: true }).body).toBe("Abonamentul agenției a expirat. Accesul la aplicație este oprit. Datele agenției sunt păstrate.");
  });

  it("mesajul primit de aplicația de telefon, pentru administrator și pentru agent", () => {
    const adminText = `Abonamentul agenției a expirat pe 28.12.2026. Accesul este oprit, iar datele agenției sunt păstrate. ${CALL}.`;
    expect(expiredAccessMessage({ trial: false, expiresAt: EXPIRED_AT, isAdmin: true })).toBe(adminText);
    expect(orgBlockedMessage("expired", { expiresAt: EXPIRED_AT, isAdmin: false })).toBe(`${adminText} Anunță administratorul agenției.`);
    expect(orgBlockedMessage("trial_expired", { expiresAt: EXPIRED_AT, isAdmin: true })).toBe(`Perioada gratuită a agenției s-a încheiat pe 28.12.2026. Accesul este oprit, iar datele agenției sunt păstrate. ${CALL}.`);
    for (const reason of ["expired", "trial_expired"] as const) {
      expect(ORG_BLOCKED_MESSAGES[reason]).toContain(CALL);
      expect(ORG_BLOCKED_MESSAGES[reason]).toContain("datele agenției sunt păstrate");
      const error = orgBlockedError(reason, { expiresAt: EXPIRED_AT, isAdmin: false });
      expect(error.message.startsWith(`${ORG_BLOCKED_CODE}:${reason}: `)).toBe(true);
      expect(parseOrgBlocked(error)).toBe(reason);
    }
    // Celelalte motive de oprire rămân cum erau.
    expect(orgBlockedMessage("suspended", { expiresAt: EXPIRED_AT })).toBe("Contul agenției tale este suspendat. Contactează administratorul platformei.");
    expect(orgBlockedMessage("archived")).toBe("Contul agenției tale a fost arhivat. Contactează administratorul platformei.");
  });

  it("intrarea cu Google pe telefon: agenția oprită nu își mai vede rândul, dar primește mesajul cu data și telefonul", () => {
    const profile = { organization_id: "11111111-1111-4111-8111-111111111111", is_active: true };
    const block = parseSignInBlock({ reason: "trial_expired", expires_at: EXPIRED_AT, is_admin: false });
    expect(block).toEqual({ reason: "trial_expired", expiresAt: EXPIRED_AT, isAdmin: false });
    expect(signInDecision({ profile, superadmin: false, org: null, block })).toEqual({
      allowed: false,
      message: `Perioada gratuită a agenției s-a încheiat pe 28.12.2026. Accesul este oprit, iar datele agenției sunt păstrate. ${CALL}. Anunță administratorul agenției.`,
    });
    expect(signInDecision({ profile, superadmin: false, org: null, block: parseSignInBlock({ reason: "suspended", expires_at: null, is_admin: true }) }).allowed).toBe(false);
    expect(signInDecision({ profile, superadmin: false, org: { status: "active" }, block: parseSignInBlock({ reason: null, expires_at: null, is_admin: true }) })).toEqual({ allowed: true, message: null });
    expect(parseSignInBlock(null)).toBeNull();
    expect(parseSignInBlock({ reason: "altceva" })).toEqual({ reason: null, expiresAt: null, isAdmin: false });
  });
});

describe("AB4: operațiile de pe server și de pe telefon", () => {
  beforeEach(() => {
    rows.profile = { organization_id: "11111111-1111-4111-8111-111111111111" };
    rows.org = { status: "suspended", archived_at: null, suspended_reason: "subscription_expired", subscription_expires_at: EXPIRED_AT, email: "a@exemplu.test", phone: "0700000000", material_address: "Strada Inventată 1", city: "Oraș", postal_code: "000000", created_by_superadmin: false };
  });

  it("agentul primește refuzul cu data, telefonul și îndemnul de a-și anunța administratorul", async () => {
    rows.roles = [{ role: "agent" }];
    const { assertOrgActive } = await import("@/lib/org-access.server");
    const { userMessage } = await import("@/lib/mobile-api.server");
    const problem = await assertOrgActive("22222222-2222-4222-8222-222222222222").catch((error: unknown) => error);
    expect(parseOrgBlocked(problem)).toBe("expired");
    expect(userMessage(problem, "")).toBe(`Abonamentul agenției a expirat pe 28.12.2026. Accesul este oprit, iar datele agenției sunt păstrate. ${CALL}. Anunță administratorul agenției.`);
  });

  it("administratorul primește același refuz, fără îndemn; perioada gratuită are textul ei", async () => {
    rows.roles = [{ role: "agency_admin" }];
    rows.org = { ...(rows.org as object), suspended_reason: "trial_expired" };
    const { assertOrgActive } = await import("@/lib/org-access.server");
    const { userMessage } = await import("@/lib/mobile-api.server");
    const problem = await assertOrgActive("22222222-2222-4222-8222-222222222222").catch((error: unknown) => error);
    expect(userMessage(problem, "")).toBe(`Perioada gratuită a agenției s-a încheiat pe 28.12.2026. Accesul este oprit, iar datele agenției sunt păstrate. ${CALL}.`);
  });

  it("agenția activă trece", async () => {
    rows.roles = [{ role: "agent" }];
    rows.org = { ...(rows.org as object), status: "active", suspended_reason: null, subscription_expires_at: at(MINUTE) };
    const { assertOrgActive } = await import("@/lib/org-access.server");
    await expect(assertOrgActive("22222222-2222-4222-8222-222222222222")).resolves.toBeUndefined();
  });
});

describe("AB4: emailul de la expirare", () => {
  const org = { id: "33333333-3333-4333-8333-333333333333", name: "Agenția Inventată", expires_at: EXPIRED_AT, is_trial: false };
  const admins = async () => [
    { id: "a1", email: "admin1@exemplu.test", full_name: "Ana Inventată" },
    { id: "a1", email: "admin1@exemplu.test", full_name: "Ana Inventată" },
    { id: "a2", email: null, full_name: "Fără Email" },
  ];

  it("un singur email pe administrator: a expirat, accesul este oprit, datele sunt păstrate, telefonul", async () => {
    const sent: ExpiredEmail[] = [];
    const result = await sendExpiredEmails([org], { admins, send: async (email) => { sent.push(email); } });
    expect(result).toEqual({ emailsSent: 1 });
    expect(sent).toHaveLength(1);
    const email = sent[0]!;
    expect(email.to).toBe("admin1@exemplu.test");
    expect(email.subject).toBe("Abonamentul agenției Agenția Inventată a expirat — accesul este oprit");
    expect(email.idempotency_key).toBe(`subscription-expired-${org.id}-${EXPIRED_AT}-a1`);
    for (const body of [email.text, email.html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ")]) {
      expect(body).toContain("a expirat pe 28.12.2026");
      expect(body).toMatch(/Accesul la aplicație este oprit\. Datele agenției sunt păstrate\./i);
      expect(body).toContain(CALL);
      expect(body).not.toMatch(/5 zile|rămâne funcțional|va fi suspendat/);
    }
    expect(email.html).toContain(`href="tel:${CONTACT_PHONE}"`);
  });

  it("perioada gratuită are subiectul și textul ei; o trimitere eșuată nu oprește restul", async () => {
    const sent: ExpiredEmail[] = [];
    let first = true;
    const result = await sendExpiredEmails([{ ...org, is_trial: true }, { ...org, id: "44444444-4444-4444-8444-444444444444" }], {
      admins,
      send: async (email) => { if (first) { first = false; throw new Error("eșec inventat"); } sent.push(email); },
    });
    expect(result).toEqual({ emailsSent: 1 });
    expect(sent[0]?.subject).toContain("a expirat");
    const trial: ExpiredEmail[] = [];
    await sendExpiredEmails([{ ...org, is_trial: true }], { admins, send: async (email) => { trial.push(email); } });
    expect(trial[0]?.subject).toBe("Perioada gratuită a agenției Agenția Inventată s-a încheiat — accesul este oprit");
    expect(trial[0]?.text).toContain("Perioada gratuită a agenției s-a încheiat pe 28.12.2026.");
  });

  it("fără agenții revendicate nu pleacă nimic; ruta revendică din baza de date înainte de a trimite", async () => {
    const send = vi.fn();
    expect(await sendExpiredEmails([], { admins, send })).toEqual({ emailsSent: 0 });
    expect(send).not.toHaveBeenCalled();
    const route = readFileSync("src/routes/api/public/cron/subscriptions.ts", "utf8");
    expect(route).toContain('supabaseAdmin.rpc("subscription_expired_email_claim")');
    expect(route.indexOf("subscription_expired_email_claim")).toBeLessThan(route.indexOf("sendExpiredEmails(orgs"));
    expect(route).not.toMatch(/payload\.grace|sendGraceEmails/);
  });
});
