import { Tabs } from "expo-router/js-tabs";

import { TabBar } from "@/components/app/TabBar";
import { TAB_ACTION_ROUTE } from "@/components/tab-action-shared";
import { TABS } from "@/lib/tabs";

// One bottom bar on iPhone, Android and Quick view: the app's own (components/app/TabBar.tsx), as in the approved model.
export default function TabsLayout() {
  return (
    <Tabs screenOptions={{ headerShown: false }} tabBar={(props) => <TabBar {...props} />}>
      {TABS.map((tab) => (
        <Tabs.Screen key={tab.name} name={tab.name} options={{ title: tab.title }} />
      ))}
      <Tabs.Screen name={TAB_ACTION_ROUTE} options={{ href: null }} />
    </Tabs>
  );
}
