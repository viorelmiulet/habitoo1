import { SymbolView } from "expo-symbols";
import { memo, type Ref, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import {
  type ColorValue,
  type LayoutChangeEvent,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Animated, {
  type SharedValue,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";

import { dayKey, monthTitle, RO_FIRST_WEEKDAY, weekdayLetters, weeksOf, type YearMonth } from "@/lib/calendar-ro";
import { tick } from "@/lib/haptics";
import { tempo, useReduceMotion } from "@/lib/motion";
import { symbolProps } from "@/lib/symbols";
import { font, space, useThemeColors } from "@/lib/theme";

export { dayKey };
export type { YearMonth };

export type DayMark = {
  /** Strength, drawn as the tint at one of three opacity steps. */
  level: 1 | 2 | 3;
  /** Read by VoiceOver after the date: "headache, moderate". */
  label: string;
};

export type MonthGridHandle = {
  /** Pages to a month, as the arrows do; for a Today button. */
  show: (month: YearMonth) => void;
};

export type MonthGridProps = {
  /** Marks by local date key, `dayKey(date)`: "2026-11-04". */
  marks: Readonly<Record<string, DayMark>>;
  selected?: string | null;
  onSelect?: (key: string) => void;
  onMonthChange?: (month: YearMonth) => void;
  /** First month shown; defaults to this month. */
  initialMonth?: YearMonth;
  /** Months the pager reaches; defaults to the 24 months up to this one. */
  range?: { from: YearMonth; to: YearMonth };
  tint?: ColorValue;
  /** Day numbers on a full-strength mark. */
  onTint?: ColorValue;
  /** 0 is Sunday. Defaults to Monday, whatever the phone's language and region. */
  firstWeekday?: number;
  /** Days after this one are dimmed and can't be picked, unless `futureDays` is set. */
  today?: Date;
  /** A planner: days after today can be picked too. */
  futureDays?: boolean;
  /** What VoiceOver reads for the two arrows. */
  arrowLabels?: { previous: string; next: string };
  ref?: Ref<MonthGridHandle>;
};

const CELL = 46;
const DISC = 34;
const RING = 40;
const TITLE = 28;
const LEVEL_OPACITY = { 1: 0.22, 2: 0.5, 3: 1 } as const;

const addMonths = ({ year, month }: YearMonth, n: number): YearMonth => {
  const d = new Date(year, month + n, 1);
  return { year: d.getFullYear(), month: d.getMonth() };
};
const monthIndex = (m: YearMonth) => m.year * 12 + m.month;

const ROWS = 6;

/** A paging month calendar, in Romanian on any phone (words and week from lib/calendar-ro.ts): seven `flex: 1` cells a row, marks in one hue at three strengths, today ringed. */
export function MonthGrid({
  marks,
  selected = null,
  onSelect,
  onMonthChange,
  initialMonth,
  range,
  tint,
  onTint = "#ffffff",
  firstWeekday,
  today = new Date(),
  futureDays = false,
  arrowLabels = { previous: "Luna anterioară", next: "Luna următoare" },
  ref,
}: MonthGridProps) {
  const c = useThemeColors();
  const color = tint ?? c.primary;
  const reduceMotion = useReduceMotion();
  const todayKey = dayKey(today);
  const thisMonth = { year: today.getFullYear(), month: today.getMonth() };
  const from = range?.from ?? addMonths(thisMonth, -23);
  const to = range?.to ?? thisMonth;
  const start = monthIndex(from);
  const months = useMemo(
    () => Array.from({ length: monthIndex(to) - start + 1 }, (_, i) => addMonths(from, i)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [start, monthIndex(to)],
  );
  const first = firstWeekday ?? RO_FIRST_WEEKDAY;
  const initial = Math.min(months.length - 1, Math.max(0, monthIndex(initialMonth ?? to) - start));
  const [page, setPage] = useState(initial);
  const [width, setWidth] = useState(0);
  const list = useRef<Animated.FlatList<YearMonth>>(null);
  const scrollX = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => {
    scrollX.value = e.contentOffset.x;
  });

  const weekdays = useMemo(() => weekdayLetters(first), [first]);

  const settle = (next: number) => {
    if (next === page || next < 0 || next >= months.length) return;
    setPage(next);
    tick();
    onMonthChange?.(months[next]);
  };
  const go = (next: number) => {
    if (next < 0 || next >= months.length) return;
    list.current?.scrollToIndex({ index: next, animated: !reduceMotion });
    settle(next);
  };

  useImperativeHandle(ref, () => ({ show: (m: YearMonth) => go(monthIndex(m) - start) }));

  const onLayout = (e: LayoutChangeEvent) => {
    // Unrounded: paging snaps to the list's real width, and a rounded page drifts off it.
    const w = e.nativeEvent.layout.width;
    if (w !== width) {
      scrollX.value = page * w;
      setWidth(w);
    }
  };

  const roll = useAnimatedStyle(() => ({
    transform: [{ translateY: width > 0 ? -(scrollX.value / width) * TITLE : -page * TITLE }],
  }));

  return (
    <View onLayout={onLayout}>
      <View style={styles.header}>
        <View
          style={styles.titleWindow}
          accessible
          accessibilityRole="header"
          accessibilityLabel={monthTitle(months[page])}
        >
          <Animated.View style={roll}>
            {months.map((m) => (
              <Text key={monthIndex(m)} style={[styles.title, { color: c.foreground }]} numberOfLines={1}>
                {monthTitle(m)}
              </Text>
            ))}
          </Animated.View>
        </View>
        <Arrow symbol="chevron.left" label={arrowLabels.previous} disabled={page === 0} onPress={() => go(page - 1)} />
        <Arrow
          symbol="chevron.right"
          label={arrowLabels.next}
          disabled={page === months.length - 1}
          onPress={() => go(page + 1)}
        />
      </View>
      <View style={styles.weekdays} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {weekdays.map((w, i) => (
          <Text key={i} style={[styles.weekday, { color: c.mutedForeground }]}>
            {w}
          </Text>
        ))}
      </View>
      {width > 0 ? (
        <Animated.FlatList
          ref={list}
          data={months}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          initialScrollIndex={initial}
          getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
          windowSize={3}
          initialNumToRender={1}
          maxToRenderPerBatch={2}
          keyExtractor={(m) => String(monthIndex(m))}
          onScroll={onScroll}
          scrollEventThrottle={16}
          onMomentumScrollEnd={(e) => settle(Math.round(e.nativeEvent.contentOffset.x / width))}
          style={{ height: CELL * ROWS }}
          renderItem={({ item, index }) => (
            <MonthPage
              month={item}
              width={width}
              current={index === page}
              first={first}
              marks={marks}
              selected={selected}
              todayKey={todayKey}
              future={futureDays}
              color={color}
              onTint={onTint}
              reduceMotion={reduceMotion}
              onSelect={onSelect}
            />
          )}
        />
      ) : (
        <View style={{ height: CELL * ROWS }} />
      )}
    </View>
  );
}

function Arrow({ symbol, label, disabled, onPress }: { symbol: "chevron.left" | "chevron.right"; label: string; disabled: boolean; onPress: () => void }) {
  const c = useThemeColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      // A static style: NativeWind's Pressable drops the function form, and the 44 pt target with it.
      style={[styles.arrow, { opacity: disabled ? 0.3 : 1 }]}
      className="active:opacity-50"
    >
      <SymbolView {...symbolProps(symbol, { weight: "semibold" })} size={18} tintColor={c.primary} />
    </Pressable>
  );
}

type MonthPageProps = {
  month: YearMonth;
  width: number;
  current: boolean;
  first: number;
  marks: Readonly<Record<string, DayMark>>;
  selected: string | null;
  todayKey: string;
  future: boolean;
  color: ColorValue;
  onTint: ColorValue;
  reduceMotion: boolean;
  onSelect?: (key: string) => void;
};

const MonthPage = memo(
  function MonthPage({ month, width, current, first, marks, selected, todayKey, future, color, onTint, reduceMotion, onSelect }: MonthPageProps) {
    const c = useThemeColors();
    const weeks = useMemo(() => weeksOf(month, first), [month, first]);
    const cellWidth = (width - space.margin * 2) / 7;
    let at: { row: number; col: number } | null = null;
    weeks.forEach((week, row) =>
      week.forEach((cell, col) => {
        if (cell && cell.key === selected) at = { row, col };
      }),
    );
    return (
      <View
        style={[styles.page, { width }]}
        accessibilityElementsHidden={!current}
        importantForAccessibility={current ? "auto" : "no-hide-descendants"}
      >
        <Plate at={at} cellWidth={cellWidth} reduceMotion={reduceMotion} />
        {weeks.map((week, row) => (
          <View key={row} style={styles.week}>
            {week.map((cell, col) =>
              cell ? (
                <Day
                  key={cell.key}
                  dayKey={cell.key}
                  day={cell.day}
                  label={cell.label}
                  mark={marks[cell.key]}
                  isToday={cell.key === todayKey}
                  isSelected={cell.key === selected}
                  isFuture={!future && cell.key > todayKey}
                  color={color}
                  onTint={onTint}
                  foreground={c.foreground}
                  muted={c.mutedForeground}
                  onSelect={onSelect}
                />
              ) : (
                <View key={`blank-${col}`} style={styles.cell} />
              ),
            )}
          </View>
        ))}
      </View>
    );
  },
  (a, b) =>
    a.month === b.month &&
    a.width === b.width &&
    a.current === b.current &&
    a.first === b.first &&
    a.marks === b.marks &&
    a.todayKey === b.todayKey &&
    a.future === b.future &&
    a.color === b.color &&
    a.onTint === b.onTint &&
    a.reduceMotion === b.reduceMotion &&
    a.onSelect === b.onSelect &&
    // Only the pages holding the old or new selection redraw when it moves.
    (a.selected === b.selected ||
      (!a.selected?.startsWith(monthPrefix(a.month)) && !b.selected?.startsWith(monthPrefix(b.month)))),
);

const monthPrefix = (m: YearMonth) => `${m.year}-${String(m.month + 1).padStart(2, "0")}-`;

function Plate({ at, cellWidth, reduceMotion }: { at: { row: number; col: number } | null; cellWidth: number; reduceMotion: boolean }) {
  const c = useThemeColors();
  const x = useSharedValue(at ? at.col * cellWidth : 0);
  const y = useSharedValue(at ? at.row * CELL : 0);
  const was = useRef(at);
  useEffect(() => {
    if (!at) {
      was.current = null;
      return;
    }
    const tx = at.col * cellWidth;
    const ty = at.row * CELL;
    if (was.current && !reduceMotion) {
      const spring = { dampingRatio: 0.82, duration: tempo.press + 60 };
      x.value = withSpring(tx, spring);
      y.value = withSpring(ty, spring);
    } else {
      x.value = tx;
      y.value = ty;
    }
    was.current = at;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [at?.row, at?.col, cellWidth]);
  return <PlateView x={x} y={y} width={cellWidth} visible={Boolean(at)} color={c.secondary} />;
}

function PlateView({ x, y, width, visible, color }: { x: SharedValue<number>; y: SharedValue<number>; width: number; visible: boolean; color: string }) {
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }, { translateY: y.value }] }));
  if (!visible) return null;
  return <Animated.View pointerEvents="none" style={[styles.plate, { width: width - 2, backgroundColor: color }, style]} />;
}

type DayProps = {
  dayKey: string;
  day: number;
  label: string;
  mark?: DayMark;
  isToday: boolean;
  isSelected: boolean;
  isFuture: boolean;
  color: ColorValue;
  onTint: ColorValue;
  foreground: string;
  muted: string;
  onSelect?: (key: string) => void;
};

const Day = memo(function Day({ dayKey: key, day, label, mark, isToday, isSelected, isFuture, color, onTint, foreground, muted, onSelect }: DayProps) {
  const ink = isFuture ? muted : mark?.level === 3 ? onTint : foreground;
  return (
    <Pressable
      style={styles.cell}
      disabled={isFuture}
      onPress={() => {
        if (isSelected) return;
        tick();
        onSelect?.(key);
      }}
      accessibilityRole="button"
      accessibilityLabel={[label, mark?.label, isToday ? "azi" : null].filter(Boolean).join(", ")}
      accessibilityState={{ selected: isSelected, disabled: isFuture }}
    >
      {isToday ? <View style={[styles.ring, { borderColor: foreground }]} /> : null}
      {mark ? <View style={[styles.disc, { backgroundColor: color, opacity: LEVEL_OPACITY[mark.level] }]} /> : null}
      <Text
        style={[styles.number, { color: ink, fontFamily: isToday || isSelected ? font.heavy : font.medium, opacity: isFuture ? 0.5 : 1 }]}
        allowFontScaling={false}
      >
        {day}
      </Text>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", paddingLeft: space.margin, paddingRight: space.margin - 10, height: 44 },
  titleWindow: { flex: 1, height: TITLE, overflow: "hidden" },
  title: { height: TITLE, fontSize: 20, lineHeight: TITLE, fontFamily: font.heavy },
  arrow: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  weekdays: { flexDirection: "row", paddingHorizontal: space.margin, paddingTop: space.stack, paddingBottom: space.inline },
  weekday: { flex: 1, textAlign: "center", fontSize: 13, lineHeight: 18, fontFamily: font.bold },
  page: { paddingHorizontal: space.margin },
  week: { flexDirection: "row", height: CELL },
  cell: { flex: 1, alignItems: "center", justifyContent: "center" },
  plate: { position: "absolute", left: space.margin + 1, top: 1, height: CELL - 2, borderRadius: 14 },
  ring: { position: "absolute", width: RING, height: RING, borderRadius: RING / 2, borderWidth: 1.5 },
  disc: { position: "absolute", width: DISC, height: DISC, borderRadius: DISC / 2 },
  number: { fontSize: 17, lineHeight: 22, fontFamily: font.medium, fontVariant: ["tabular-nums"] },
});
