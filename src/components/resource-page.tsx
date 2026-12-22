"use client";
import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ChevronLeft, ChevronRight, Plus, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { errMsg, useCreateMutation, useListQuery, useRemoveMutation, useUpdateMutation, type Row } from "@/lib/api";
import { RESOURCES, type Cfg, type FieldDef } from "@/lib/resources";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/form";
import { Confirm, Sheet } from "@/components/ui/sheet";
import { Empty, ErrorBox, PageTitle } from "@/components/ui/misc";
import { GridSkeleton, HeadingSkeleton } from "@/components/ui/skeletons";
import { FieldInput, RelationField, useDebounced } from "@/components/fields";
import RowTools from "@/components/tools";

const SIZE = 20;

function RowCard({ cfg, r, onOpen }: { cfg: Cfg; r: Row; onOpen: () => void }) {
  const c = cfg.card(r);
  return (
    <button onClick={onOpen} className="flex w-full items-center gap-3 rounded-2xl border border-line bg-surface p-3 text-left transition active:scale-[.99]">
      {c.image ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={c.image} alt="" className="size-16 shrink-0 rounded-xl object-cover" /> : c.dot ? <span className="size-3 shrink-0 rounded-full" style={{ background: c.dot }} /> : null}
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold leading-tight">{c.title}</span>
        {c.sub && <span className="block truncate text-xs text-mute">{c.sub}</span>}
        {c.badges && c.badges.length > 0 && <span className="mt-1.5 flex flex-wrap gap-1.5">{c.badges.map((b, i) => <Badge key={i} tone={b.tone}>{b.t}</Badge>)}</span>}
        {c.meta && c.meta.length > 0 && <span className="mt-1 block truncate text-[11px] text-mute">{c.meta.join(" · ")}</span>}
      </span>
      <ChevronRight size={18} className="shrink-0 text-mute" />
    </button>
  );
}

function EditBody({ cfg, row, extra, onClose, onChanged }: { cfg: Cfg; row: Row | null; extra: Row; onClose: () => void; onChanged: () => void }) {
  const creating = !row;
  const [vals, setVals] = useState<Row>(() => (row ? { ...row } : { ...cfg.defaults, ...extra }));
  const [err, setErr] = useState<string | null>(null), [ask, setAsk] = useState(false);
  const [create, c1] = useCreateMutation(), [update, c2] = useUpdateMutation(), [remove, c3] = useRemoveMutation();
  const fields = cfg.fields.filter((f) => !(f.createOnly && !creating));
  const set = (k: string, v: unknown) => setVals((x) => ({ ...x, [k]: v }));

  const save = async () => {
    setErr(null);
    const body: Row = {};
    for (const f of fields) { const v = vals[f.k]; if (creating ? v !== undefined : JSON.stringify(v) !== JSON.stringify(row?.[f.k])) body[f.k] = v; }
    for (const f of fields) if (f.req && creating && (body[f.k] === undefined || body[f.k] === "" || body[f.k] === null)) { setErr(`${f.label} is required.`); return; }
    if (!creating && Object.keys(body).length === 0) { onClose(); return; }
    try {
      if (creating) await create({ resource: cfg.key, body }).unwrap(); else await update({ resource: cfg.key, id: row.id, body }).unwrap();
      toast.success(creating ? `${cfg.singular[0].toUpperCase()}${cfg.singular.slice(1)} created` : "Saved"); onChanged(); onClose();
    } catch (e) { setErr(errMsg(e)); }
  };
  const del = async () => { try { await remove({ resource: cfg.key, id: row?.id ?? "" }).unwrap(); toast.success("Deleted"); setAsk(false); onChanged(); onClose(); } catch (e) { setAsk(false); setErr(errMsg(e)); } };

  return (
    <Sheet open onClose={onClose} wide={fields.some((f) => f.t === "objlist")} title={creating ? `New ${cfg.singular}` : cfg.card(row).title} description={creating ? undefined : `Edit ${cfg.singular}`}
      footer={<div className="flex gap-2">{!creating && cfg.canDelete && <Button variant="danger-outline" size="icon" aria-label="Delete" onClick={() => setAsk(true)}><Trash2 size={18} /></Button>}<Button className="flex-1" loading={c1.isLoading || c2.isLoading} onClick={() => void save()}>{creating ? "Create" : "Save changes"}</Button></div>}>
      {row && <RowTools cfg={cfg} row={row} done={onChanged} />}
      <div className="space-y-4 pb-2">
        {fields.map((f: FieldDef) => <Field key={f.k} label={`${f.label}${f.req ? " *" : ""}`} hint={f.hint}><FieldInput f={f} value={vals[f.k]} onChange={(v) => set(f.k, v)} /></Field>)}
        {err && <p role="alert" className="rounded-xl bg-danger/10 p-3 text-sm text-danger">{err}</p>}
      </div>
      <Confirm open={ask} onClose={() => setAsk(false)} title={`Delete this ${cfg.singular}?`} text="This cannot be undone. Anything linked to it may be removed too." action="Delete" loading={c3.isLoading} onConfirm={() => void del()} />
    </Sheet>
  );
}

function Inner({ cfg }: { cfg: Cfg }) {
  const sp = useSearchParams();
  const [q, setQ] = useState(""), [page, setPage] = useState(1);
  const [filters, setFilters] = useState<Record<string, string>>(() => Object.fromEntries((cfg.filters ?? []).map((f) => [f.k, sp.get(`f_${f.k}`) ?? ""]).filter(([, v]) => v)));
  const [edit, setEdit] = useState<{ id: string | null; snap: Row | null } | null>(null);
  const dq = useDebounced(q);
  useEffect(() => setPage(1), [dq, filters]);
  const list = useListQuery({ resource: cfg.key, page, size: SIZE, q: dq, filters: useMemo(() => Object.fromEntries(Object.entries(filters).filter(([, v]) => v)), [filters]) });
  const searchable = cfg.key !== "matches";
  const total = list.data?.count ?? 0, last = Math.max(1, Math.ceil(total / SIZE));
  const fresh = edit?.id ? list.data?.data.find((r) => r.id === edit.id) ?? edit.snap : null;

  return (
    <div className="mx-auto max-w-5xl pb-6">
      <PageTitle title={cfg.label} sub={cfg.sub} right={cfg.canCreate ? <Button size="sm" onClick={() => setEdit({ id: null, snap: null })}><Plus size={16} />New</Button> : undefined} />
      <div className="space-y-2.5">
        {searchable && <div className="relative"><Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-mute" /><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${cfg.label.toLowerCase()}…`} aria-label="Search" className="pl-10" /></div>}
        {(cfg.filters ?? []).length > 0 && (
          <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
            {(cfg.filters ?? []).map((f) => "options" in f
              ? <Select key={f.k} aria-label={f.label} value={filters[f.k] ?? ""} onChange={(e) => setFilters((x) => ({ ...x, [f.k]: e.target.value }))}><option value="">{f.label}: all</option>{f.options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select>
              : <RelationField key={f.k} resource={f.resource} labelKey={f.labelKey} value={filters[f.k] || null} onChange={(v) => setFilters((x) => ({ ...x, [f.k]: v ?? "" }))} nullable placeholder={`${f.label}: all`} />)}
          </div>
        )}
      </div>
      <div className="mt-4">
        {list.isLoading ? <GridSkeleton count={6} className="h-24" /> : list.error ? <ErrorBox message={errMsg(list.error)} retry={() => void list.refetch()} /> : (list.data?.data ?? []).length === 0 ? <Empty>Nothing here yet.{cfg.canCreate && <> Tap <b>New</b> to add the first {cfg.singular}.</>}</Empty> : (
          <div className={cn("grid gap-2.5 md:grid-cols-2 xl:grid-cols-3", list.isFetching && "opacity-60 transition-opacity")}>{list.data?.data.map((r) => <RowCard key={r.id} cfg={cfg} r={r} onOpen={() => setEdit({ id: r.id, snap: r })} />)}</div>
        )}
      </div>
      {total > SIZE && (
        <div className="mt-4 flex items-center justify-between text-sm text-mute">
          <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}><ChevronLeft size={14} />Prev</Button>
          <span>{(page - 1) * SIZE + 1}–{Math.min(page * SIZE, total)} of {total}</span>
          <Button size="sm" variant="outline" disabled={page >= last} onClick={() => setPage((p) => p + 1)}>Next<ChevronRight size={14} /></Button>
        </div>
      )}
      {edit && <EditBody key={`${edit.id ?? "new"}-${fresh?.status ?? ""}-${fresh?.payment_status ?? ""}`} cfg={cfg} row={fresh} extra={Object.fromEntries(Object.entries(filters).filter(([, v]) => v))} onClose={() => setEdit(null)} onChanged={() => void list.refetch()} />}
    </div>
  );
}
// Receives only the resource name (a string): the config holds functions, which cannot cross from a server component.
export default function ResourcePage({ resource }: { resource: string }) { const cfg = RESOURCES[resource]; return cfg ? <Suspense fallback={<HeadingSkeleton />}><Inner cfg={cfg} /></Suspense> : null; }
