import type { TabAction } from "@/components/tab-action-shared";

import { QUICK_ADD_TITLE } from "./quick-add";

// The tabs, defined once. `icon` is the app's own drawing on the bottom bar (components/app/TabBar.tsx).
export const TABS = [
  { name: "index", icon: "house", title: "Acasă", sf: { default: "house", selected: "house.fill" }, md: "home", web: "home" },
  { name: "properties", icon: "building", title: "Proprietăți", sf: { default: "building.2", selected: "building.2.fill" }, md: "apartment", web: "apartment" },
  { name: "leads", icon: "users", title: "Lead-uri", sf: { default: "person.2", selected: "person.2.fill" }, md: "group", web: "group" },
  { name: "clients", icon: "card", title: "Clienți", sf: { default: "person.crop.rectangle.stack", selected: "person.crop.rectangle.stack.fill" }, md: "contacts", web: "contacts" },
] as const;

/** The bottom "+": opens the „Adăugare rapidă” menu (`app/quick-add.tsx`). */
export const tabAction: TabAction = { title: QUICK_ADD_TITLE, sf: "plus", md: "add", web: "add", href: "/quick-add" };

/** The bottom bar's items from left to right, by tab name, with the round „+” in the middle (components/app/TabBar.tsx). */
export const BAR_PLUS = "plus";
export const BAR_ITEMS: readonly string[] = ["index", "properties", BAR_PLUS, "leads", "clients"];
