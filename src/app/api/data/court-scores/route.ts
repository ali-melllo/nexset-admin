import { NextResponse } from "next/server";
import { adminGuard, dbError, fail, logAdmin } from "@/lib/server/guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET: open events that have courts, with their scores. POST: change one side of one court by +1, -1 or reset.
export async function GET(req: Request) {
  const g = await adminGuard(req); if ("res" in g) return g.res;
  const ev = await g.sb.from("events").select("id,title,courts").eq("status", "open").order("starts_at").limit(20);
  if (ev.error) return dbError(ev.error);
  const events = (ev.data ?? []).filter((e) => Array.isArray(e.courts) && e.courts.length);
  const sc = await g.sb.from("event_court_scores").select("*").in("event_id", events.map((e) => e.id));
  if (sc.error) return dbError(sc.error);
  return NextResponse.json({ events, scores: sc.data });
}
export async function POST(req: Request) {
  const g = await adminGuard(req); if ("res" in g) return g.res;
  const b = (await req.json().catch(() => ({}))) as { event?: string; court?: string; side?: "a" | "b" | "reset"; delta?: number };
  if (!b.event || !b.court || !["a", "b", "reset"].includes(b.side ?? "") || (b.side !== "reset" && b.delta !== 1 && b.delta !== -1)) return fail("Bad request.");
  const cur = await g.sb.from("event_court_scores").select("a,b").eq("event_id", b.event).eq("court", b.court).maybeSingle();
  if (cur.error) return dbError(cur.error);
  const next = b.side === "reset" ? { a: 0, b: 0 } : { a: cur.data?.a ?? 0, b: cur.data?.b ?? 0 };
  if (b.side !== "reset") next[b.side!] = Math.max(0, next[b.side!] + b.delta!);
  const { error } = await g.sb.from("event_court_scores").upsert({ event_id: b.event, court: b.court, ...next });
  if (error) return dbError(error);
  if (b.side === "reset") await logAdmin(g.sb, "reset", "court-score", b.event, { court: b.court });
  return NextResponse.json(next);
}
