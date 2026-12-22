import { NextResponse } from "next/server";
import { adminGuard, dbError, fail, logAdmin } from "@/lib/server/guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
interface Row { kind: "event" | "booking" | "manager"; id: string; player: string; subject: string; amount: number; ref: string; payment_status: string; status: string; created_at: string }
type Raw = { id: string; amount: number; ref: string; payment_status: string; status: string; created_at: string; player: { name: string } | null; event?: { title: string } | null; spot?: { name: string } | null; day?: string; team_name?: string };

// GET /api/admin/payments?status=awaiting|unpaid|paid|all&kind=all|event|booking|manager
export async function GET(req: Request) {
  const g = await adminGuard(req); if ("res" in g) return g.res;
  const u = new URL(req.url), status = u.searchParams.get("status") ?? "awaiting", kind = u.searchParams.get("kind") ?? "all";
  const pull = async (k: Row["kind"], table: string, select: string) => {
    if (kind !== "all" && kind !== k) return [] as Row[];
    let q = g.sb.from(table).select(select).order("created_at", { ascending: false }).limit(100);
    if (status !== "all") q = q.eq("payment_status", status);
    if (k === "manager") q = q.neq("status", "rejected");
    const { data, error } = await q; if (error) throw error;
    return ((data ?? []) as unknown as Raw[]).map((x) => ({ kind: k, id: x.id, player: x.player?.name ?? "Deleted player", subject: k === "event" ? x.event?.title ?? "Event" : k === "booking" ? `${x.spot?.name ?? "Spot"} · ${x.day ?? ""}` : `Team ${x.team_name ?? ""}`, amount: x.amount, ref: x.ref, payment_status: x.payment_status, status: x.status, created_at: x.created_at }));
  };
  try {
    const all = (await Promise.all([pull("event", "event_registrations", "id,amount,ref,payment_status,status,created_at,player:players(name),event:events(title)"), pull("booking", "spot_bookings", "id,amount,ref,payment_status,status,created_at,day,player:players(name),spot:spots(name)"), pull("manager", "manager_applications", "id,amount,ref,payment_status,status,created_at,team_name,player:players(name)")])).flat();
    all.sort((a, b) => b.created_at.localeCompare(a.created_at));
    return NextResponse.json({ data: all, count: all.length });
  } catch (e) { return dbError(e as { message: string }); }
}

// POST { kind, id, action: "confirm" | "reject" | "mark_paid" | "mark_unpaid" }
// confirm / reject: for payments a player reported (awaiting). mark_paid / mark_unpaid: for cash payments and corrections.
export async function POST(req: Request) {
  const g = await adminGuard(req); if ("res" in g) return g.res;
  let b: { kind?: string; id?: string; action?: string }; try { b = await req.json(); } catch { return fail("Bad request."); }
  const { kind, id, action } = b;
  if (!id || !["event", "booking", "manager"].includes(kind ?? "") || !["confirm", "reject", "mark_paid", "mark_unpaid"].includes(action ?? "")) return fail("Invalid request.");
  const pay = action === "confirm" || action === "mark_paid";
  const table = kind === "event" ? "event_registrations" : kind === "booking" ? "spot_bookings" : "manager_applications";
  const { data: cur, error: e0 } = await g.sb.from(table).select("payment_status,status").eq("id", id).maybeSingle();
  if (e0) return dbError(e0); if (!cur) return fail("Payment not found.", 404);
  const row = cur as { payment_status: string; status: string };
  if ((action === "confirm" || action === "reject") && row.payment_status !== "awaiting") return fail("That payment is not waiting for confirmation.", 409);
  if (row.status === "cancelled" || row.status === "rejected") return fail("This item is cancelled.", 409);
  if (kind === "manager") {
    if (pay) { if (row.status !== "pending") return fail("This application was already handled.", 409); const { error } = await g.sb.rpc("approve_manager", { p_app: id }); if (error) return dbError(error); }
    else { if (row.status !== "pending") return fail("This team is already approved. Remove the team instead.", 409); const { error } = await g.sb.from(table).update({ payment_status: "unpaid" }).eq("id", id); if (error) return dbError(error); }
  } else {
    const patch = pay ? { payment_status: "paid", status: "confirmed" } : { payment_status: "unpaid" };
    const { error } = await g.sb.from(table).update(patch).eq("id", id); if (error) return dbError(error);
  }
  await logAdmin(g.sb, `payment.${action}`, table, id, { kind });
  return NextResponse.json({ ok: true });
}
