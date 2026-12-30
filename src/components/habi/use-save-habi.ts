import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { currentUserQueryKey, type CurrentUser } from "@/hooks/use-session";
import type { HabiChoice, HabiSaveInput } from "@/lib/habi/habi-look";
import { saveMyHabiLook } from "@/lib/habi/habi-look.functions";

/** Salvează alegerea și o pune imediat în datele utilizatorului: Habi se schimbă peste tot, fără reîncărcare. */
export function useSaveHabi() {
  const save = useServerFn(saveMyHabiLook);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: HabiSaveInput): Promise<HabiChoice> => save({ data: input }),
    onSuccess: (habi) => {
      queryClient.setQueryData<CurrentUser | null>(currentUserQueryKey, (user) => (user ? { ...user, habi } : user));
    },
  });
}
