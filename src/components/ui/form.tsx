import * as React from "react";
import * as SwitchPrimitive from "@radix-ui/react-switch";
import { cn } from "@/lib/utils";

const base = "w-full rounded-xl border border-line bg-bg px-3.5 py-3 text-ink outline-none placeholder:text-mute/70 focus:border-brand disabled:opacity-50";
export const Input = ({ className, ...p }: React.ComponentProps<"input">) => <input className={cn(base, "h-12", className)} {...p} />;
export const Textarea = ({ className, ...p }: React.ComponentProps<"textarea">) => <textarea className={cn(base, "min-h-24 resize-y", className)} {...p} />;
export const Select = ({ className, ...p }: React.ComponentProps<"select">) => <select className={cn(base, "h-12 appearance-none bg-[length:1rem] pr-9", className)} {...p} />;
export const Label = ({ className, ...p }: React.ComponentProps<"label">) => <label className={cn("mb-1.5 block text-xs font-medium text-mute", className)} {...p} />;
export const Switch = ({ className, ...p }: React.ComponentProps<typeof SwitchPrimitive.Root>) => (
  <SwitchPrimitive.Root className={cn("relative h-7 w-12 shrink-0 rounded-full bg-line transition data-[state=checked]:bg-brand", className)} {...p}>
    <SwitchPrimitive.Thumb className="block size-6 translate-x-0.5 rounded-full bg-white shadow transition data-[state=checked]:translate-x-[22px]" />
  </SwitchPrimitive.Root>
);
export const Field = ({ label, hint, error, children }: { label: string; hint?: string; error?: string | null; children: React.ReactNode }) => (
  <div><Label>{label}</Label>{children}{hint && !error && <p className="mt-1 text-[11px] text-mute">{hint}</p>}{error && <p role="alert" className="mt-1 text-[11px] text-danger">{error}</p>}</div>
);
