import { zodResolver } from "@hookform/resolvers/zod";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Info } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { HbIcon } from "@/components/icons/HbIcon";
import type { HbGlyph } from "@/components/icons/hb-glyphs";
import { ContactChannels } from "@/components/marketing/ContactChannels";
import { PageCover } from "@/components/marketing/Cover";
import { PageHero, PublicPage } from "@/components/marketing/PageParts";
import { PAGE_COVERS } from "@/lib/marketing/page-covers";
import { pageJsonLd } from "@/components/marketing/structured-data";
import { GOOGLE_PROFILE_URL } from "@/components/marketing/public-identity";
import { publicHead } from "@/components/marketing/public-head";
import { CrmLink } from "@/components/marketing/CrmLink";
import { submitContactRequest } from "@/lib/contact.functions";
import { Reveal } from "@/components/marketing/Reveal";
import { SuccessCheck } from "@/components/motion";

const TITLE = "Contact și demonstrație CRM imobiliar | Habitoo CRM";
const DESCRIPTION =
  "Solicită o demonstrație Habitoo CRM sau pune-ne o întrebare despre produs și planuri. Îți răspundem cu o prezentare adaptată agenției tale.";

const interests = ["demo", "produs", "preturi", "altceva"] as const;
type Interest = (typeof interests)[number];

const interestLabels: Record<Interest, string> = {
  demo: "Vreau o demonstrație",
  produs: "Întrebări despre produs",
  preturi: "Prețuri și planuri",
  altceva: "Altceva",
};

const searchSchema = z.object({
  interes: z.enum(interests).optional().catch(undefined),
});

export const Route = createFileRoute("/contact")({
  validateSearch: (search) => searchSchema.parse(search),
  head: () =>
    publicHead({
      path: "/contact",
      title: TITLE,
      description: DESCRIPTION,
      jsonLd: pageJsonLd({ path: "/contact", name: "Contact", description: DESCRIPTION, type: "ContactPage", about: "organization" }),
    }),
  component: ContactPage,
});

const formSchema = z.object({
  name: z.string().trim().min(2, "Introdu numele tău complet."),
  email: z.string().trim().email("Introdu o adresă de email validă."),
  phone: z
    .string()
    .trim()
    .optional()
    .refine((v) => !v || /^[+0-9 ().-]{7,20}$/.test(v), "Introdu un număr de telefon valid."),
  agency: z.string().trim().min(2, "Introdu numele agenției."),
  interest: z.enum(interests),
  message: z.string().trim().min(10, "Spune-ne în câteva cuvinte cu ce te putem ajuta."),
});

type FormValues = z.infer<typeof formSchema>;

const nextSteps: { glyph: HbGlyph; title: string; text: string }[] = [
  {
    glyph: "env",
    title: "Confirmăm solicitarea",
    text: "Revenim către tine pentru a stabili un moment potrivit.",
  },
  {
    glyph: "cal",
    title: "Programăm demonstrația",
    text: "O sesiune ghidată, pe un scenariu apropiat de activitatea agenției tale.",
  },
  {
    glyph: "age",
    title: "Îți configurăm agenția",
    text: "După aprobarea cererii de înscriere, te ajutăm să pornești cu echipa, proprietățile și cererile tale.",
  },
];

function ContactPage() {
  const { interes } = Route.useSearch();
  const [submitted, setSubmitted] = useState<FormValues | null>(null);
  const [error, setError] = useState<string | null>(null);
  const send = useServerFn(submitContactRequest);

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      name: "",
      email: "",
      phone: "",
      agency: "",
      interest: interes ?? "demo",
      message: "",
    },
  });

  async function onSubmit(values: FormValues) {
    setError(null);
    try {
      await send({
        data: {
          ...values,
          phone: values.phone?.trim() ? values.phone.trim() : undefined,
          sourcePath:
            typeof window !== "undefined"
              ? window.location.pathname + window.location.search
              : undefined,
        },
      });
      setSubmitted(values);
    } catch (e) {
      setError(
        e instanceof Error && e.message
          ? e.message
          : "Nu am putut trimite solicitarea. Te rugăm să încerci din nou sau scrie-ne la contact@habitoo.ro.",
      );
    }
  }

  return (
    <PublicPage>
      <PageHero
        path="/contact"
        title="Hai să vorbim despre agenția ta"
        text="Solicită o demonstrație sau pune-ne orice întrebare despre Habitoo CRM. Îți răspundem cu o prezentare adaptată felului în care lucrează echipa ta."
        actions={null}
        cover={<PageCover cover={PAGE_COVERS["/contact"]!} />}
      />
      <section className="sp-sec-top0">
        <div className="sp-w sp-contact">
          <Reveal>
            <div className="sp-card">
              {error ? (
                <Alert variant="destructive" className="mb-6">
                  <Info className="size-4" />
                  <AlertTitle>Solicitarea nu a putut fi trimisă</AlertTitle>
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              ) : null}

              {submitted ? (
                <div className="sp-sent" role="status">
                  <div className="flex items-start gap-3">
                    <HbIcon glyph="env" size="m" />
                    <div className="min-w-0 flex-1">
                      <h2>
                        Solicitarea ta a fost trimisă <SuccessCheck className="text-success" />
                      </h2>
                      <p>
                        Am primit mesajul tău și revenim în cel mai scurt timp la {submitted.email}.
                        Iată ce ne-ai trimis:
                      </p>
                      <dl className="mt-4 grid gap-2 text-sm sm:grid-cols-2">
                        <div>
                          <dt className="text-xs text-muted-foreground">Nume</dt>
                          <dd className="font-medium">{submitted.name}</dd>
                        </div>
                        <div>
                          <dt className="text-xs text-muted-foreground">Email</dt>
                          <dd className="font-medium break-all">{submitted.email}</dd>
                        </div>
                        <div>
                          <dt className="text-xs text-muted-foreground">Agenție</dt>
                          <dd className="font-medium">{submitted.agency}</dd>
                        </div>
                        <div>
                          <dt className="text-xs text-muted-foreground">Motiv</dt>
                          <dd className="font-medium">{interestLabels[submitted.interest]}</dd>
                        </div>
                        <div className="sm:col-span-2">
                          <dt className="text-xs text-muted-foreground">Mesaj</dt>
                          <dd className="whitespace-pre-line">{submitted.message}</dd>
                        </div>
                      </dl>
                      <div className="mt-5 flex flex-col gap-2 sm:flex-row">
                        <button type="button" className="sp-gh" onClick={() => { setSubmitted(null); form.reset({ ...form.getValues(), message: "" }); }}>Trimite alt mesaj</button>
                        <CrmLink to="/register" className="sp-gb">Înscrie agenția</CrmLink>
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <Form {...form}>
                  <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-5" noValidate>
                    <div className="grid gap-5 sm:grid-cols-2">
                      <FormField
                        control={form.control}
                        name="name"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Nume complet</FormLabel>
                            <FormControl>
                              <Input placeholder="Numele tău complet" autoComplete="name" {...field} />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                      <FormField
                        control={form.control}
                        name="email"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Email</FormLabel>
                            <FormControl>
                              <Input
                                type="email"
                                placeholder="andrei@agentia-ta.ro"
                                autoComplete="email"
                                {...field}
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                      <FormField
                        control={form.control}
                        name="phone"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Telefon (opțional)</FormLabel>
                            <FormControl>
                              <Input
                                type="tel"
                                placeholder="07xx xxx xxx"
                                autoComplete="tel"
                                {...field}
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                      <FormField
                        control={form.control}
                        name="agency"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Agenție</FormLabel>
                            <FormControl>
                              <Input
                                placeholder="Numele agenției"
                                autoComplete="organization"
                                {...field}
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    </div>
                    <FormField
                      control={form.control}
                      name="interest"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Cu ce te putem ajuta?</FormLabel>
                          <Select onValueChange={field.onChange} value={field.value}>
                            <FormControl>
                              <SelectTrigger>
                                <SelectValue placeholder="Alege un motiv" />
                              </SelectTrigger>
                            </FormControl>
                            <SelectContent>
                              {interests.map((i) => (
                                <SelectItem key={i} value={i}>
                                  {interestLabels[i]}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name="message"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Mesaj</FormLabel>
                          <FormControl>
                            <Textarea
                              rows={5}
                              placeholder="Câți agenți sunteți, ce tip de proprietăți lucrați și ce v-ar ajuta cel mai mult."
                              {...field}
                            />
                          </FormControl>
                          <FormDescription>
                            Câteva detalii despre agenție ne ajută să pregătim o demonstrație
                            relevantă.
                          </FormDescription>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <button type="submit" disabled={form.formState.isSubmitting} className="sp-gb">
                      {form.formState.isSubmitting ? "Se trimite..." : "Trimite solicitarea"}
                    </button>
                  </form>
                </Form>
              )}
            </div>
          </Reveal>

          <aside>
            <div className="sp-contact__side">
              <h2>Ce urmează după ce ne scrii</h2>
              <ol className="sp-next">
                {nextSteps.map((s, i) => (
                  <li key={s.title} className="hb-h">
                    <HbIcon glyph={s.glyph} size="m" />
                    <div>
                      <h3>
                        {i + 1}. {s.title}
                      </h3>
                      <p>{s.text}</p>
                    </div>
                  </li>
                ))}
              </ol>
              <ContactChannels />
              <a href={GOOGLE_PROFILE_URL} target="_blank" rel="noopener noreferrer" className="sp-link sp-review">
                Lasă-ne o recenzie pe Google
              </a>
              <div className="sp-card sp-card--sm">
                <h3>Preferi să începi singur?</h3>
                <p>
                  Poți crea contul acum. Confirmi emailul dacă ți se solicită, completezi datele firmei și trimiți cererea de înscriere. Echipa Habitoo verifică datele și îți activează accesul după aprobare; atunci încep cele 90 de zile gratuite, fără card bancar.
                </p>
                <CrmLink to="/register" className="sp-link">Înscrie agenția</CrmLink>
              </div>
            </div>
          </aside>
        </div>
      </section>
    </PublicPage>
  );
}
