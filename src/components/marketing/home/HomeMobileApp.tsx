import { HbIcon } from "@/components/icons/HbIcon";
import { HOME_MOBILE_APP, MOBILE_APP_PATH } from "@/components/marketing/mobile-app-content";
import { StoreBadges } from "@/components/marketing/StoreBadges";

const BULLET_GLYPHS = ["cal", "wha", "por"] as const;

/** Secțiunea de pe prima pagină care anunță aplicația de telefon (MB1): cele două magazine din `StoreBadges` și „Află mai multe” sub ele. */
export function HomeMobileApp() {
  return (
    <section id={HOME_MOBILE_APP.id}>
      <div className="sp-w sp-tw">
        <div>
          <h2>{HOME_MOBILE_APP.title}</h2>
          <p>{HOME_MOBILE_APP.description}</p>
          <StoreBadges />
          <p className="sp-store-more"><a href={MOBILE_APP_PATH} className="sp-link">{HOME_MOBILE_APP.more}</a></p>
        </div>
        <ul className="sp-list">
          {HOME_MOBILE_APP.bullets.map((bullet, index) => (
            <li key={bullet} className="hb-h">
              <HbIcon glyph={BULLET_GLYPHS[index % BULLET_GLYPHS.length] ?? "tel"} size="m" />
              {bullet}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
