import { useMemo } from "react";

import { ToolFormScreen } from "@/components/app/ToolFormScreen";
import { COMM_FAMILY } from "@/lib/comm-tools";
import { useStore } from "@/lib/store";

/** A form of the administrator's communication tools (SA3): a newsletter's subject, a campaign's message, an article's text. */
export default function CommFormScreen() {
  const { fetchCommTool, actCommTool } = useStore();
  const talk = useMemo(() => ({ fetch: fetchCommTool, act: actCommTool }), [fetchCommTool, actCommTool]);
  return <ToolFormScreen family={COMM_FAMILY} talk={talk} />;
}
