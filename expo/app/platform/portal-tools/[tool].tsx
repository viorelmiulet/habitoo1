import { useMemo } from "react";

import { ToolListScreen } from "@/components/app/ToolListScreen";
import { PORTAL_FAMILY } from "@/lib/portal-tools";
import { useStore } from "@/lib/store";

/** One screen of the administrator's portal tools (SA2); drawn by the shared tool screen. */
export default function PortalToolScreen() {
  const { fetchPortalTool, actPortalTool } = useStore();
  const talk = useMemo(() => ({ fetch: fetchPortalTool, act: actPortalTool }), [fetchPortalTool, actPortalTool]);
  return <ToolListScreen family={PORTAL_FAMILY} talk={talk} />;
}
