import { HbIcon } from "@/components/icons/HbIcon";
import { HabiRobot } from "@/components/marketing/Habi";
import { HOME_HABI } from "./home-content";

/** „Habi pregătește, tu aprobi” (model: `.hbi` și `.chat`): robotul, ce face și o conversație marcată ca exemplu. */
export function HomeHabi() {
  const chat = HOME_HABI.chat;
  return (
    <section id="habi" className="sp-band">
      <div className="sp-w sp-hbi">
        <div>
          <HabiRobot />
          <h2>{HOME_HABI.title}</h2>
          <p>{HOME_HABI.text}</p>
          <ul>
            {HOME_HABI.does.map((item) => (
              <li key={item.text}>
                <HbIcon glyph={item.glyph} size="s" />
                {item.text}
              </li>
            ))}
          </ul>
        </div>
        <figure className="sp-chat" aria-label={chat.label}>
          <figcaption>{chat.tag}</figcaption>
          <p className="sp-chat__c">{chat.client}</p>
          <small>{chat.note}</small>
          <p className="sp-chat__h">{chat.reply}</p>
          <div aria-hidden>
            <span>{chat.edit}</span>
            <span className="sp-chat__y">{chat.send}</span>
          </div>
        </figure>
      </div>
    </section>
  );
}
