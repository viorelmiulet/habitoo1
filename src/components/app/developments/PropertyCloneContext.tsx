import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { CloneMarks, type CopiedIn, type CopyOf } from "./CloneMarks";
import { COPY_PHOTOS_NOTE, COPY_SHARED_CONTENT_NOTE } from "@/lib/developments/copy-edit";

export type CloneContextProperty = {
  id: string;
  development_id?: string | null;
  cloned_from_property_id?: string | null;
  deleted_at?: string | null;
};

export function cloneContextKind(property: CloneContextProperty, copiedIn: CopiedIn[]): "copy" | "original" | null {
  if (property.deleted_at) return null;
  if (property.cloned_from_property_id) return property.development_id ? "copy" : null;
  return copiedIn.length ? "original" : null;
}

/** Only caller-readable originals can supply a reference or a navigation target. */
export function PropertyCloneContext({ property, names }: {
  property: CloneContextProperty;
  names: { id: string; name: string }[];
}) {
  const { data } = useQuery({
    queryKey: ["property-clone-context", property.id, property.cloned_from_property_id],
    queryFn: async () => {
      const [copies, original] = await Promise.all([
        supabase.from("properties").select("id,cloned_from_property_id,development_id")
          .eq("cloned_from_property_id", property.id).is("deleted_at", null).not("development_id", "is", null),
        property.cloned_from_property_id
          ? supabase.from("properties").select("id,reference").eq("id", property.cloned_from_property_id).maybeSingle()
          : Promise.resolve({ data: null, error: null }),
      ]);
      return {
        original: original.error ? null : original.data,
        copiedIn: (copies.data ?? []).flatMap((copy): CopiedIn[] => copy.development_id ? [{
          copyId: copy.id,
          developmentId: copy.development_id,
          developmentName: names.find((name) => name.id === copy.development_id)?.name ?? null,
        }] : []),
      };
    },
  });
  return <PropertyCloneContextView property={property} original={data?.original ?? null} copiedIn={data?.copiedIn ?? []} />;
}

export function PropertyCloneContextView({ property, original, copiedIn }: {
  property: CloneContextProperty;
  original: CopyOf | null;
  copiedIn: CopiedIn[];
}) {
  const kind = cloneContextKind(property, copiedIn);
  return (
    <div className="min-w-0 basis-full space-y-2">
      <CloneMarks copyOf={original} copiedIn={copiedIn} />
      {kind ? (
        <aside aria-label={kind === "copy" ? "Preluare din original" : "Preluare în copii"}
          className="flex min-w-0 items-start gap-2 border-l-2 border-primary bg-muted px-3 py-3 text-sm leading-relaxed text-foreground">
          <Info className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
          <div className="min-w-0 space-y-2 break-words">
            {kind === "copy" ? <>
              <p className="font-semibold">Această copie urmează {original?.reference ? <>originalul {original.reference}</> : "anunțul original"}.</p>
              <p>{COPY_SHARED_CONTENT_NOTE}</p>
              <p>{COPY_PHOTOS_NOTE}</p>
              <p>Dacă originalul este șters, se șterge și copia.</p>
              <p>Rămân ale copiei: locația ansamblului, agentul responsabil, portalurile selectate și promovările.</p>
              {original ? <Button variant="outline" asChild>
                <Link to="/app/properties/$id" params={{ id: original.id }}>Deschide originalul<ArrowUpRight aria-hidden /></Link>
              </Button> : null}
              {copiedIn.length ? <p>Modificările acestui anunț se preiau automat în copiile lui din ansambluri. Dacă îl ștergi, se șterg și copiile.</p> : null}
            </> : <p>Modificările acestui anunț se preiau automat în copiile lui din ansambluri. Dacă îl ștergi, se șterg și copiile.</p>}
          </div>
        </aside>
      ) : null}
    </div>
  );
}