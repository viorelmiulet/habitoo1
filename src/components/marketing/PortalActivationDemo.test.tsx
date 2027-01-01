// IM1 — exemplul „Cum activezi”: pașii din setări rămân întregi, iar caseta cuprinde sigla lată. Date inventate.
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ACTIVATION_LOGO_IMAGE, ActivationLogoPlate } from "./IntegrationPageView";
import { activationSteps, PortalActivationDemo } from "./PortalActivationDemo";

const STEPS = [
  "Agenția își face cont pe imox.ro și cere verificarea firmei.",
  "După verificare, alege „Habitoo” în contul imox.ro, la „Import anunțuri”.",
  "Publicarea este gratuită. Anunțurile apar în cel mult 6 ore.",
];
const logo = <ActivationLogoPlate><img src="/sigla-lata.png" alt="" width={96} height={32} className={ACTIVATION_LOGO_IMAGE} /></ActivationLogoPlate>;
const items = (html: string) => [...html.matchAll(/<li>.*?<span>([^<]*)<\/span>.*?<\/li>/g)].map((m) => m[1]);

describe("IM1 — exemplul de activare", () => {
  it("pașii din setări apar în ordine și nu se împart pe propoziții", () => {
    const html = renderToStaticMarkup(<PortalActivationDemo name="imox.ro" text={STEPS.join(" ")} steps={STEPS} logo={logo} />);
    expect(items(html)).toEqual(STEPS);
    expect(activationSteps(STEPS.join(" "))).toHaveLength(4);
  });
  it("fără pași proprii, textul paginii se împarte ca până acum", () => {
    const text = "Administratorul agenției activează Alt Portal din Setări → Portaluri. Apoi alegi anunțurile.";
    for (const steps of [undefined, []]) {
      const html = renderToStaticMarkup(<PortalActivationDemo name="Alt Portal" text={text} steps={steps} logo={logo} />);
      expect(items(html)).toEqual(activationSteps(text));
    }
  });
  it("caseta crește cu sigla, sigla nu se întinde, numele și „Publicat” rămân", () => {
    const html = renderToStaticMarkup(<PortalActivationDemo name="imox.ro" text="Un pas." logo={logo} />);
    const plate = html.match(/<span[^>]*data-activation-logo[^>]*>/)![0].match(/class="([^"]*)"/)![1]!.split(" ");
    // Nicio lățime fixă: caseta are numai o lățime minimă și nu se strânge lângă text.
    expect(plate).toEqual(expect.arrayContaining(["min-w-10", "h-10", "shrink-0", "px-1.5"]));
    expect(plate.some((name) => /^(size-|w-|max-w-)/.test(name))).toBe(false);
    const image = ACTIVATION_LOGO_IMAGE.split(" ");
    expect(image).toEqual(expect.arrayContaining(["h-8", "w-auto", "object-contain", "max-w-[3.5rem]", "sm:max-w-[5.5rem]"]));
    expect(html).toContain(">imox.ro</p>");
    // Numele nu se taie: pe ecran îngust trece pe rândul următor.
    expect(html.match(/<p class="([^"]*)">imox\.ro<\/p>/)![1]).not.toContain("truncate");
    expect(html).toContain(">Publicat<");
  });
});
