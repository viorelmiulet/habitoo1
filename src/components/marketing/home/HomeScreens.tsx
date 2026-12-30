import { useState, type CSSProperties } from "react";
import { HbIcon } from "@/components/icons/HbIcon";
import { PHONE_SHOT_SIZE, phoneShotUrl, webShotVars } from "@/lib/marketing/site-shots";
import { HOME_SCREENS } from "./home-content";

/**
 * „Aceleași ecrane, la birou și pe teren” (model: `.tb` și `.show`): filele aleg captura platformei web, iar telefonul
 * rămâne alături. Captura unei file se descarcă abia când este aleasă, în varianta temei curente.
 */
export function HomeScreens() {
  const [current, setCurrent] = useState(0);
  const screen = HOME_SCREENS.tabs[current] ?? HOME_SCREENS.tabs[0]!;
  return (
    <section id="ecrane">
      <div className="sp-w">
        <div className="sp-sh">
          <h2>{HOME_SCREENS.title}</h2>
          <p>{HOME_SCREENS.text}</p>
        </div>
        <div className="sp-tb" role="group" aria-label="Alege ecranul">
          {HOME_SCREENS.tabs.map((tab, index) => (
            <button key={tab.shot} type="button" className="hb-h" aria-pressed={index === current} onClick={() => setCurrent(index)}>
              <HbIcon glyph={tab.shot} size="s" />
              {tab.label}
            </button>
          ))}
        </div>
        <div className="sp-show">
          <figure>
            <span key={screen.shot} className="sp-shot sp-big" role="img" aria-label={`${screen.alt} Datele sunt exemple.`} style={webShotVars(screen.shot) as CSSProperties} />
          </figure>
          <figure className="sp-show__t">
            <img src={phoneShotUrl("tel")} alt={`${HOME_SCREENS.phoneAlt} Datele sunt exemple.`} {...PHONE_SHOT_SIZE} loading="lazy" decoding="async" />
          </figure>
        </div>
      </div>
    </section>
  );
}
