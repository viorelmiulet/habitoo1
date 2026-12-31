import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { RotateCcw } from "lucide-react";

import { ConfirmDialog } from "@/components/app/ConfirmDialog";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/sonner";
import { toastError } from "@/lib/errors";
import { REVIEW_DEMO_RESET_EXPLAIN, REVIEW_DEMO_RESET_LABEL, REVIEW_DEMO_RESET_QUESTION, reviewDemoResetSummary } from "@/lib/review-demo";
import { resetReviewDemoData } from "@/lib/review-demo.functions";

/** IP4: apare numai la agenția marcată ca demonstrativă; refacerea cere confirmare. */
export function ReviewDemoReset({ organizationId }: { organizationId: string }) {
  const [asking, setAsking] = useState(false);
  const queryClient = useQueryClient();
  const run = useServerFn(resetReviewDemoData);
  const reset = useMutation({
    mutationFn: () => run({ data: { organizationId } }),
    onSuccess: (result) => {
      toast.success(reviewDemoResetSummary(result));
      for (const warning of result.warnings) toast.warning(warning);
      void queryClient.invalidateQueries({ queryKey: ["superadmin"] });
    },
    onError: (error) => toastError(error),
  });
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        Agenție demonstrativă pentru verificarea din magazinele de aplicații: date inventate, fără publicare pe portaluri, mesaje către clienți, feeduri sau pagini publice. În Colaborare lucrează numai cu agenția ei pereche, „Agenția Model (demo)”.
      </p>
      <Button variant="outline" className="h-11" disabled={reset.isPending} onClick={() => setAsking(true)}>
        <RotateCcw className="size-4" aria-hidden />
        {REVIEW_DEMO_RESET_LABEL}
      </Button>
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title={REVIEW_DEMO_RESET_QUESTION}
        description={REVIEW_DEMO_RESET_EXPLAIN}
        confirmLabel={REVIEW_DEMO_RESET_LABEL}
        pendingLabel="Se refac datele…"
        onConfirm={() => reset.mutateAsync()}
      />
    </div>
  );
}
