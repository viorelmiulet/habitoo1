import type { TabAction } from "./tab-action-shared";

export {
  TAB_ACTION_ROUTE,
  TabActionPlaceholder,
  type TabAction,
} from "./tab-action-shared";

/** The action is the „+” in the middle of the app's own bottom bar (components/app/TabBar.tsx) on every platform, so this draws nothing. */
export function TabActionFab(_props: { action: TabAction }) {
  return null;
}
