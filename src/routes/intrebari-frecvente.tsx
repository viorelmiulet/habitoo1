import { PUBLIC_FAQ_GROUPS, publicFaqGroups, type PublicFaqGroup } from "@/lib/marketing/public-faq";
import { getPublicDynamicFeedPortals } from "@/lib/dynamic-feed-portals.functions";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Building2, CreditCard, MessageCircle, Rocket, Upload, UserPlus } from "lucide-react";
import { CtaBand } from "@/components/marketing/CtaBand";
import { PublicLayout } from "@/components/marketing/PublicLayout";
import { Reveal } from "@/components/marketing/Reveal";
import { Container, Eyebrow, Section, SectionHeading } from "@/components/marketing/Section";
import { pageJsonLd } from "@/components/marketing/structured-data";
import { SITE_URL } from "@/components/marketing/public-identity";
import { publicHead } from "@/components/marketing/public-head";
import * as AccordionPrimitive from "@radix-ui/react-accordion";
import { Accordion, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";

const TITLE = "Întrebări frecvente despre CRM imobiliar | Habitoo CRM";
const DESCRIPTION =
  "Răspunsuri despre Habitoo CRM: publicarea pe portaluri, prețuri și perioada de probă, importul din alt CRM, ansambluri rezidențiale și activarea contului.";

type Faq = { q: string; a: string };
type FaqGroup = { id: string; icon: typeof Rocket; title: string; faqs: Faq[] };

const GROUP_ICONS: Record<string, typeof Rocket> = { portaluri: Rocket, preturi: CreditCard, import: Upload, ansambluri: Building2, cont: UserPlus };

const withIcons = (groups: PublicFaqGroup[]): FaqGroup[] => groups.map(group => ({ ...group, icon: GROUP_ICONS[group.id] ?? UserPlus }));
export const FAQ_GROUPS: FaqGroup[] = withIcons(PUBLIC_FAQ_GROUPS);

/** FAQPage node built from the same list the page renders. */
export function faqPageNode(groups: PublicFaqGroup[] = PUBLIC_FAQ_GROUPS) {
  return {
    "@type": "FAQPage",
    "@id": `${SITE_URL}/intrebari-frecvente#faq`,
    isPartOf: { "@id": `${SITE_URL}/intrebari-frecvente#webpage` },
    mainEntity: groups.flatMap((g) => g.faqs).map((f) => ({
      "@type": "Question",
      name: f.q,
      acceptedAnswer: { "@type": "Answer", text: f.a },
    })),
  };
}

export const Route = createFileRoute("/intrebari-frecvente")({
  loader: () => getPublicDynamicFeedPortals(),
  head: ({ loaderData }) =>
    publicHead({
      path: "/intrebari-frecvente",
      title: TITLE,
      description: DESCRIPTION,
      jsonLd: [
        ...pageJsonLd({ path: "/intrebari-frecvente", name: "Întrebări frecvente", description: DESCRIPTION }),
        faqPageNode(publicFaqGroups(loaderData ?? [])),
      ],
    }),
  component: FaqPage,
});

function FaqPage() {
  const groups = withIcons(publicFaqGroups(Route.useLoaderData() ?? []));
  return (
    <PublicLayout footerDescription="CRM imobiliar pentru agențiile din România, într-o singură platformă.">
      <section className="mk-page-hero border-b">
        <Container className="py-16 sm:py-20 lg:py-24">
          <SectionHeading
            as="h1"
            title="Întrebări frecvente"
            text="Răspunsuri despre publicarea pe portaluri, prețuri și perioada de probă, importul din alt CRM, ansambluri rezidențiale și activarea contului."
          />
        </Container>
      </section>

      {groups.map((group, gi) => (
        <Section key={group.id} tone={gi % 2 === 1 ? "muted" : undefined}>
          <Container className="max-w-3xl">
            <Reveal>
              <Eyebrow>
                <group.icon className="size-3.5" /> {group.title}
              </Eyebrow>
              <h2 className="mt-4 text-2xl font-semibold tracking-tight text-navy sm:text-3xl">
                {group.title}
              </h2>
            </Reveal>
            <Accordion type="single" collapsible className="mt-8">
              {group.faqs.map((f, i) => (
                <AccordionItem key={f.q} value={`${group.id}-${i}`} className="group/faq">
                  {/* The trigger sits in an h3 (Radix Accordion.Header). */}
                  <AccordionTrigger className="text-left text-base font-medium">
                    {f.q}
                  </AccordionTrigger>
                  {/* Always mounted so the answer is in the server HTML; while closed it is
                      collapsed and `invisible`, which keeps the whole region out of the
                      accessibility tree and the tab order. Radix zeroes the transition
                      duration of the content element while measuring, so the height
                      transition lives on the child and the region hides after a delay. */}
                  <AccordionPrimitive.Content
                    forceMount
                    className="overflow-hidden text-sm data-[state=closed]:invisible data-[state=closed]:[transition:visibility_0s_200ms]"
                  >
                    <div className="grid transition-[grid-template-rows] duration-200 ease-out group-data-[state=closed]/faq:grid-rows-[0fr] group-data-[state=open]/faq:grid-rows-[1fr] motion-reduce:transition-none">
                      <div className="min-h-0 overflow-hidden">
                        <p className="pb-4 pt-0 text-base leading-relaxed text-muted-foreground">{f.a}</p>
                      </div>
                    </div>
                  </AccordionPrimitive.Content>
                </AccordionItem>
              ))}
            </Accordion>
          </Container>
        </Section>
      ))}

      <Section>
        <Container className="max-w-3xl text-center">
          <p className="text-base text-muted-foreground">
            Nu ai găsit răspunsul? Vezi{" "}
            <Link to="/functionalitati" className="font-medium text-primary underline-offset-4 hover:underline">
              funcționalitățile
            </Link>
            ,{" "}
            <Link to="/integrari" className="font-medium text-primary underline-offset-4 hover:underline">
              integrările cu portalurile
            </Link>
            ,{" "}
            <Link to="/dictionar-imobiliar" className="font-medium text-primary underline-offset-4 hover:underline">
              dicționarul imobiliar
            </Link>{" "}
            sau scrie-ne din pagina de{" "}
            <Link to="/contact" className="font-medium text-primary underline-offset-4 hover:underline">
              contact
            </Link>
            .
          </p>
        </Container>
      </Section>

      <CtaBand
        title="Testează Habitoo cu agenția ta."
        text="Creează agenția în câteva minute, invită echipa și publică primele anunțuri pe portaluri dintr-un singur loc."
      />
    </PublicLayout>
  );
}
