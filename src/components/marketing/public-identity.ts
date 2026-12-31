export const SITE_URL = "https://www.habitoo.ro";
export const SITE_NAME = "Habitoo CRM";
export const LEGAL_NAME = "MVA PERFECT BUSINESS S.R.L.";
export const COMPANY_TAX_ID = "50477503";
export const COMPANY_REGISTER_ID = "J2024018361001";
export const FACEBOOK_URL = "https://www.facebook.com/profile.php?id=61594347749722";
export const INSTAGRAM_URL = "https://www.instagram.com/habitoo.crm.ai/";
export const TIKTOK_URL = "https://www.tiktok.com/@habitoo.crm.imobil";
/** Profilul oficial Google (fișa „Habitoo CRM” din Google Maps); același link pentru „Lasă-ne o recenzie pe Google”. */
export const GOOGLE_PROFILE_URL = "https://maps.app.goo.gl/jHxfZnVFjqM9ca5r8";
/** Canalele Habitoo (SOC1, SOC2): singura listă, în ordinea afișată peste tot — site, e-mailuri, CRM și aplicația de telefon. */
export const SOCIAL_CHANNELS = [
  { key: "facebook", name: "Facebook", url: FACEBOOK_URL },
  { key: "instagram", name: "Instagram", url: INSTAGRAM_URL },
  { key: "tiktok", name: "TikTok", url: TIKTOK_URL },
  { key: "google", name: "Google", url: GOOGLE_PROFILE_URL },
] as const;
export type SocialChannel = (typeof SOCIAL_CHANNELS)[number];
/** Eticheta accesibilă și textul butonului unui canal: „Habitoo pe Instagram”. */
export const socialChannelLabel = (channel: { name: string }) => `Habitoo pe ${channel.name}`;
export const SOCIAL_FOLLOW_LABEL = "Urmărește Habitoo";
/** Contactul Habitoo: aceleași valori pe site, în ecranul de abonament expirat și în mesajele către agenții. */
export const CONTACT_EMAIL = "contact@habitoo.ro";
export const CONTACT_PHONE = "+40767941512";
export const CONTACT_PHONE_DISPLAY = "0767 941 512";
export const WHATSAPP_URL = "https://wa.me/40767941512";
