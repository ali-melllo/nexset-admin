"use client";
import { useEffect, useRef, useState } from "react";
import { ImagePlus, Plus, Search, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { errMsg, useItemQuery, useListQuery, useUploadMutation, type Row } from "@/lib/api";
import type { FieldDef } from "@/lib/resources";
import { cn, isoToLocal, localToIso, TZ } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/form";
import { Sheet } from "@/components/ui/sheet";
import Skeleton from "@/components/ui/skeleton";

export const useDebounced = <T,>(v: T, ms = 350) => { const [d, setD] = useState(v); useEffect(() => { const t = setTimeout(() => setD(v), ms); return () => clearTimeout(t); }, [v, ms]); return d; };

// Pick one item of another resource (a spot, a player, a team…). Opens a searchable list; works for thousands of rows.
export function RelationField({ resource, labelKey, value, onChange, nullable, placeholder = "Choose…" }: { resource: string; labelKey: string; value: string | null | undefined; onChange: (v: string | null) => void; nullable?: boolean; placeholder?: string }) {
  const [open, setOpen] = useState(false), [q, setQ] = useState(""), dq = useDebounced(q);
  const cur = useItemQuery({ resource, id: value ?? "" }, { skip: !value });
  const list = useListQuery({ resource, q: dq, size: 20 }, { skip: !open });
  return (
    <>
      <div className="flex gap-2">
        <button type="button" onClick={() => setOpen(true)} className="flex h-12 min-w-0 flex-1 items-center justify-between rounded-xl border border-line bg-bg px-3.5 text-left">
          {value ? (cur.isLoading ? <Skeleton className="h-4 w-32" /> : <span className="truncate">{String(cur.data?.data?.[labelKey] ?? value)}</span>) : <span className="text-mute/70">{placeholder}</span>}
          <Search size={16} className="ml-2 shrink-0 text-mute" />
        </button>
        {nullable && value && <Button type="button" variant="outline" size="icon" aria-label="Clear" onClick={() => onChange(null)}><X size={16} /></Button>}
      </div>
      <Sheet open={open} onClose={() => setOpen(false)} title={`Choose ${resource === "players" ? "a player" : resource.replace(/s$/, "")}`}>
        <Input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search…" aria-label="Search" />
        <div className="mt-3 space-y-2">
          {list.isFetching && !list.data ? [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-14 rounded-xl" />) : (list.data?.data ?? []).map((r: Row) => (
            <button key={r.id} type="button" onClick={() => { onChange(r.id); setOpen(false); }} className={cn("flex w-full items-center justify-between rounded-xl border border-line px-3.5 py-3 text-left", r.id === value && "border-brand")}>
              <span className="min-w-0"><span className="block truncate font-medium">{String(r[labelKey] ?? r.id)}</span><span className="block truncate text-[11px] text-mute">{String(r.area ?? r.city ?? r.nick ?? r.tag ?? r.id)}</span></span>
            </button>
          ))}
          {list.data && list.data.data.length === 0 && <p className="py-6 text-center text-sm text-mute">Nothing found.</p>}
        </div>
      </Sheet>
    </>
  );
}

export function ImageField({ value, onChange }: { value: string | null | undefined; onChange: (v: string | null) => void }) {
  const [up, { isLoading }] = useUploadMutation(); const file = useRef<HTMLInputElement>(null);
  const pick = async (f?: File) => { if (!f) return; try { onChange((await up(f).unwrap()).url); toast.success("Photo uploaded"); } catch (e) { toast.error(errMsg(e)); } if (file.current) file.current.value = ""; };
  return (
    <div className="space-y-2">
      {value && /* eslint-disable-next-line @next/next/no-img-element */ <img src={value} alt="" className="h-36 w-full rounded-2xl object-cover" />}
      <div className="flex gap-2">
        <Input value={value ?? ""} onChange={(e) => onChange(e.target.value || null)} placeholder="https://… or upload" aria-label="Image address" />
        <input ref={file} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => void pick(e.target.files?.[0])} />
        <Button type="button" variant="outline" size="icon" loading={isLoading} onClick={() => file.current?.click()} aria-label="Upload photo"><ImagePlus size={18} /></Button>
      </div>
    </div>
  );
}

// A list of small objects (schedule, prizes, roster…). Keys the form does not show (like player_id) are kept as they are.
export function ObjList({ value, onChange, sub, addLabel }: { value: Row[]; onChange: (v: Row[]) => void; sub: { k: string; label: string; t: "text" | "number" }[]; addLabel: string }) {
  const rows = Array.isArray(value) ? value : [];
  const set = (i: number, k: string, v: string, num: boolean) => onChange(rows.map((r, j) => (j === i ? { ...r, [k]: num ? (v === "" ? "" : Number(v)) : v } : r)));
  return (
    <div className="space-y-2">
      {rows.map((r, i) => (
        <div key={i} className="flex items-start gap-2 rounded-xl border border-line p-2">
          <div className="grid min-w-0 flex-1 grid-cols-2 gap-2">{sub.map((s, n) => <Input key={s.k} type={s.t === "number" ? "number" : "text"} inputMode={s.t === "number" ? "numeric" : undefined} aria-label={s.label} placeholder={s.label} value={String(r[s.k] ?? "")} onChange={(e) => set(i, s.k, e.target.value, s.t === "number")} className={cn("h-11", n === 0 && sub.length % 2 === 1 && "col-span-2")} />)}</div>
          <Button type="button" variant="ghost" size="icon" aria-label="Remove" onClick={() => onChange(rows.filter((_, j) => j !== i))}><Trash2 size={16} /></Button>
        </div>
      ))}
      <Button type="button" variant="outline" size="sm" onClick={() => onChange([...rows, Object.fromEntries(sub.map((s) => [s.k, s.t === "number" ? rows.length + 1 : ""]))])}><Plus size={14} />{addLabel}</Button>
    </div>
  );
}

export function FieldInput({ f, value, onChange }: { f: FieldDef; value: unknown; onChange: (v: unknown) => void }) {
  const v = value as string | number | null | undefined;
  switch (f.t) {
    case "textarea": return <Textarea value={String(v ?? "")} onChange={(e) => onChange(e.target.value)} placeholder={f.placeholder} />;
    case "password": return <Input type="password" autoComplete="new-password" value={String(v ?? "")} onChange={(e) => onChange(e.target.value)} />;
    case "number": return <Input type="number" inputMode="decimal" step={f.step ?? "1"} value={v ?? ""} onChange={(e) => onChange(e.target.value === "" ? "" : Number(e.target.value))} placeholder={f.placeholder} />;
    case "select": return <Select value={String(v ?? "")} onChange={(e) => onChange(e.target.value)}>{f.options.map(([o, l]) => <option key={o} value={o}>{l}</option>)}</Select>;
    case "date": return <Input type="date" value={String(v ?? "")} onChange={(e) => onChange(e.target.value)} />;
    case "datetime": return <div><Input type="datetime-local" value={isoToLocal(v as string)} onChange={(e) => onChange(e.target.value ? localToIso(e.target.value) : null)} /><p className="mt-1 text-[11px] text-mute">Time zone: {TZ}</p></div>;
    case "color": return <div className="flex gap-2"><input type="color" aria-label="Pick a color" value={/^#[0-9a-f]{6}$/i.test(String(v)) ? String(v) : "#1f5fd1"} onChange={(e) => onChange(e.target.value)} className="h-12 w-14 shrink-0 rounded-xl border border-line bg-bg p-1" /><Input value={String(v ?? "")} onChange={(e) => onChange(e.target.value)} placeholder="#1f5fd1" /></div>;
    case "lines": return <Textarea value={Array.isArray(value) ? (value as string[]).join("\n") : ""} onChange={(e) => onChange(e.target.value.split("\n").map((s) => s.trim()).filter(Boolean))} placeholder={f.placeholder} />;
    case "image": return <ImageField value={v as string | null} onChange={onChange} />;
    case "relation": return <RelationField resource={f.resource} labelKey={f.labelKey} value={v as string | null} onChange={onChange} nullable={f.nullable} />;
    case "objlist": return <ObjList value={value as Row[]} onChange={onChange} sub={f.sub} addLabel={f.addLabel} />;
    default: return <Input value={String(v ?? "")} onChange={(e) => onChange(e.target.value)} placeholder={f.placeholder} />;
  }
}
