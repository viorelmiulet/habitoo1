// Acasă: sugestia de instalare a aplicației pentru Android. Nu există evidență a telefoanelor
// cu aplicația instalată, deci cardul se ascunde doar la alegerea utilizatorului, ținută minte
// în browser: „Am instalat-o” definitiv, „Nu acum” 30 de zile.
import { useEffect, useState } from "react";
import { Smartphone } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { Button } from "@/components/ui/button";
import { ANDROID_APP_URL } from "@/components/marketing/mobile-app-content";
import { useCurrentUser } from "@/hooks/use-session";
import {
  mobileAppPromoInstalled,
  mobileAppPromoKey,
  mobileAppPromoLater,
  mobileAppPromoVisible,
} from "@/lib/mobile-app-promo";
import { cn } from "@/lib/utils";

export const MOBILE_APP_PROMO_TITLE = "Habitoo are aplicație pentru Android";
export const MOBILE_APP_PROMO_TEXT = "O instalezi din Google Play și intri cu același email și aceeași parolă.";

export function MobileAppPromoCard({ className }: { className?: string }) {
  const { data: user } = useCurrentUser();
  const userId = user?.userId ?? null;
  // Până se citește starea nu arătăm nimic, ca sugestia să nu clipească la cei care au ascuns-o.
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!userId) { setVisible(false); return; }
    let saved: string | null = null;
    try {
      saved = window.localStorage.getItem(mobileAppPromoKey(userId));
    } catch {
      /* localStorage indisponibil: cardul apare */
    }
    setVisible(mobileAppPromoVisible(saved, Date.now()));
  }, [userId]);

  if (!userId || !visible) return null;

  const hide = (value: string) => {
    try {
      window.localStorage.setItem(mobileAppPromoKey(userId), value);
    } catch {
      /* localStorage indisponibil: ascuns doar până la reîncărcare */
    }
    setVisible(false);
  };

  return (
    <section
      data-mobile-app-promo
      aria-labelledby="mobile-app-promo-title"
      className={cn("rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-6", className)}
    >
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center lg:gap-6">
        <div className="grid min-w-0 gap-4">
          <div className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
              <Smartphone className="size-5" aria-hidden />
            </span>
            <div className="min-w-0">
              <h2 id="mobile-app-promo-title" className="text-sm font-medium sm:text-base">{MOBILE_APP_PROMO_TITLE}</h2>
              <p className="text-sm text-muted-foreground">{MOBILE_APP_PROMO_TEXT}</p>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-2 sm:flex sm:flex-wrap sm:items-center">
            <Button asChild size="sm" className="btn-lift min-h-11 sm:min-h-9">
              <a href={ANDROID_APP_URL} target="_blank" rel="noopener noreferrer">
                Descarcă din Google Play
              </a>
            </Button>
            <Button type="button" variant="outline" size="sm" className="min-h-11 sm:min-h-9" disabled aria-disabled="true">
              App Store · în curând
            </Button>
            <Button type="button" variant="ghost" size="sm" className="min-h-11 sm:min-h-9" onClick={() => hide(mobileAppPromoInstalled())}>
              Am instalat-o
            </Button>
            <Button type="button" variant="ghost" size="sm" className="min-h-11 sm:min-h-9" onClick={() => hide(mobileAppPromoLater(Date.now()))}>
              Nu acum
            </Button>
          </div>
        </div>
        <div data-mobile-app-qr className="hidden shrink-0 justify-items-center gap-1.5 lg:grid">
          <span className="rounded-lg bg-white p-2">
            <QRCodeSVG value={ANDROID_APP_URL} size={96} bgColor="#ffffff" fgColor="#000000" aria-label="Cod QR către aplicația Habitoo din Google Play" />
          </span>
          <span className="text-xs text-muted-foreground">Scanează cu telefonul</span>
        </div>
      </div>
    </section>
  );
}
