"use client";
import { useState } from "react";
import { Check, RotateCcw, X } from "lucide-react";
import { toast } from "sonner";
import { errMsg, usePayActionMutation, usePaymentsQuery, type PayRow } from "@/lib/api";
import { Badge, Card, toneOf } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Chips, Empty, ErrorBox, PageTitle } from "@/components/ui/misc";
import { HeadingSkeleton, ListSkeleton } from "@/components/ui/skeletons";
import { fmtDateTime, fmtToman } from "@/lib/utils";

const KIND = { event: "Event entry", booking: "Spot booking", manager: "Team registration" } as const;

export default function Payments() {
  const [status, setStatus] = useState("awaiting"), [kind, setKind] = useState("all"), [busy, setBusy] = useState<string | null>(null);
  const q = usePaymentsQuery({ status, kind }, { pollingInterval: 30000 }), [act] = usePayActionMutation();
  const run = async (p: PayRow, action: "confirm" | "reject" | "mark_paid" | "mark_unpaid") => {
    setBusy(p.id + action);
    try { await act({ kind: p.kind, id: p.id, action }).unwrap(); toast.success(action === "reject" || action === "mark_unpaid" ? "Payment set to unpaid" : "Payment confirmed"); } catch (e) { toast.error(errMsg(e)); }
    setBusy(null);
  };
  const total = (q.data?.data ?? []).reduce((a, p) => a + p.amount, 0);
  return (
    <div className="mx-auto max-w-3xl pb-4">
      <PageTitle title="Payments" sub="Players report payments they made. Confirm them after the money arrived." />
      <div className="space-y-2"><Chips label="Payment status" value={status} onChange={setStatus} options={[["awaiting", "Waiting"], ["unpaid", "Unpaid"], ["paid", "Paid"], ["all", "All"]]} /><Chips label="Type" value={kind} onChange={setKind} options={[["all", "All types"], ["event", "Events"], ["booking", "Bookings"], ["manager", "Teams"]]} /></div>
      <div className="mt-4">
        {q.isLoading ? <><HeadingSkeleton /><div className="mt-4"><ListSkeleton count={4} className="h-28" /></div></> : q.error ? <ErrorBox message={errMsg(q.error)} retry={() => void q.refetch()} /> : (q.data?.data ?? []).length === 0 ? <Empty>{status === "awaiting" ? "Nothing is waiting for confirmation. 🎉" : "No payments match."}</Empty> : (
          <>
            <p className="mb-3 text-xs text-mute">{q.data?.count} payment{q.data?.count === 1 ? "" : "s"} · {fmtToman(total)}</p>
            <ul className="space-y-2.5">{q.data?.data.map((p) => (
              <li key={`${p.kind}${p.id}`}><Card className="space-y-3 p-4">
                <div className="flex items-start justify-between gap-3"><div className="min-w-0"><div className="text-[11px] font-bold uppercase tracking-wider text-brand">{KIND[p.kind]}</div><div className="truncate font-semibold">{p.player}</div><div className="truncate text-xs text-mute">{p.subject}</div></div><div className="shrink-0 text-right"><div className="font-bold tabular-nums">{fmtToman(p.amount)}</div><Badge tone={toneOf(p.payment_status)} className="mt-1">{p.payment_status}</Badge></div></div>
                <div className="text-[11px] text-mute">Ref {p.ref} · {fmtDateTime(p.created_at)}</div>
                <div className="flex flex-wrap gap-2">
                  {p.payment_status === "awaiting" && <><Button size="sm" variant="ok" loading={busy === p.id + "confirm"} onClick={() => void run(p, "confirm")}><Check size={14} />Confirm</Button><Button size="sm" variant="outline" loading={busy === p.id + "reject"} onClick={() => void run(p, "reject")}><X size={14} />Reject</Button></>}
                  {p.payment_status === "unpaid" && <Button size="sm" variant="ok" loading={busy === p.id + "mark_paid"} onClick={() => void run(p, "mark_paid")}><Check size={14} />Mark as paid (cash)</Button>}
                  {p.payment_status === "paid" && p.kind !== "manager" && <Button size="sm" variant="outline" loading={busy === p.id + "mark_unpaid"} onClick={() => void run(p, "mark_unpaid")}><RotateCcw size={14} />Mark as unpaid</Button>}
                </div>
              </Card></li>))}</ul>
          </>
        )}
      </div>
    </div>
  );
}
