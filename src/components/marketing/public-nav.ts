export const publicNav = [
  { to: "/functionalitati", label: "Funcționalități" },
  { to: "/integrari", label: "Integrări" },
  { to: "/analiza-comparativa-de-piata", label: "ACP" },
  { to: "/preturi", label: "Prețuri" },
  { to: "/despre", label: "Despre" },
  { to: "/blog", label: "Blog" },
  { to: "/agentii", label: "Agenții partenere" },
  { to: "/contact", label: "Contact" },
] as const;

export const footerColumns = [
  {
    title: "Produs",
    links: [
      { to: "/functionalitati", label: "Funcționalități" },
      { to: "/anunturi-proprietari", label: "Anunțuri de la proprietari" },
      { to: "/colaborare-intre-agentii", label: "Colaborare între agenții" },
      { to: "/integrari", label: "Integrări" },
      { to: "/extensie-chrome", label: "Extensia Chrome" },
      { to: "/aplicatie-mobila", label: "Aplicația mobilă" },
      { to: "/dezvoltatori", label: "Documentație API" },
      { to: "/preturi", label: "Prețuri" },
      { to: "/comparatie", label: "Cum alegi un CRM" },
      { to: "/comparatie/cost-crm-pe-agentie-vs-pe-agent", label: "Calculator cost CRM" },
      { to: "/alternative", label: "Schimbi CRM-ul?" },
      { to: "/dictionar-imobiliar", label: "Dicționar imobiliar" },
      { to: "/despre", label: "Despre" },
      { to: "/blog", label: "Blog" },
      { to: "/agentii", label: "Agenții partenere" },
      { to: "/contact", label: "Contact" },
    ],
  },
  {
    title: "Cont",
    links: [
      { to: "/login", label: "Autentificare" },
      { to: "/register", label: "Creează agenție" },
      { to: "/forgot-password", label: "Am uitat parola" },
    ],
  },
  {
    title: "Legal",
    links: [
      { to: "/politica-de-confidentialitate", label: "Politica de confidențialitate" },
      { to: "/termeni", label: "Termeni și condiții" },
    ],
  },
] as const;
