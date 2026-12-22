import { cn } from "@/lib/utils";

export const CARD = "rounded-2xl border border-line bg-surface";
export const Card = ({ className, ...p }: React.ComponentProps<"div">) => <div className={cn(CARD, className)} {...p} />;
type Tone = "line" | "brand" | "gold" | "ok" | "danger";
export const Badge = ({ tone = "line", className, ...p }: React.ComponentProps<"span"> & { tone?: Tone }) => (
  <span className={cn("inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-semibold", tone === "brand" ? "bg-brand text-white" : tone === "gold" ? "bg-gold text-black" : tone === "ok" ? "bg-ok/20 text-ok" : tone === "danger" ? "bg-danger/15 text-danger" : "bg-line text-ink", className)} {...p} />
);
export const toneOf = (v: string): Tone => (["paid", "confirmed", "open", "approved", "live"].includes(v) ? "ok" : ["awaiting", "pending", "closed"].includes(v) ? "gold" : ["cancelled", "rejected", "unpaid"].includes(v) ? "danger" : "line");
