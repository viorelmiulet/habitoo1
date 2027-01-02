import { useMemo } from "react";

import { ToolFormScreen } from "@/components/app/ToolFormScreen";
import { useStore } from "@/lib/store";
import { SYSTEM_FAMILY } from "@/lib/system-tools";

/** A form of the administrator's system tools (SA4): the AI models, the credits, a track, the calculator's rates. */
export default function SystemFormScreen() {
  const { fetchSystemTool, actSystemTool } = useStore();
  const talk = useMemo(() => ({ fetch: fetchSystemTool, act: actSystemTool }), [fetchSystemTool, actSystemTool]);
  return <ToolFormScreen family={SYSTEM_FAMILY} talk={talk} />;
}
