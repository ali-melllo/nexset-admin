import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

const variants = cva("inline-flex shrink-0 select-none items-center justify-center gap-2 whitespace-nowrap rounded-full text-sm font-semibold transition active:scale-[.97] disabled:pointer-events-none disabled:opacity-50", {
  variants: {
    variant: { default: "bg-brand text-white", gold: "bg-gold text-black", ok: "bg-ok text-white", outline: "border border-line bg-surface text-ink", ghost: "text-mute hover:bg-muted", danger: "bg-danger text-white", "danger-outline": "border border-danger/40 text-danger" },
    size: { default: "h-11 px-5", sm: "h-9 px-4 text-xs", icon: "size-11" },
  }, defaultVariants: { variant: "default", size: "default" },
});
export interface ButtonProps extends React.ComponentProps<"button">, VariantProps<typeof variants> { asChild?: boolean; loading?: boolean }
export function Button({ className, variant, size, asChild, loading, children, disabled, ...props }: ButtonProps) {
  const C = asChild ? Slot : "button";
  return <C className={cn(variants({ variant, size }), className)} disabled={disabled || loading} {...props}>{asChild ? children : <>{loading && <Loader2 className="size-4 animate-spin" />}{children}</>}</C>;
}
