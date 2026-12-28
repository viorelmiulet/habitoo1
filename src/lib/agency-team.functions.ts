// Server functions pentru pagina „Agenți” a agenției.
// Verificările și scrierile stau în `agency-team.server.ts`, folosite și de aplicația de telefon.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireActiveOrgAuth } from "@/lib/org-access";
import { inviteAgentSchema } from "@/lib/user-profile";
import type { TeamOverview } from "@/lib/agency-team";
import type { TeamContext } from "@/lib/agency-team.server";

export type { TeamMember, TeamOverview } from "@/lib/agency-team";

export const getTeamOverview = createServerFn({ method: "GET" })
  .middleware([requireActiveOrgAuth])
  .handler(async ({ context }): Promise<TeamOverview> => {
    const { teamOverviewCore } = await import("@/lib/agency-team.server");
    return teamOverviewCore(context as unknown as TeamContext);
  });

export const inviteAgent = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => inviteAgentSchema.parse(data))
  .middleware([requireActiveOrgAuth])
  .handler(async ({ data, context }): Promise<TeamOverview> => {
    const { inviteAgentCore } = await import("@/lib/agency-team.server");
    return (await inviteAgentCore(context as unknown as TeamContext, data)).overview;
  });

export const setAgentActive = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({ userId: z.string().uuid(), isActive: z.boolean() }).parse(data),
  )
  .middleware([requireActiveOrgAuth])
  .handler(async ({ data, context }): Promise<TeamOverview> => {
    const { setAgentActiveCore } = await import("@/lib/agency-team.server");
    return setAgentActiveCore(context as unknown as TeamContext, data);
  });

export const removeAgent = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => z.object({ userId: z.string().uuid() }).parse(data))
  .middleware([requireActiveOrgAuth])
  .handler(async ({ data, context }): Promise<TeamOverview> => {
    const { removeAgentCore } = await import("@/lib/agency-team.server");
    return removeAgentCore(context as unknown as TeamContext, data);
  });
