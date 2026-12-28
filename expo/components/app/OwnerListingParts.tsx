import { useState } from "react";
import { FlatList, type NativeScrollEvent, type NativeSyntheticEvent, Pressable, View } from "react-native";

import { Icon, type IconName } from "@/components/app/Icon";
import { Photo } from "@/components/app/Photo";
import { Text } from "@/components/ui/Text";
import { useThemeColors } from "@/lib/theme";

// The pieces a listing's page is made of, shared by MAP Habitoo and Argus.

export function SectionName({ children }: { children: string }) {
  return (
    <Text accessibilityRole="header" className="font-mb text-[13px] leading-[18px] text-muted-foreground">
      {children}
    </Text>
  );
}

export function Action({ icon, label, hint, primary, link, onPress }: { icon: IconName; label: string; hint?: string; primary?: boolean; link?: boolean; onPress: () => void }) {
  const colors = useThemeColors();
  return (
    <Pressable
      accessibilityRole={link ? "link" : "button"}
      accessibilityLabel={hint ? `${label}, ${hint}` : label}
      onPress={onPress}
      className={primary ? "min-h-[52px] flex-1 flex-row items-center justify-center gap-[8px] rounded-[16px] bg-primary px-[12px] py-[8px] active:opacity-80" : "min-h-[52px] flex-1 flex-row items-center justify-center gap-[8px] rounded-[16px] bg-secondary px-[12px] py-[8px] active:opacity-80"}
    >
      <Icon name={icon} size={18} color={primary ? colors.primaryForeground : colors.foreground} weight={2} />
      <Text className={primary ? "shrink font-mb text-[15px] leading-[20px] text-primary-foreground" : "shrink font-mb text-[15px] leading-[20px] text-foreground"} numberOfLines={2}>
        {label}
      </Text>
    </Pressable>
  );
}

/** Every photo of the listing, swiped side to side, with where you are in the set. */
export function Gallery({ images }: { images: string[] }) {
  const [width, setWidth] = useState(0);
  const [index, setIndex] = useState(0);
  const height = width > 0 ? Math.round(width * 0.72) : 240;
  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (width > 0) setIndex(Math.min(images.length - 1, Math.max(0, Math.round(event.nativeEvent.contentOffset.x / width))));
  };
  if (images.length === 0) {
    return (
      <View className="h-[160px] items-center justify-center rounded-[20px] bg-card">
        <Text className="font-ms text-[15px] leading-[21px] text-muted-foreground">Anunțul nu are fotografii.</Text>
      </View>
    );
  }
  return (
    <View className="overflow-hidden rounded-[20px] bg-muted" style={{ height }} onLayout={(event) => setWidth(Math.round(event.nativeEvent.layout.width))}>
      {width > 0 ? (
        <FlatList
          data={images}
          keyExtractor={(url, i) => `${i}-${url}`}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          onScroll={onScroll}
          scrollEventThrottle={32}
          getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
          accessibilityLabel={`Fotografiile anunțului, ${images.length}`}
          renderItem={({ item, index: i }) => <Photo url={item} flat label={`Fotografia ${i + 1} din ${images.length}`} style={{ width, height }} />}
        />
      ) : null}
      {images.length > 1 ? (
        <View pointerEvents="none" className="absolute bottom-[10px] right-[10px] rounded-full bg-black/60 px-[10px] py-[4px]">
          <Text className="font-mb text-[12px] leading-[16px] text-white">
            {index + 1} / {images.length}
          </Text>
        </View>
      ) : null}
    </View>
  );
}
