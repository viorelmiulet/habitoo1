import { Text } from "@/components/ui/Text";
import { cn } from "@/lib/utils";

export function SectionTitle({ children, className }: { children: string; className?: string }) {
  return (
    <Text accessibilityRole="header" className={cn("mb-item font-mb text-[22px] leading-[28px] text-foreground", className)}>
      {children}
    </Text>
  );
}
