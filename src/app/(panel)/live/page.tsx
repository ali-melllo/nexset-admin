"use client";
import { useCallback, useEffect, useState } from "react";
import { fmtDateTime, fmtToman } from "@/lib/utils";

const call = async <T,>(url: string, body?: unknown): Promise<T> => {
  const r = await fetch(url, { method: body ? "POST" : "GET", headers: { "x-requested-with": "Haikyuu-admin", "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new Error(j?.error ?? "Request failed.");
  return j as T;
};
interface Scores { events: { id: string; title: string; courts: { name: string; format: string }[] }[]; scores: { event_id: string; court: string; a: number; b: number }[] }
interface Pay { key: string; player: string; spot: string; starts?: string; amount: number; step: number }
const STEP = ["", "Arrived", "Money received", "Confirmed"];

export default function Live() {
  const [data, setData] = useState<Scores | null>(null), [pays, setPays] = useState<Pay[] | null>(null);
  const [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try { const [s, p] = await Promise.all([call<Scores>("/api/data/court-scores"), call<Pay[]>("/api/data/court-payments")]); setData(s); setPays(p); setErr(""); }
    catch (e) { setErr((e as Error).message); }
  }, []);
  useEffect(() => { void load(); const t = setInterval(() => void load(), 10000); return () => clearInterval(t); }, [load]);
  // One change at a time, so quick taps cannot overwrite each other.
  const score = async (event: string, court: string, side: string, delta: number) => {
    if (busy) return;
    setBusy(true);
    try { await call("/api/data/court-scores", { event, court, side, delta }); await load(); } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  };
  const btn = "rounded-lg border border-line py-2 text-sm font-semibold disabled:opacity-40";
  return (<div className="mx-auto max-w-5xl space-y-6">
    <h1 className="text-2xl font-black">Live scores and court payments</h1>
    {err && <p role="alert" className="rounded-xl border border-line bg-surface p-3 text-sm">{err} <button onClick={() => void load()} className="underline">Retry</button></p>}
    {!data && !err && <div className="h-32 animate-pulse rounded-2xl bg-surface" />}
    {data && !data.events.length && <p className="text-sm text-mute">No open events with courts.</p>}
    {data?.events.map((e) => <section key={e.id}><h2 className="mb-2 font-bold">{e.title}</h2>
      <div className="grid gap-3 md:grid-cols-2">{e.courts.map((c) => { const s = data.scores.find((x) => x.event_id === e.id && x.court === c.name); return (
        <div key={c.name} className="rounded-2xl border border-line bg-surface p-4">
          <div className="flex justify-between text-sm"><b>{c.name}</b><span>{c.format}</span></div>
          <p className="py-2 text-center text-4xl font-black tabular-nums">{s?.a ?? 0} : {s?.b ?? 0}</p>
          <div className="grid grid-cols-4 gap-1">{([["a", 1], ["a", -1], ["b", -1], ["b", 1]] as const).map(([side, d]) => <button key={side + d} disabled={busy} onClick={() => void score(e.id, c.name, side, d)} className={btn}>{side.toUpperCase()} {d > 0 ? "+1" : "−1"}</button>)}</div>
          <button disabled={busy} onClick={() => void score(e.id, c.name, "reset", 0)} className="mt-2 text-xs underline">Reset</button>
        </div>); })}</div></section>)}
    <section><h2 className="mb-1 font-bold">Court payments</h2><p className="mb-2 text-xs text-mute">View only. Court owners confirm these in the app.</p>
      {pays && !pays.length && <p className="text-sm text-mute">No payments yet.</p>}
      <ul className="space-y-2">{pays?.map((p) => <li key={p.key} className="flex justify-between gap-3 rounded-xl border border-line bg-surface p-3 text-sm"><span><b>{p.player}</b><br />{p.spot}{p.starts ? `, ${fmtDateTime(p.starts)}` : ""}</span><span className="text-end">{fmtToman(p.amount)}<br />{STEP[p.step]}</span></li>)}</ul>
    </section>
  </div>);
}
