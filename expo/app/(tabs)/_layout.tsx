import { NativeTabs } from "expo-router/native-tabs";

import { usePlatformTabsOptions } from "@/components/native";
import { tabActionTrigger } from "@/components/tab-action-trigger";
import { tabAction, TABS } from "@/lib/tabs";
import { useThemeColors } from "@/lib/theme";

export default function TabsLayout() {
  const tabs = usePlatformTabsOptions();
  const colors = useThemeColors();
  return (
    <NativeTabs {...tabs} tintColor={colors.primary} indicatorColor={colors.secondary} labelVisibilityMode="labeled">
      {TABS.map((tab) => (
        <NativeTabs.Trigger key={tab.name} name={tab.name}>
          <NativeTabs.Trigger.Icon sf={tab.sf} md={tab.md} />
          <NativeTabs.Trigger.Label>{tab.title}</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
      ))}
      {tabActionTrigger(tabAction)}
    </NativeTabs>
  );
}
