"use client";
import { useState } from "react";
import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import { errMsg, useAuditQuery } from "@/lib/api";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/form";
import { Empty, ErrorBox, PageTitle } from "@/components/ui/misc";
import { ListSkeleton } from "@/components/ui/skeletons";
import { useDebounced } from "@/components/fields";
import { fmtDateTime } from "@/lib/utils";

export default function Audit() {
  const [q, setQ] = useState(""), [page, setPage] = useState(1), dq = useDebounced(q), [open, setOpen] = useState<number | null>(null);
  const r = useAuditQuery({ page, q: dq }), last = Math.max(1, Math.ceil((r.data?.count ?? 0) / 30));
  return (
    <div className="mx-auto max-w-3xl pb-4">
      <PageTitle title="Audit log" sub="Every change made in the app and in this panel." />
      <div className="relative mb-4"><Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-mute" /><Input value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} placeholder="Search action or item…" aria-label="Search" className="pl-10" /></div>
      {r.isLoading ? <ListSkeleton count={6} className="h-16" /> : r.error ? <ErrorBox message={errMsg(r.error)} retry={() => void r.refetch()} /> : (r.data?.data ?? []).length === 0 ? <Empty>No entries.</Empty> : (
        <ul className="space-y-2">{r.data?.data.map((l) => (
          <li key={l.id}><Card className="p-3"><button className="w-full text-left" onClick={() => setOpen(open === l.id ? null : (l.id as number))}><div className="flex justify-between gap-3 text-sm"><b className="truncate">{l.action}</b><span className="shrink-0 text-xs text-mute">{fmtDateTime(l.at)}</span></div><div className="truncate text-xs text-mute">{l.entity} {l.entity_id ?? ""}</div></button>
            {open === l.id && <pre className="mt-2 overflow-x-auto rounded-xl bg-muted p-3 text-[11px]">{JSON.stringify(l.detail, null, 2)}</pre>}</Card></li>))}</ul>
      )}
      <div className="mt-4 flex items-center justify-between text-sm text-mute"><Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}><ChevronLeft size={14} />Newer</Button><span>Page {page} of {last}</span><Button size="sm" variant="outline" disabled={page >= last} onClick={() => setPage(page + 1)}>Older<ChevronRight size={14} /></Button></div>
    </div>
  );
}
