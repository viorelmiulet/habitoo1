import { Archive, Clock, MessageCircle, Phone, ShieldOff, XCircle } from "lucide-react";
import { useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AuthShell } from "@/components/auth/AuthShell";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import type { OrgBlockReason } from "@/lib/org-access";
import { parseSignInBlock } from "@/lib/mobile-sign-in";
import { expiredAccessContent } from "@/lib/subscription-expiry";
import { clearAuthenticatedSession } from "@/lib/sign-out";
import { useCurrentUser } from "@/hooks/use-session";
import { SubscriptionRequestAction } from "@/components/app/SubscriptionRequestAction";

/** Text dedicat pentru fiecare motiv de blocare, cu indicația cui să se adreseze. */
const BLOCKED: Record<
  Exclude<OrgBlockReason, "expired" | "trial_expired">,
  { title: string; body: string; contact: string; icon: typeof Clock }
> = {
  pending_approval: {
    title: "Agenția așteaptă aprobarea",
    body: "Cererea de înscriere a agenției tale este în verificare. Accesul se activează imediat după validare.",
    contact: "Dacă durează mai mult decât te așteptai, scrie-ne la contact@habitoo.ro.",
    icon: Clock,
  },
  suspended: {
    title: "Accesul agenției este suspendat",
    body: "Contul agenției tale este suspendat temporar, așa că modulele CRM nu sunt disponibile momentan. Datele rămân salvate.",
    contact:
      "Pentru reactivare, discută cu administratorul agenției tale sau scrie-ne la contact@habitoo.ro.",
    icon: ShieldOff,
  },
  cancelled: {
    title: "Abonamentul agenției a fost anulat",
    body: "Contul agenției tale a fost anulat, iar accesul la aplicație este oprit. Datele rămân disponibile pentru reactivare.",
    contact: "Pentru reluarea colaborării, scrie-ne la contact@habitoo.ro.",
    icon: XCircle,
  },
  archived: {
    title: "Agenția a fost arhivată",
    body: "Contul agenției tale a fost arhivat. Arhivarea oprește accesul, dar nu șterge nimic.",
    contact:
      "Dacă e o greșeală, administratorul agenției sau echipa Habitoo (contact@habitoo.ro) poate reactiva contul.",
    icon: Archive,
  },
};

/**
 * Abonament expirat sau perioadă gratuită încheiată (AB4): ce s-a întâmplat, data, telefonul Habitoo cu apelare
 * la apăsare și WhatsApp, că datele sunt păstrate; agentul află că trebuie să își anunțe administratorul.
 * `action` este cererea de abonament a administratorului.
 */
export function ExpiredAccessPanel({
  trial,
  expiresAt,
  isAdmin,
  action,
  onSignOut,
}: {
  trial: boolean;
  expiresAt: string | null;
  isAdmin: boolean;
  action?: React.ReactNode;
  onSignOut: () => void;
}) {
  const content = expiredAccessContent({ trial, expiresAt, isAdmin });
  return (
    <AuthShell title={content.title} subtitle={content.body}>
      <div className="space-y-4 text-center">
        <span className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-muted text-muted-foreground">
          <XCircle className="size-6" />
        </span>
        <Button asChild size="lg" className="h-auto min-h-12 w-full whitespace-normal py-3 text-base">
          <a href={content.call.href}>
            <Phone className="size-5 shrink-0" aria-hidden />
            {content.call.label}
          </a>
        </Button>
        <Button asChild variant="outline" className="min-h-11 w-full">
          <a href={content.whatsapp.href} target="_blank" rel="noopener noreferrer">
            <MessageCircle className="size-4 shrink-0" aria-hidden />
            {content.whatsapp.label}
          </a>
        </Button>
        {content.tellAdmin ? <p className="text-sm font-medium">{content.tellAdmin}</p> : null}
        {action ? <div className="flex justify-center">{action}</div> : null}
        <Button variant="ghost" className="min-h-11 w-full" onClick={onSignOut}>
          Deconectare
        </Button>
      </div>
    </AuthShell>
  );
}

/** Ecran dedicat pentru membrii unei agenții suspendate, anulate, arhivate sau cu abonamentul expirat. */
export function OrgBlocked({ reason }: { reason: OrgBlockReason }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data: user } = useCurrentUser();
  const expired = reason === "expired" || reason === "trial_expired";
  // Agenția oprită nu își mai vede rândul: data expirării vine din funcția bazei de date.
  const { data: block } = useQuery({
    queryKey: ["org-access-block-info", user?.userId ?? null],
    enabled: expired,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("org_access_block_info");
      if (error) throw error;
      return parseSignInBlock(data);
    },
  });

  const signOut = async () => {
    await clearAuthenticatedSession(queryClient);
    await navigate({ to: "/login", replace: true });
  };

  if (expired) {
    return (
      <ExpiredAccessPanel
        trial={reason === "trial_expired"}
        expiresAt={block?.expiresAt ?? null}
        isAdmin={user?.isAdmin ?? false}
        action={user ? <SubscriptionRequestAction user={user} /> : undefined}
        onSignOut={signOut}
      />
    );
  }

  const info = BLOCKED[reason];
  const Icon = info.icon;
  return (
    <AuthShell title={info.title} subtitle={info.body}>
      <div className="space-y-5 text-center">
        <span className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-muted text-muted-foreground">
          <Icon className="size-6" />
        </span>
        <p className="text-sm text-muted-foreground">{info.contact}</p>
        {user ? <SubscriptionRequestAction user={user} /> : null}
        <Button variant="outline" className="w-full" onClick={signOut}>
          Deconectare
        </Button>
      </div>
    </AuthShell>
  );
}
