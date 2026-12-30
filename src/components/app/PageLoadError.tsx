import { useEffect } from "react";
import { useRouter } from "@tanstack/react-router";
import { PageHeader } from "@/components/app/PageHeader";
import { QueryError } from "@/components/app/QueryError";
import { reportLovableError } from "@/lib/lovable-error-reporting";

/**
 * WB5 — o pagină ale cărei date nu au venit își păstrează titlul și arată „Reîncearcă”, nu ecranul general de eroare.
 * Mesajul este fix; eroarea întreagă ajunge doar în jurnal.
 */
export function PageLoadError({ title, error }: { title: string; error: unknown }) {
  const router = useRouter();
  useEffect(() => {
    console.error(error);
    reportLovableError(error, { boundary: "page_load_error" });
  }, [error]);
  return (
    <div className="space-y-6" data-testid="page-load-error">
      <PageHeader title={title} />
      <div className="panel rounded-[14px]"><QueryError error={null} onRetry={() => void router.invalidate()} /></div>
    </div>
  );
}
