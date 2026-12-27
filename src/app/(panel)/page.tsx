"use client";
import Link from "next/link";
import { CalendarDays, CreditCard, ImageIcon, MapPin, Swords, Users, UsersRound, type LucideIcon } from "lucide-react";
import { Bars } from "@/components/charts";
import { errMsg, useDashboardQuery } from "@/lib/api";
import { Badge, Card } from "@/components/ui/card";
import { ErrorBox, PageTitle } from "@/components/ui/misc";
import { HeadingSkeleton, ListSkeleton, StatsSkeleton } from "@/components/ui/skeletons";
import { fmtDateTime, fmtToman } from "@/lib/utils";

const Stat = ({ href, label, value, Icon }: { href: string; label: string; value: number; Icon: LucideIcon }) => (
  <Link href={href}><Card className="p-4 transition active:scale-[.98]"><Icon size={18} className="text-brand" /><div className="mt-2 text-3xl font-black tabular-nums">{value}</div><div className="text-xs text-mute">{label}</div></Card></Link>
);

export default function Dashboard() {
  const q = useDashboardQuery(undefined, { pollingInterval: 60000 });
  if (q.isLoading) return <div className="mx-auto max-w-5xl space-y-5"><HeadingSkeleton /><StatsSkeleton /><ListSkeleton count={2} className="h-32" /></div>;
  if (q.error || !q.data) return <div className="mx-auto max-w-5xl"><PageTitle title="Dashboard" /><ErrorBox message={errMsg(q.error)} retry={() => void q.refetch()} /></div>;
  const d = q.data, pend = d.pending.events + d.pending.bookings + d.pending.managers, rev = d.revenue.events + d.revenue.bookings + d.revenue.managers;
  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-4">
      <PageTitle title="Dashboard" sub="What is happening in the app right now." />
      {pend > 0 && <Link href="/payments" className="flex items-center justify-between rounded-2xl bg-gold p-4 text-black"><span className="flex items-center gap-3"><CreditCard size={22} /><span><b className="block">{pend} payment{pend > 1 ? "s" : ""} waiting for you</b><span className="text-xs">{d.pending.events} events · {d.pending.bookings} bookings · {d.pending.managers} team applications</span></span></span><span className="text-sm font-bold">Review →</span></Link>}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        <Stat href="/r/players" label="Players" value={d.counts.players} Icon={Users} /><Stat href="/r/games" label="Active games" value={d.counts.activeGames} Icon={Swords} /><Stat href="/r/spots" label="Spots" value={d.counts.spots} Icon={MapPin} />
        <Stat href="/r/events" label="Events" value={d.counts.events} Icon={CalendarDays} /><Stat href="/r/teams" label="Teams" value={d.counts.teams} Icon={UsersRound} /><Stat href="/r/gallery" label="Photos" value={d.counts.gallery} Icon={ImageIcon} />
      </div>
      <Card className="p-4"><div className="text-xs text-mute">Confirmed income</div><div className="text-3xl font-black tabular-nums">{fmtToman(rev)}</div>
        <div className="mt-3 grid grid-cols-3 gap-2 text-center text-xs">{([["Events", d.revenue.events], ["Bookings", d.revenue.bookings], ["Teams", d.revenue.managers]] as const).map(([l, v]) => <div key={l} className="rounded-xl bg-muted p-2.5"><div className="text-mute">{l}</div><div className="font-bold tabular-nums">{fmtToman(v)}</div></div>)}</div></Card>
      {d.charts && <div className="grid gap-3 md:grid-cols-3"><Bars title="New games, 14 days" data={d.charts.games} /><Bars title="Bookings, 14 days" data={d.charts.bookings} /><Bars title="Event sign-ups, 14 days" data={d.charts.registrations} /></div>}
      <div className="grid gap-6 md:grid-cols-2">
        <section><h2 className="mb-2 font-bold">Next games</h2>{d.nextGames.length === 0 ? <p className="text-sm text-mute">No upcoming games.</p> : <ul className="space-y-2">{d.nextGames.map((g) => <li key={g.id}><Link href="/r/games"><Card className="flex items-center justify-between gap-2 p-3"><span className="min-w-0"><span className="block truncate font-semibold">{g.title || `${g.format} at ${g.spot?.name}`}</span><span className="text-xs text-mute">{fmtDateTime(g.starts_at)} · {g.spot?.name}</span></span><Badge tone="brand">{g.game_players?.[0]?.count ?? 0}/{g.max_players}</Badge></Card></Link></li>)}</ul>}</section>
        <section><h2 className="mb-2 font-bold">Open events</h2>{d.openEvents.length === 0 ? <p className="text-sm text-mute">No open events.</p> : <ul className="space-y-2">{d.openEvents.map((e) => <li key={e.id}><Link href="/r/events"><Card className="p-3"><span className="block truncate font-semibold">{e.title}</span><span className="text-xs text-mute">{fmtDateTime(e.starts_at)} · {e.capacity} players</span></Card></Link></li>)}</ul>}</section>
      </div>
      <section><div className="mb-2 flex items-center justify-between"><h2 className="font-bold">Recent activity</h2><Link href="/audit" className="text-xs text-brand">See all</Link></div>
        <ul className="space-y-1.5 text-xs">{d.audit.map((l) => <li key={l.id} className="flex justify-between gap-3 rounded-xl border border-line bg-surface p-2.5"><span className="min-w-0 truncate"><b>{l.action}</b> · {l.entity} {l.entity_id ?? ""}</span><span className="shrink-0 text-mute">{fmtDateTime(l.at)}</span></li>)}</ul></section>
    </div>
  );
}
