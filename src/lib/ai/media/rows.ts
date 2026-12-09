/** Istoricul generărilor: Studio AI nu arată planurile 3D, iar Floor Planner arată doar planuri. */
import { FLOOR_PLAN_KIND } from "./floor-plan";

export const AI_MEDIA_HISTORY_LIMIT = 50;
export type AiMediaHistoryScope = "studio" | "floor_plan";

/** Interogarea comună (RLS-ul apelantului decide ce rânduri vede): cele mai recente primele, fără cele șterse. */
export function mediaHistoryQuery(supabase: { from: (table: string) => any }, columns: string, scope: AiMediaHistoryScope) {
  const base = supabase.from("ai_media_generations").select(columns).is("deleted_at", null);
  const scoped = scope === "floor_plan" ? base.eq("kind", FLOOR_PLAN_KIND) : base.neq("kind", FLOOR_PLAN_KIND);
  return scoped.order("created_at", { ascending: false }).limit(AI_MEDIA_HISTORY_LIMIT);
}
