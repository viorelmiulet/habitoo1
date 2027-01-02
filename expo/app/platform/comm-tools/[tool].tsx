import { useMemo } from "react";

import { ToolListScreen } from "@/components/app/ToolListScreen";
import { COMM_FAMILY } from "@/lib/comm-tools";
import { useStore } from "@/lib/store";

/** One screen of the administrator's communication tools (SA3): Email, Campanii email, Newsletter, Noutăți, Blog. */
export default function CommToolScreen() {
  const { fetchCommTool, actCommTool } = useStore();
  const talk = useMemo(() => ({ fetch: fetchCommTool, act: actCommTool }), [fetchCommTool, actCommTool]);
  return <ToolListScreen family={COMM_FAMILY} talk={talk} />;
}
