import { ClientOnly, createFileRoute } from "@tanstack/react-router";
import { PhoneStudio } from "@/components/app/PhoneStudio";

// Pagina deschisă de aplicația de telefon ca să deseneze posterul cu modelele site-ului. Nu citește date și nu apare în căutări.
export const Route = createFileRoute("/telefon/atelier")({
  head: () => ({ meta: [{ title: "Habitoo" }, { name: "robots", content: "noindex, nofollow" }] }),
  component: StudioPage,
});

function StudioPage() {
  return (
    <ClientOnly fallback={null}>
      <PhoneStudio />
    </ClientOnly>
  );
}
