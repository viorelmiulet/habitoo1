// Example data shown until the app is connected to an agency account. Pure data: no React Native imports.

export type Stage = "nou" | "contactat" | "vizionare" | "oferta";

export const STAGES: { value: Stage; label: string; plural: string }[] = [
  { value: "nou", label: "Nou", plural: "Noi" },
  { value: "contactat", label: "Contactat", plural: "Contactați" },
  { value: "vizionare", label: "Vizionare", plural: "La vizionare" },
  { value: "oferta", label: "Ofertă", plural: "Cu ofertă" },
];

export type PhotoKey = "militari" | "pipera" | "dorobanti" | "titan" | "herastrau";

export type Property = {
  id: string;
  title: string;
  zone: string;
  address: string;
  deal: "vanzare" | "inchiriere";
  price: number;
  rooms: number;
  area: number;
  floor: string;
  year: number;
  status: "Activ" | "Rezervat";
  photo: PhotoKey;
  portals: string[];
  owner: { name: string; phone: string };
  description: string;
};

export type Note = { text: string; at: string };

export type Lead = {
  id: string;
  name: string;
  phone: string;
  wants: string;
  source: string;
  stage: Stage;
  /** ISO time the lead came in. */
  createdAt: string;
  matchIds: string[];
  notes: Note[];
};

/** A viewing as stored: a day offset from today and a clock time. */
export type ViewingSlot = { id: string; propertyId: string; leadId: string; day: number; h: number; m: number };

export const PROPERTIES: Property[] = [
  {
    id: "p1",
    title: "Apartament 2 camere, decomandat",
    zone: "Militari",
    address: "Str. Dezrobirii 25, București",
    deal: "vanzare",
    price: 94500,
    rooms: 2,
    area: 56,
    floor: "4 din 10",
    year: 2019,
    status: "Activ",
    photo: "militari",
    portals: ["Imobiliare.ro", "Storia.ro", "OLX.ro", "Publi24"],
    owner: { name: "Elena Stoica", phone: "0700 000 101" },
    description:
      "Apartament luminos, cu vedere spre parc, bloc din 2019. Living cu ieșire pe balcon, bucătărie închisă, dormitor cu dressing. Loc de parcare inclus.",
  },
  {
    id: "p2",
    title: "Casă individuală, 4 camere",
    zone: "Pipera",
    address: "Str. Erou Iancu Nicolae 112, Voluntari",
    deal: "vanzare",
    price: 389000,
    rooms: 4,
    area: 182,
    floor: "P + 1",
    year: 2022,
    status: "Activ",
    photo: "pipera",
    portals: ["Imobiliare.ro", "Storia.ro", "Properstar"],
    owner: { name: "Radu Marinescu", phone: "0700 000 102" },
    description:
      "Casă nouă pe un teren de 420 mp, curte amenajată, pompă de căldură și încălzire în pardoseală. Stradă liniștită, aproape de școlile din zonă.",
  },
  {
    id: "p3",
    title: "Apartament 3 camere, interbelic",
    zone: "Dorobanți",
    address: "Str. Tudor Vianu 8, București",
    deal: "vanzare",
    price: 265000,
    rooms: 3,
    area: 98,
    floor: "2 din 4",
    year: 1936,
    status: "Rezervat",
    photo: "dorobanti",
    portals: ["Imobiliare.ro", "Storia.ro"],
    owner: { name: "Ioana Văduva", phone: "0700 000 103" },
    description:
      "Apartament cu tavane înalte și parchet original recondiționat, în bloc consolidat. Trei camere mari, bucătărie separată, două balcoane.",
  },
  {
    id: "p4",
    title: "Garsonieră mobilată",
    zone: "Titan",
    address: "Bd. Nicolae Grigorescu 41, București",
    deal: "inchiriere",
    price: 420,
    rooms: 1,
    area: 34,
    floor: "7 din 10",
    year: 2016,
    status: "Activ",
    photo: "titan",
    portals: ["Storia.ro", "OLX.ro", "HomeZZ.ro"],
    owner: { name: "Cristian Barbu", phone: "0700 000 104" },
    description:
      "Garsonieră complet mobilată și utilată, la 5 minute de metrou. Bucătărie deschisă, balcon, centrală proprie.",
  },
  {
    id: "p5",
    title: "Penthouse cu terasă",
    zone: "Herăstrău",
    address: "Șos. Nordului 62, București",
    deal: "inchiriere",
    price: 3200,
    rooms: 4,
    area: 165,
    floor: "9 din 9",
    year: 2021,
    status: "Activ",
    photo: "herastrau",
    portals: ["Imobiliare.ro", "Properstar"],
    owner: { name: "Dan Olteanu", phone: "0700 000 105" },
    description:
      "Penthouse cu terasă de 60 mp și vedere spre parc. Trei dormitoare, două băi, două locuri de parcare subterane.",
  },
];

type LeadSeed = Omit<Lead, "createdAt" | "notes"> & { hoursAgo: number; notes: { text: string; hoursAgo: number }[] };

const LEAD_SEEDS: LeadSeed[] = [
  {
    id: "l1",
    name: "Andreea Popescu",
    phone: "0700 000 201",
    wants: "2 camere în Militari, până la 100.000 €",
    source: "Storia.ro",
    stage: "vizionare",
    hoursAgo: 52,
    matchIds: ["p1"],
    notes: [
      { text: "A cerut vizionare după program, de preferat după ora 17.", hoursAgo: 26 },
      { text: "Cumpără cu credit, are preaprobare.", hoursAgo: 50 },
    ],
  },
  {
    id: "l2",
    name: "Mihai Ionescu",
    phone: "0700 000 202",
    wants: "Casă în Pipera sau Iancu Nicolae, 4 camere, până la 400.000 €",
    source: "Imobiliare.ro",
    stage: "nou",
    hoursAgo: 1,
    matchIds: ["p2"],
    notes: [],
  },
  {
    id: "l3",
    name: "Ioana Dumitru",
    phone: "0700 000 203",
    wants: "Garsonieră de închiriat lângă metrou, până la 450 €",
    source: "OLX.ro",
    stage: "nou",
    hoursAgo: 3,
    matchIds: ["p4"],
    notes: [],
  },
  {
    id: "l4",
    name: "Vlad Constantin",
    phone: "0700 000 204",
    wants: "3 camere în Dorobanți sau Floreasca, până la 280.000 €",
    source: "Recomandare",
    stage: "oferta",
    hoursAgo: 190,
    matchIds: ["p3"],
    notes: [
      { text: "A oferit 255.000 €. Proprietara răspunde până vineri.", hoursAgo: 20 },
      { text: "A doua vizionare, a venit cu soția.", hoursAgo: 96 },
    ],
  },
  {
    id: "l5",
    name: "Simona Radu",
    phone: "0700 000 205",
    wants: "Chirie 3–4 camere în nord, cu terasă, până la 3.500 €",
    source: "Site agenție",
    stage: "contactat",
    hoursAgo: 28,
    matchIds: ["p5"],
    notes: [{ text: "Se mută din martie. Revin cu două variante.", hoursAgo: 24 }],
  },
  {
    id: "l6",
    name: "George Enache",
    phone: "0700 000 206",
    wants: "2 camere pentru investiție, zona Titan sau Militari",
    source: "Storia.ro",
    stage: "nou",
    hoursAgo: 6,
    matchIds: ["p1"],
    notes: [],
  },
];

export const VIEWING_SLOTS: ViewingSlot[] = [
  { id: "v1", propertyId: "p4", leadId: "l3", day: 0, h: 9, m: 30 },
  { id: "v2", propertyId: "p3", leadId: "l4", day: 0, h: 11, m: 0 },
  { id: "v3", propertyId: "p1", leadId: "l1", day: 0, h: 13, m: 30 },
  { id: "v4", propertyId: "p5", leadId: "l5", day: 0, h: 16, m: 0 },
  { id: "v5", propertyId: "p1", leadId: "l6", day: 0, h: 18, m: 30 },
  { id: "v6", propertyId: "p2", leadId: "l2", day: 1, h: 10, m: 0 },
  { id: "v7", propertyId: "p3", leadId: "l4", day: 1, h: 12, m: 30 },
];

/** Example leads with their times set relative to `now`, so the list always looks recent. */
export function exampleLeads(now: Date): Lead[] {
  const iso = (hoursAgo: number) => new Date(now.getTime() - hoursAgo * 3600_000).toISOString();
  return LEAD_SEEDS.map(({ hoursAgo, notes, ...lead }) => ({
    ...lead,
    createdAt: iso(hoursAgo),
    notes: notes.map((n) => ({ text: n.text, at: iso(n.hoursAgo) })),
  }));
}
