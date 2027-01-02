import { useMemo } from "react";

import { ToolFormScreen } from "@/components/app/ToolFormScreen";
import { PORTAL_FAMILY } from "@/lib/portal-tools";
import { useStore } from "@/lib/store";

/** A form of the administrator's portal tools (SA2); drawn by the shared form screen. */
export default function PortalFormScreen() {
  const { fetchPortalTool, actPortalTool, sendPortalLogo } = useStore();
  const talk = useMemo(() => ({ fetch: fetchPortalTool, act: actPortalTool, sendLogo: sendPortalLogo }), [fetchPortalTool, actPortalTool, sendPortalLogo]);
  return <ToolFormScreen family={PORTAL_FAMILY} talk={talk} />;
}
