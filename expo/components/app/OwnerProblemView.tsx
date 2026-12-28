import { View } from "react-native";

import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import type { OwnerProblem } from "@/lib/owner-listings";

/** Why a screen has nothing to show (no internet, no access, a listing that is gone), and a way to try again when that can help. */
export function OwnerProblemView({ problem, onRetry }: { problem: OwnerProblem; onRetry: () => void }) {
  return (
    <View accessibilityRole="alert" className="mx-[20px] mt-[16px] gap-[4px] rounded-[20px] bg-card p-[16px]">
      <Text accessibilityRole="header" className="font-mx text-[18px] leading-[24px] tracking-[-0.2px] text-foreground">
        {problem.title}
      </Text>
      <Text className="font-m text-[15px] leading-[21px] text-muted-foreground">{problem.message}</Text>
      {problem.retry ? (
        <Button variant="tinted" className="mt-[12px] min-h-[48px]" onPress={onRetry}>
          Reîncearcă
        </Button>
      ) : null}
    </View>
  );
}
