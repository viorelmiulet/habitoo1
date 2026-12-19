import { View } from "react-native";

import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";

/** What failed, in plain words, and a way to try again. */
export function LoadError({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <View className="mx-margin mt-inset rounded-card bg-card p-inset">
      <Text className="font-ms">{message}</Text>
      {onRetry ? (
        <Button variant="tinted" className="mt-item min-h-[48px]" onPress={onRetry}>
          Reîncearcă
        </Button>
      ) : null}
    </View>
  );
}
