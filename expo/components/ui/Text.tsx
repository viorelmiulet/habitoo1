import { Text as RNText, type TextProps as RNTextProps } from "react-native";

import { cn } from "@/lib/utils";

interface TextProps extends RNTextProps {
  variant?: "default" | "title" | "subtitle" | "caption";
}

const variantStyles = {
  default: "font-m text-[17px] leading-[24px] text-foreground",
  title: "font-mx tracking-[-0.85px] text-[34px] leading-[41px] text-foreground",
  subtitle: "font-mb text-[22px] leading-[28px] text-foreground",
  caption: "font-m dark:font-ms text-[13px] leading-[18px] text-muted-foreground",
};

export function Text({ variant = "default", className, ...props }: TextProps) {
  return <RNText className={cn(variantStyles[variant], className)} {...props} />;
}
