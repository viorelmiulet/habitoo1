/** TR1 — rândul de pe Acasă pentru cine a oprit ghidurile automate: turul nu pornește singur, doar se oferă. */
import { MyHabi } from "@/components/habi/habi-look-context";
import { tourCopy } from "@/lib/habi-tour/tour";
import { useHabiTour } from "./tour-context";

export function TourInviteRow() {
  const tour = useHabiTour();
  if (!tour.row) return null;
  return (
    <div className="tr-row" data-testid="tour-invite-row">
      <span className="tr-row-bot" aria-hidden><MyHabi full={false} still /></span>
      <p>{tourCopy.row}</p>
      <button type="button" className="hb-gb" onClick={tour.startFromRow}>{tourCopy.rowStart}</button>
      <button type="button" className="tr-x" aria-label={tourCopy.rowClose} onClick={tour.dismissRow}>×</button>
    </div>
  );
}
