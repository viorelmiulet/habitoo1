import type { TabAction } from "@/components/tab-action-shared";

import { QUICK_ADD_TITLE } from "./quick-add";

// The tabs, defined once for the phones' native bar and the web bar.
export const TABS = [
  { name: "index", title: "Acasă", sf: { default: "house", selected: "house.fill" }, md: "home", web: "home" },
  { name: "properties", title: "Proprietăți", sf: { default: "building.2", selected: "building.2.fill" }, md: "apartment", web: "apartment" },
  { name: "leads", title: "Lead-uri", sf: { default: "person.2", selected: "person.2.fill" }, md: "group", web: "group" },
  { name: "clients", title: "Clienți", sf: { default: "person.crop.rectangle.stack", selected: "person.crop.rectangle.stack.fill" }, md: "contacts", web: "contacts" },
] as const;

/** The bottom "+": opens the „Adăugare rapidă” menu (`app/quick-add.tsx`). */
export const tabAction: TabAction = { title: QUICK_ADD_TITLE, sf: "plus", md: "add", web: "add", href: "/quick-add" };
