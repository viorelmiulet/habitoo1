import { useMemo } from "react";

import { ToolListScreen } from "@/components/app/ToolListScreen";
import { useStore } from "@/lib/store";
import { SYSTEM_FAMILY } from "@/lib/system-tools";

/** One screen of the administrator's system tools (SA4): Funcții AI, Reclame, Muzică video, Nomenclator localități, Tarife calculator, Cereri ștergere. */
export default function SystemToolScreen() {
  const { fetchSystemTool, actSystemTool } = useStore();
  const talk = useMemo(() => ({ fetch: fetchSystemTool, act: actSystemTool }), [fetchSystemTool, actSystemTool]);
  return <ToolListScreen family={SYSTEM_FAMILY} talk={talk} />;
}
