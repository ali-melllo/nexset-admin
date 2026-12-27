import { NextResponse } from "next/server";
import { adminGuard, dbError } from "@/lib/server/guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const g = await adminGuard(req); if ("res" in g) return g.res;
  const { sb } = g, head = { count: "exact" as const, head: true };
  const nowIso = new Date().toISOString();
  const [players, spots, events, teams, gallery, activeGames, regPay, bookPay, appPay, paidReg, paidBook, paidApp, next, audit, openEvents] = await Promise.all([
    sb.from("players").select("id", head), sb.from("spots").select("id", head), sb.from("events").select("id", head), sb.from("teams").select("id", head), sb.from("gallery_images").select("id", head),
    sb.from("spot_games").select("id", head).in("status", ["open", "live"]).gte("starts_at", new Date(Date.now() - 3 * 36e5).toISOString()),
    sb.from("event_registrations").select("id", head).eq("payment_status", "awaiting"), sb.from("spot_bookings").select("id", head).eq("payment_status", "awaiting"), sb.from("manager_applications").select("id", head).eq("payment_status", "awaiting").eq("status", "pending"),
    sb.from("event_registrations").select("amount").eq("payment_status", "paid").limit(10000), sb.from("spot_bookings").select("amount").eq("payment_status", "paid").limit(10000), sb.from("manager_applications").select("amount").eq("payment_status", "paid").limit(10000),
    sb.from("spot_games").select("id,title,starts_at,format,status,max_players,spot:spots(name),game_players(count)").in("status", ["open", "live"]).gte("starts_at", nowIso).order("starts_at").limit(5),
    sb.from("audit_logs").select("id,at,action,entity,entity_id").order("at", { ascending: false }).limit(8),
    sb.from("events").select("id,title,starts_at,capacity,status").eq("status", "open").order("starts_at").limit(4),
  ]);
  const bad = [players, spots, events, regPay, bookPay, appPay, next, audit].find((x) => x.error);
  if (bad?.error) return dbError(bad.error);
  const sum = (r: { data: { amount: number }[] | null }) => (r.data ?? []).reduce((a, x) => a + (x.amount ?? 0), 0);
  const since = new Date(Date.now() - 13 * 864e5).toISOString().slice(0, 10);
  const series = async (table: string) => {
    const { data } = await sb.from(table).select("created_at").gte("created_at", since).limit(10000);
    return Array.from({ length: 14 }, (_, i) => { const day = new Date(Date.now() - (13 - i) * 864e5).toISOString().slice(0, 10); return { label: day.slice(5), value: (data ?? []).filter((r) => String(r.created_at).startsWith(day)).length }; });
  };
  const [games, bookings, registrations] = await Promise.all([series("spot_games"), series("spot_bookings"), series("event_registrations")]);
  return NextResponse.json({
    charts: { games, bookings, registrations },
    counts: { players: players.count ?? 0, spots: spots.count ?? 0, events: events.count ?? 0, teams: teams.count ?? 0, gallery: gallery.count ?? 0, activeGames: activeGames.count ?? 0 },
    pending: { events: regPay.count ?? 0, bookings: bookPay.count ?? 0, managers: appPay.count ?? 0 },
    revenue: { events: sum(paidReg), bookings: sum(paidBook), managers: sum(paidApp) },
    nextGames: next.data ?? [], openEvents: openEvents.data ?? [], audit: audit.data ?? [],
  });
}
