import { Pressable, View } from "react-native";
import { SvgXml } from "react-native-svg";

import { Text } from "@/components/ui/Text";
import { GOOGLE_BUSY_LABEL, GOOGLE_LABEL } from "@/lib/google-sign-in";

// Sigla Google, cu cele patru culori și forma ei, neschimbate (regulile de marcă Google).
const GOOGLE_MARK = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"/><path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"/><path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"/><path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"/></svg>`;

/** „sau” între intrarea cu parolă și cea cu Google. */
export function OrSeparator() {
  return (
    <View className="flex-row items-center gap-inline" accessible={false}>
      <View className="h-px flex-1 bg-border" />
      <Text className="font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground">sau</Text>
      <View className="h-px flex-1 bg-border" />
    </View>
  );
}

/** Butonul Google în tema lui luminoasă sau întunecată, la înălțimea butonului „Intră în cont”. */
export function GoogleButton({ busy, disabled, onPress }: { busy: boolean; disabled: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={busy ? GOOGLE_BUSY_LABEL : GOOGLE_LABEL}
      accessibilityState={{ disabled, busy }}
      disabled={disabled}
      onPress={onPress}
      className="min-h-[52px] flex-row items-center justify-center rounded-control border border-[#747775] bg-white px-[12px] active:opacity-80 dark:border-[#8E918F] dark:bg-[#131314]"
      style={disabled && !busy ? { opacity: 0.5 } : undefined}
    >
      <View accessible={false} style={{ marginRight: 10 }}>
        <SvgXml xml={GOOGLE_MARK} width={18} height={18} />
      </View>
      <Text className="font-m text-[14px] leading-[20px] text-[#1F1F1F] dark:text-[#E3E3E3]">{busy ? GOOGLE_BUSY_LABEL : GOOGLE_LABEL}</Text>
    </Pressable>
  );
}
