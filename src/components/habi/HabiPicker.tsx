/**
 * HB2 — opțiunile lui Habi, ca în model: modelul, culoarea și fața. Fiecare rând este un grup de alegere
 * (săgețile mută și aleg, Tab trece la grupul următor), cu numele citit de cititorul de ecran.
 */
import { useRef, type CSSProperties, type KeyboardEvent, type ReactNode, type Ref } from "react";
import { HABI_COLORS, HABI_COLOR_KEYS, HABI_FACES, HABI_FACE_KEYS, HABI_MODELS, HABI_MODEL_KEYS, HABI_NAME_SUGGESTIONS, type HabiLook } from "@/lib/habi/habi-look";
import { Habi } from "./Habi";

function Choices<T extends string>({
  title,
  group,
  keys,
  value,
  onChange,
  className,
  option,
}: {
  title: string;
  group: string;
  keys: readonly T[];
  value: T;
  onChange: (next: T) => void;
  className: string;
  option: (key: T) => { label: string; style?: CSSProperties; children?: ReactNode };
}) {
  const ref = useRef<HTMLDivElement>(null);
  const move = (event: KeyboardEvent, index: number) => {
    const step = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 0;
    const target = event.key === "Home" ? 0 : event.key === "End" ? keys.length - 1 : step ? (index + step + keys.length) % keys.length : -1;
    const next = keys[target];
    if (next === undefined) return;
    event.preventDefault();
    onChange(next);
    ref.current?.querySelectorAll<HTMLElement>('[role="radio"]')[target]?.focus();
  };
  const titleId = `habi-${group}-title`;
  return (
    <>
      <h2 id={titleId}>{title}</h2>
      <div ref={ref} role="radiogroup" aria-labelledby={titleId} className={className} data-habi-group={group}>
        {keys.map((key, index) => {
          const view = option(key);
          const on = key === value;
          return (
            <button
              key={key}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={view.label}
              tabIndex={on ? 0 : -1}
              data-value={key}
              style={view.style}
              onClick={() => onChange(key)}
              onKeyDown={(event) => move(event, index)}
            >
              {view.children}
            </button>
          );
        })}
      </div>
    </>
  );
}

/**
 * NU1 — „Numele”: prima secțiune, deasupra modelului. Un câmp și patru sugestii apăsabile; eroarea stă sub câmp
 * și este citită de cititorul de ecran. Regulile numelui sunt în `checkHabiName`, nu aici.
 */
export function HabiNameField({ value, onChange, error, inputRef }: { value: string; onChange: (next: string) => void; error: string | null; inputRef?: Ref<HTMLInputElement> }) {
  return (
    <>
      <h2 id="habi-name-title">Numele</h2>
      <input
        ref={inputRef}
        className="habi-nm"
        type="text"
        name="habi-name"
        data-testid="habi-name"
        aria-labelledby="habi-name-title"
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? "habi-name-error" : undefined}
        autoComplete="off"
        autoCapitalize="words"
        spellCheck={false}
        maxLength={40}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
      {error ? <p id="habi-name-error" className="habi-er" role="alert">{error}</p> : null}
      <div className="habi-sg" role="group" aria-label="Sugestii de nume">
        {HABI_NAME_SUGGESTIONS.map((name) => (
          <button key={name} type="button" aria-pressed={value.trim() === name} onClick={() => onChange(name)}>{name}</button>
        ))}
      </div>
    </>
  );
}

export function HabiPicker({ look, onChange }: { look: HabiLook; onChange: (next: HabiLook, part: "m" | "c" | "f") => void }) {
  return (
    <>
      <Choices
        title="Modelul"
        group="model"
        keys={HABI_MODEL_KEYS}
        value={look.m}
        onChange={(m) => onChange({ ...look, m }, "m")}
        className="habi-md"
        option={(key) => ({
          label: HABI_MODELS[key],
          children: (
            <>
              <Habi look={{ ...look, m: key }} still />
              {HABI_MODELS[key]}
            </>
          ),
        })}
      />
      <Choices
        title={`Culoarea: ${HABI_COLORS[look.c].name.toLowerCase()}`}
        group="color"
        keys={HABI_COLOR_KEYS}
        value={look.c}
        onChange={(c) => onChange({ ...look, c }, "c")}
        className="habi-cl"
        option={(key) => ({
          label: HABI_COLORS[key].name,
          style: { background: `linear-gradient(155deg, ${HABI_COLORS[key].a}, ${HABI_COLORS[key].b})` },
        })}
      />
      <Choices
        title="Fața"
        group="face"
        keys={HABI_FACE_KEYS}
        value={look.f}
        onChange={(f) => onChange({ ...look, f }, "f")}
        className="habi-fc"
        option={(key) => ({ label: HABI_FACES[key], children: HABI_FACES[key] })}
      />
    </>
  );
}
