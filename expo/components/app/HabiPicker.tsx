import { LinearGradient } from "expo-linear-gradient";
import type { Ref } from "react";
import { Keyboard, Pressable, type TextInputInstance, View } from "react-native";

import { Habi } from "@/components/app/Habi";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { HABI_COLOR_KEYS, HABI_COLORS, HABI_FACE_KEYS, HABI_FACES, HABI_MODEL_KEYS, HABI_MODELS, HABI_NAME_HEADING, HABI_NAME_MAX, HABI_NAME_SUGGESTIONS, type HabiLook, habiNameOr } from "@/lib/habi-look";
import { ICON_GRADIENT } from "@/lib/home-icons";
import { brand, useThemeColors } from "@/lib/theme";
import { cn } from "@/lib/utils";

// The fine light along a swatch's top edge, as in the model.
const TOP_LIGHT = "inset 0 1px 0 #ffffff59";
const MODEL_GAP = 10;
const COLOR_GAP = 12;

function Heading({ children, first }: { children: string; first?: boolean }) {
  return (
    <Text accessibilityRole="header" className={cn("mb-[12px] font-mx text-[17px] leading-[24px] text-foreground", first ? "mt-0" : "mt-[26px]")}>
      {children}
    </Text>
  );
}

/**
 * „Numele”, the first section of „Alege-ți asistentul” and „Asistentul meu”: the field and the four suggestions. The
 * rules are `checkHabiName`'s; the screen checks at saving and passes the message, which stands under the field.
 * „Gata” on the keyboard closes it. Rendered only where the CRM knows about names.
 */
export function HabiNameField({ value, onChange, error, disabled, inputRef, onFocus }: { value: string; onChange: (next: string) => void; error: string | null; disabled?: boolean; inputRef?: Ref<TextInputInstance>; onFocus?: () => void }) {
  const colors = useThemeColors();
  const chosen = habiNameOr(value);
  return (
    <View className="mb-[26px]">
      <Heading first>{HABI_NAME_HEADING}</Heading>
      <Input
        ref={inputRef}
        testID="habi-name"
        value={value}
        onChangeText={onChange}
        onFocus={onFocus}
        editable={!disabled}
        // Room to type one too many, so the message says why; the rule itself is checked at saving.
        maxLength={HABI_NAME_MAX * 2}
        autoCapitalize="words"
        autoCorrect={false}
        autoComplete="off"
        returnKeyType="done"
        submitBehavior="blurAndSubmit"
        onSubmitEditing={() => Keyboard.dismiss()}
        accessibilityLabel={HABI_NAME_HEADING}
        accessibilityHint={error ?? undefined}
        aria-invalid={error ? true : undefined}
        className="min-h-[50px] rounded-[16px] border-[2px] bg-card px-[16px] py-[11px] font-ms text-[17px] leading-[23px]"
        style={{ borderColor: error ? colors.destructive : "transparent" }}
      />
      {error ? (
        <Text testID="habi-name-error" accessibilityRole="alert" accessibilityLiveRegion="polite" className="mt-[8px] font-ms text-[15px] leading-[21px] text-destructive">
          {error}
        </Text>
      ) : null}
      <View accessibilityLabel="Sugestii de nume" className="mt-[12px] flex-row flex-wrap gap-[8px]">
        {HABI_NAME_SUGGESTIONS.map((name) => {
          const on = name === chosen && value.trim() === name;
          return (
            <Pressable
              key={name}
              accessibilityRole="button"
              accessibilityLabel={name}
              accessibilityState={{ selected: on, disabled }}
              disabled={disabled}
              onPress={() => onChange(name)}
              className={cn("min-h-[44px] min-w-[44px] items-center justify-center rounded-[14px] border-[2px] px-[16px] active:opacity-80", on ? "bg-secondary" : "bg-card")}
              style={{ borderColor: on ? brand.brass : "transparent" }}
            >
              <Text className="font-ms text-[15px] leading-[21px] text-foreground">{name}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/**
 * The options of „Alege-ți asistentul” and „Asistentul meu”, laid out as the model's narrow screen: the models three
 * on a row, the colours four on a row, the two faces side by side. Each group is a choice of one; the chosen colour
 * is told apart by its ring as well. `width` is the room the groups have.
 */
export function HabiPicker({ look, onChange, width, disabled }: { look: HabiLook; onChange: (next: HabiLook) => void; width: number; disabled?: boolean }) {
  const colors = useThemeColors();
  // To the hundredth of a point, so three always fit the row.
  const modelWidth = Math.floor(((width - MODEL_GAP * 2) / 3) * 100) / 100;
  const colorWidth = Math.floor(((width - COLOR_GAP * 3) / 4) * 100) / 100;
  return (
    <View>
      <Heading first>Modelul</Heading>
      <View accessibilityRole="radiogroup" accessibilityLabel="Modelul" className="flex-row flex-wrap" style={{ gap: MODEL_GAP }}>
        {HABI_MODEL_KEYS.map((key) => {
          const on = key === look.m;
          return (
            <Pressable
              key={key}
              accessibilityRole="radio"
              accessibilityLabel={HABI_MODELS[key]}
              accessibilityState={{ checked: on, disabled }}
              aria-checked={on}
              disabled={disabled}
              onPress={() => onChange({ ...look, m: key })}
              className={cn("min-h-[44px] items-center rounded-[20px] border-[3px] px-[5px] pb-[8px] pt-[11px] active:opacity-80", on ? "bg-secondary" : "bg-card")}
              style={{ width: modelWidth, borderColor: on ? brand.brass : "transparent" }}
            >
              <Habi look={{ ...look, m: key }} still width={66} />
              <Text className="mt-[9px] text-center font-ms text-[15px] leading-[21.75px] text-foreground">{HABI_MODELS[key]}</Text>
            </Pressable>
          );
        })}
      </View>

      <Heading>{`Culoarea: ${HABI_COLORS[look.c].name.toLowerCase()}`}</Heading>
      <View accessibilityRole="radiogroup" accessibilityLabel="Culoarea" className="flex-row flex-wrap" style={{ gap: COLOR_GAP }}>
        {HABI_COLOR_KEYS.map((key) => {
          const on = key === look.c;
          const { a, b, name } = HABI_COLORS[key];
          return (
            <Pressable
              key={key}
              accessibilityRole="radio"
              accessibilityLabel={name}
              accessibilityState={{ checked: on, disabled }}
              aria-checked={on}
              disabled={disabled}
              onPress={() => onChange({ ...look, c: key })}
              className="h-[50px] active:opacity-80"
              style={{ width: colorWidth }}
            >
              {/* The ring of the chosen colour: 3 pt of the page, then 3 pt of the text colour, outside the swatch. */}
              {on ? <View pointerEvents="none" style={{ position: "absolute", left: -6, top: -6, right: -6, bottom: -6, borderRadius: 23, borderWidth: 3, borderColor: colors.foreground }} /> : null}
              <LinearGradient colors={[a, b]} start={ICON_GRADIENT.start} end={ICON_GRADIENT.end} style={{ flex: 1, borderRadius: 17 }} />
              <View pointerEvents="none" style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0, borderRadius: 17, boxShadow: TOP_LIGHT }} />
            </Pressable>
          );
        })}
      </View>

      <Heading>Fața</Heading>
      <View accessibilityRole="radiogroup" accessibilityLabel="Fața" className="flex-row gap-[10px]">
        {HABI_FACE_KEYS.map((key) => {
          const on = key === look.f;
          return (
            <Pressable
              key={key}
              accessibilityRole="radio"
              accessibilityLabel={`Fața ${HABI_FACES[key].toLowerCase()}`}
              accessibilityState={{ checked: on, disabled }}
              aria-checked={on}
              disabled={disabled}
              onPress={() => onChange({ ...look, f: key })}
              className={cn("min-h-[50px] flex-1 items-center justify-center rounded-[16px] border-[3px] px-[13px] active:opacity-80", on ? "bg-secondary" : "bg-card")}
              style={{ borderColor: on ? brand.brass : "transparent" }}
            >
              <Text className="text-center font-ms text-[16px] leading-[23px] text-foreground">{HABI_FACES[key]}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** The model's two kinds of button: the gold one and the quiet one. */
export function HabiButton({ kind, children, disabled, onPress }: { kind: "gold" | "quiet" | "flat"; children: string; disabled?: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      className={cn("min-h-[50px] items-center justify-center rounded-[15px] active:opacity-80", kind === "gold" ? "bg-brass px-[24px]" : "px-[20px]", kind === "quiet" && "bg-secondary", disabled && "opacity-50")}
    >
      <Text className={cn("text-center text-[16px] leading-[23px]", kind === "gold" ? "font-mx" : "font-ms text-foreground")} style={kind === "gold" ? { color: brand.navy } : undefined}>
        {children}
      </Text>
    </Pressable>
  );
}
