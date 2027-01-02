import { useId, type ReactNode } from "react";
import * as RadioGroupPrimitive from "@radix-ui/react-radio-group";
import { Link } from "@tanstack/react-router";
import { AlertTriangle, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AGENCY_BANK_SETTINGS_LINK } from "@/lib/agency-bank";
import {
  BNR_RATE_UNAVAILABLE, RESERVATION_IBAN_AGENT_HINT, RESERVATION_IBAN_NOTICE, RESERVATION_OMIT_BANK_LABEL, RESERVATION_IBAN_ADMIN_ACTION,
  RESERVATION_MAX_DAYS, type BnrRate,
} from "@/lib/contracts/reservation";
import {
  RESERVATION_CHOICES, RESERVATION_DEED_DATE_MISSING, RESERVATION_SECTIONS, reservationDeedDateProblem, reservationFormWarnings, reservationRateLine,
  type ReservationField, type ReservationForm,
} from "@/lib/contracts/reservation-form";
import { cn } from "@/lib/utils";

/** Identificatorul câmpului în pagină, ca fereastra să poată duce agentul la primul câmp cu problemă. */
export const reservationFieldId = (field: ReservationField) => `rz-${field}`;

type Option = { value: string; label: string };

/** Un grup de opțiuni ca rând de carduri cu bifă: un singur ales, săgeți și Tab ca la orice grup de opțiuni. */
function OptionCards({ field, label, options, value, onChange, error, wide }: {
  field: ReservationField; label: string; options: readonly Option[]; value: string; onChange: (value: string) => void; error?: string | undefined; wide?: boolean;
}) {
  const labelId = useId();
  return (
    <div className="space-y-1.5">
      <p id={labelId} className="text-sm font-medium leading-none">{label}</p>
      <RadioGroupPrimitive.Root
        id={reservationFieldId(field)}
        aria-labelledby={labelId}
        aria-invalid={error ? true : undefined}
        value={value}
        onValueChange={onChange}
        className={cn("grid gap-2", wide ? "grid-cols-1" : options.length === 3 ? "sm:grid-cols-3" : "sm:grid-cols-2")}
      >
        {options.map((option) => (
          <RadioGroupPrimitive.Item
            key={option.value}
            value={option.value}
            className="group flex min-h-[44px] w-full cursor-pointer items-center gap-2.5 rounded-[12px] border border-border bg-card px-3 py-2.5 text-left text-sm text-foreground outline-hidden transition-colors hover:border-gold/60 focus-visible:ring-2 focus-visible:ring-ring data-[state=checked]:border-gold data-[state=checked]:bg-gold-tint"
          >
            <span aria-hidden="true" className="flex size-5 shrink-0 items-center justify-center rounded-full border border-border bg-background text-gold-foreground group-data-[state=checked]:border-gold group-data-[state=checked]:bg-gold">
              <RadioGroupPrimitive.Indicator><Check className="size-3.5" strokeWidth={3} /></RadioGroupPrimitive.Indicator>
            </span>
            <span className="min-w-0">{option.label}</span>
          </RadioGroupPrimitive.Item>
        ))}
      </RadioGroupPrimitive.Root>
      <FieldError text={error} />
    </div>
  );
}

function FieldError({ text }: { text?: string | undefined }) {
  return text ? <p role="alert" className="text-xs font-medium text-destructive">{text}</p> : null;
}
function Notice({ text }: { text: string | null }) {
  return text ? (
    <p role="status" className="flex items-start gap-1.5 rounded-[12px] border border-gold/40 bg-gold-tint p-2.5 text-xs text-foreground">
      <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />{text}
    </p>
  ) : null;
}

function TextField({ field, label, value, onChange, error, type = "text", className, placeholder, inputMode, min, max, maxLength, children }: {
  field: ReservationField; label: string; value: string; onChange: (value: string) => void; error?: string | undefined; type?: "text" | "date";
  className?: string; placeholder?: string; inputMode?: "decimal" | "numeric"; min?: string; max?: string; maxLength?: number; children?: ReactNode;
}) {
  const id = reservationFieldId(field);
  return (
    <div className={cn("min-w-0 space-y-1.5", className)}>
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} type={type} value={value} placeholder={placeholder} inputMode={inputMode} min={min} max={max} maxLength={maxLength}
        aria-invalid={error ? true : undefined} onChange={(event) => onChange(event.target.value)} />
      {children}
      <FieldError text={error} />
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="min-w-0 space-y-4 rounded-[14px] border border-border bg-card p-4 sm:p-5" aria-label={title}>
      <h3 className="text-sm font-semibold">{title}</h3>
      {children}
    </section>
  );
}

const amount = (value: string) => value.replace(/[^\d.,]/g, "");
function addDays(iso: string, days: number) {
  const date = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return undefined;
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/**
 * RZ2B: secțiunile formularului „Contract de rezervare”. Numai afișare și stare de formular; regulile, textele
 * opțiunilor și avertismentele vin din `reservation-form.ts` și `reservation.ts`.
 */
export function ReservationFields({ form, onChange, errors, today, rate, rateKnown, ibanMissing, admin, buyer }: {
  form: ReservationForm;
  onChange: (next: ReservationForm) => void;
  /** Mesajele câmpurilor obligatorii, după o încercare de creare. */
  errors: Partial<Record<ReservationField, string>>;
  today: string;
  rate: BnrRate | null;
  /** Cursul a fost cerut și răspunsul a sosit (chiar și fără curs). */
  rateKnown: boolean;
  ibanMissing: boolean;
  admin: boolean;
  /** Alegerea din CRM, scanarea actului și a doua persoană, cu componentele ferestrei. */
  buyer: ReactNode;
}) {
  const set = <K extends keyof ReservationForm>(key: K, value: ReservationForm[K]) => onChange({ ...form, [key]: value });
  const choice = <K extends keyof typeof RESERVATION_CHOICES>(key: K, wide = false) => (
    <OptionCards field={key} label={RESERVATION_CHOICES[key].label} options={RESERVATION_CHOICES[key].options} value={form[key]} wide={wide}
      onChange={(value) => set(key, value as ReservationForm[K])} error={errors[key]} />
  );
  const warnings = reservationFormWarnings(form, rate);
  const rateLine = reservationRateLine(form.reservationEur, rate);
  const dateProblem = reservationDeedDateProblem(form.deedDate, today);
  const dateMissing = dateProblem === RESERVATION_DEED_DATE_MISSING;
  return (
    <div className="space-y-4" data-reservation-form>
      <Section title={RESERVATION_SECTIONS.apartment}>
        {choice("stage")}
        {form.stage === "future" ? (
          <TextField field="completionDate" label="Termen de finalizare" type="date" value={form.completionDate} onChange={(value) => set("completionDate", value)} error={errors.completionDate} className="sm:max-w-[240px]" />
        ) : null}
        <TextField field="address" label="Adresa imobilului" value={form.address} onChange={(value) => set("address", value)} error={errors.address} maxLength={300} placeholder="Str. …, nr. …, bl. …, localitate, județ" />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <TextField field="apartment" label="Apartament nr." value={form.apartment} onChange={(value) => set("apartment", value)} error={errors.apartment} maxLength={20} />
          <TextField field="staircase" label="Scara" value={form.staircase} onChange={(value) => set("staircase", value)} error={errors.staircase} maxLength={20} />
          <TextField field="floor" label="Etaj" value={form.floor} onChange={(value) => set("floor", value)} error={errors.floor} maxLength={20} />
          <TextField field="rooms" label="Camere" value={form.rooms} onChange={(value) => set("rooms", value)} error={errors.rooms} maxLength={20} />
        </div>
        {choice("landBook")}
        {form.landBook === "yes" ? (
          <div className="grid gap-3 sm:grid-cols-3">
            <TextField field="landBookNumber" label="Carte funciară nr." value={form.landBookNumber} onChange={(value) => set("landBookNumber", value)} error={errors.landBookNumber} maxLength={60} />
            <TextField field="cadastralNumber" label="Nr. cadastral" value={form.cadastralNumber} onChange={(value) => set("cadastralNumber", value)} error={errors.cadastralNumber} maxLength={60} />
            <TextField field="uat" label="UAT" value={form.uat} onChange={(value) => set("uat", value)} error={errors.uat} maxLength={120} />
          </div>
        ) : null}
        {choice("parking")}
        {form.parking !== "none" ? (
          <TextField field="parkingNumber" label="Numărul locului (opțional)" value={form.parkingNumber} onChange={(value) => set("parkingNumber", value)} error={errors.parkingNumber} maxLength={20} className="sm:max-w-[240px]" />
        ) : null}
      </Section>

      <Section title={RESERVATION_SECTIONS.shares}>
        {choice("landShare", true)}
        {choice("roadShare", true)}
        {form.roadShare === "set" ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <TextField field="roadShareValue" label="Cota" value={form.roadShareValue} onChange={(value) => set("roadShareValue", value)} error={errors.roadShareValue} maxLength={60} placeholder="ex. 1/24" />
            <TextField field="roadCadastralNumber" label="Nr. cadastral drum" value={form.roadCadastralNumber} onChange={(value) => set("roadCadastralNumber", value)} error={errors.roadCadastralNumber} maxLength={60} />
          </div>
        ) : null}
      </Section>

      <Section title={RESERVATION_SECTIONS.buyer}>
        <div id={reservationFieldId("buyer")} tabIndex={-1} className="space-y-3 outline-hidden">
          {buyer}
          <FieldError text={errors.buyer} />
        </div>
      </Section>

      <Section title={RESERVATION_SECTIONS.price}>
        <TextField field="priceEur" label="Preț (EUR)" value={form.priceEur} onChange={(value) => set("priceEur", amount(value))} error={errors.priceEur} inputMode="decimal" className="sm:max-w-[240px]" />
        {choice("vat")}
        {form.vat === "included" || form.vat === "excluded" ? (
          <TextField field="vatRate" label="Cota TVA (%)" value={form.vatRate} onChange={(value) => set("vatRate", amount(value))} error={errors.vatRate} inputMode="decimal" className="sm:max-w-[160px]" />
        ) : null}
        {choice("payment")}
        {form.payment === "credit" ? (
          <TextField field="creditEur" label="Valoarea creditului, în EUR (opțional)" value={form.creditEur} onChange={(value) => set("creditEur", amount(value))} error={errors.creditEur} inputMode="decimal" className="sm:max-w-[280px]" />
        ) : null}
      </Section>

      <Section title={RESERVATION_SECTIONS.reservation}>
        <TextField field="reservationEur" label="Suma (EUR)" value={form.reservationEur} onChange={(value) => set("reservationEur", amount(value))} error={errors.reservationEur} inputMode="decimal" className="sm:max-w-[240px]">
          {rateLine ? <p className="text-xs text-muted-foreground" data-rate-line>{rateLine}</p> : null}
          {rateKnown && !rate ? <p role="alert" className="text-xs font-medium text-destructive">{BNR_RATE_UNAVAILABLE}</p> : null}
        </TextField>
        <Notice text={warnings.amount} />
        {choice("reservationMethod")}
        <Notice text={warnings.method} />
        {form.reservationMethod === "transfer" ? (
          <label htmlFor={reservationFieldId("omitBankAccount")} className="flex min-h-[44px] cursor-pointer items-center gap-2.5 text-sm">
            <Checkbox id={reservationFieldId("omitBankAccount")} checked={form.omitBankAccount === "yes"}
              onCheckedChange={(checked) => set("omitBankAccount", checked === true ? "yes" : "")} />
            <span>{RESERVATION_OMIT_BANK_LABEL}</span>
          </label>
        ) : null}
        {ibanMissing && form.omitBankAccount !== "yes" ? (
          <div role="status" data-iban-missing className="space-y-2 rounded-[12px] border border-gold/40 bg-gold-tint p-3 text-sm text-foreground">
            <p className="flex items-start gap-1.5"><AlertTriangle className="mt-0.5 size-4 shrink-0" />{RESERVATION_IBAN_NOTICE}</p>
            {admin ? (
              <Button asChild size="sm" variant="outline" className="min-h-[44px]">
                <Link {...AGENCY_BANK_SETTINGS_LINK} target="_blank" rel="noopener">{RESERVATION_IBAN_ADMIN_ACTION}</Link>
              </Button>
            ) : <p>{RESERVATION_IBAN_AGENT_HINT}</p>}
          </div>
        ) : null}
      </Section>

      <Section title={RESERVATION_SECTIONS.notary}>
        {choice("notary")}
        <TextField field="deedDate" label="Data stabilită pentru actul autentic" type="date" value={form.deedDate} onChange={(value) => set("deedDate", value)}
          min={today || undefined} max={today ? addDays(today, RESERVATION_MAX_DAYS) : undefined}
          error={errors.deedDate ?? (dateProblem && !dateMissing ? dateProblem : undefined)} className="sm:max-w-[280px]">
          {dateMissing && !errors.deedDate ? <p className="text-xs text-muted-foreground">Rezervarea poate dura cel mult {RESERVATION_MAX_DAYS} de zile.</p> : null}
        </TextField>
      </Section>

      <Section title={RESERVATION_SECTIONS.agency}>
        {choice("buyerCommission")}
        <TextField field="locality" label="Localitatea încheierii" value={form.locality} onChange={(value) => set("locality", value)} error={errors.locality} maxLength={120} className="sm:max-w-[320px]" />
      </Section>
    </div>
  );
}
