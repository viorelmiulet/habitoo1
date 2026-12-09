/**
 * Floor Planner — plan 3D al apartamentului, generat din schița cadastrală.
 * Generarea rulează pe server; nimic nu se publică automat.
 */
import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "@/components/app/PageHeader";
import { appHead } from "@/components/app/app-head";
import { AiFeatureGate } from "@/components/app/ai/AiFeatureGate";
import { FloorPlannerPanel } from "@/components/app/FloorPlannerPanel";

export const Route = createFileRoute("/_authenticated/app/floor-planner")({
  head: () => {
    const title = "Floor Planner — plan 3D din schița cadastrală | Habitoo CRM";
    const description = "Încarcă schița cadastrală a apartamentului și obține un plan 3D orientativ, generat de AI, pe care îl poți descărca.";
    const head = appHead(title);
    return { ...head, meta: [...head.meta, { name: "description", content: description }, { property: "og:title", content: title }, { property: "og:description", content: description }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] };
  },
  component: GatedFloorPlannerPage,
});

function FloorPlannerPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Floor Planner"
        description="Încarcă schița cadastrală (releveul) apartamentului și primești un plan 3D orientativ, generat de AI."
      />
      <FloorPlannerPanel />
    </div>
  );
}

/** Funcțiile AI sunt activate individual per agenție de administratorul platformei. */
function GatedFloorPlannerPage() {
  return (
    <AiFeatureGate feature="ai_floor_planner">
      <FloorPlannerPage />
    </AiFeatureGate>
  );
}
