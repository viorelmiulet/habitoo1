import type { TabAction } from "@/components/tab-action-shared";

// The tabs, defined once for the phones' native bar and the web bar.
export const TABS = [
  { name: "index", title: "Azi", sf: { default: "calendar", selected: "calendar" }, md: "today", web: "today" },
  { name: "properties", title: "Proprietăți", sf: { default: "house", selected: "house.fill" }, md: "home_work", web: "home_work" },
  { name: "leads", title: "Lead-uri", sf: { default: "person.2", selected: "person.2.fill" }, md: "group", web: "group" },
  { name: "clients", title: "Clienți", sf: { default: "person.crop.rectangle.stack", selected: "person.crop.rectangle.stack.fill" }, md: "contacts", web: "contacts" },
] as const;

export const tabAction: TabAction = { title: "Lead nou", sf: "plus", md: "add", web: "add", href: "/new-lead" };
