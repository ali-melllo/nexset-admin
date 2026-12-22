"use client";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const PageTitle = ({ title, sub, right }: { title: string; sub?: string; right?: React.ReactNode }) => (
  <div className="mb-4 flex items-end justify-between gap-3"><div><h1 className="text-2xl font-bold leading-tight">{title}</h1>{sub && <p className="text-sm text-mute">{sub}</p>}</div>{right}</div>
);
export const ErrorBox = ({ message, retry }: { message: string; retry?: () => void }) => (
  <div role="alert" className="flex items-center justify-between gap-3 rounded-2xl border border-danger/30 bg-danger/10 p-3.5 text-sm"><span>{message}</span>{retry && <Button size="sm" variant="outline" onClick={retry}><RefreshCw size={14} />Retry</Button>}</div>
);
export const Empty = ({ children }: { children: React.ReactNode }) => <div className="rounded-2xl border border-dashed border-line p-8 text-center text-sm text-mute">{children}</div>;
export const Chips = ({ value, onChange, options, label }: { value: string; onChange: (v: string) => void; options: [string, string][]; label: string }) => (
  <div role="radiogroup" aria-label={label} className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
    {options.map(([v, l]) => <button key={v} role="radio" aria-checked={value === v} onClick={() => onChange(v)} className={cn("h-9 shrink-0 rounded-full px-4 text-xs font-semibold transition", value === v ? "bg-brand text-white" : "border border-line bg-surface text-mute")}>{l}</button>)}
  </div>
);
