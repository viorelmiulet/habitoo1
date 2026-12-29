/**
 * Detaliile complete ale unei cereri de înscriere agenție, doar pentru
 * superadmin: cererea, datele firmei (ANAF + organizație), organizația creată
 * și contactul utilizatorului. Doar citire; nu expune date din alte agenții.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

type AuthContext = {
  supabase: {
    rpc: (
      fn: "is_superadmin",
    ) => PromiseLike<{ data: boolean | null; error: { message: string } | null }>;
  };
  userId: string;
};

async function assertSuperadmin(context: AuthContext) {
  const { data, error } = await context.supabase.rpc("is_superadmin");
  if (error || data !== true) {
    throw new Error("Acces refuzat: acțiunea este permisă exclusiv superadminului.");
  }
}

export type RegistrationRequestDetails = {
  request: {
    id: string;
    agencyName: string;
    fullName: string;
    email: string | null;
    phone: string | null;
    requestedPlan: string;
    requestedTerm: string;
    createdAt: string;
    status: string;
    reviewedByName: string | null;
    reviewedAt: string | null;
    rejectionReason: string | null;
  };
  company: {
    legalName: string;
    cui: string;
    tradeRegistryNumber: string;
    registeredAddress: string | null;
    city: string | null;
    county: string | null;
    postalCode: string | null;
    companyStatus: string | null;
    companyStatusSince: string | null;
    companyVerifiedAt: string | null;
    vatPayer: boolean | null;
    fullSeat: string | null;
  };
  organization: {
    id: string;
    name: string;
    status: string;
    plan: string;
    isTrial: boolean;
    subscriptionStartedAt: string | null;
    subscriptionExpiresAt: string | null;
    collaborationEnabled: boolean;
    userCount: number;
    propertyCount: number;
  } | null;
  contact: {
    loginEmail: string | null;
    provider: "email" | "google" | null;
  };
};

export const getRegistrationRequestDetails = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => z.object({ requestId: z.string().uuid() }).parse(data))
  .handler(async ({ context, data }): Promise<RegistrationRequestDetails> => {
    await assertSuperadmin(context as AuthContext);
    const { registrationRequestDetailsCore } = await import("@/lib/registration-request-details.server");
    return registrationRequestDetailsCore(data);
  });
