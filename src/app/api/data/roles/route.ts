import { NextResponse } from "next/server";
import { adminGuard, dbError, fail, logAdmin } from "@/lib/server/guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET: everyone who has a staff role. POST { player_id, role: "admin" | "organizer", grant: boolean }.
export async function GET(req: Request) {
  const g = await adminGuard(req); if ("res" in g) return g.res;
  const { data: roles, error } = await g.sb.from("user_roles").select("user_id,role"); if (error) return dbError(error);
  const ids = [...new Set((roles ?? []).map((r) => r.user_id as string))];
  const { data: pl } = ids.length ? await g.sb.from("players").select("id,name,nick,user_id").in("user_id", ids) : { data: [] };
  const by = new Map((pl ?? []).map((p) => [p.user_id as string, p]));
  const out = ids.map((uid) => ({ user_id: uid, player: by.get(uid) ?? null, roles: (roles ?? []).filter((r) => r.user_id === uid).map((r) => r.role as string) }));
  return NextResponse.json({ data: out });
}

export async function POST(req: Request) {
  const g = await adminGuard(req); if ("res" in g) return g.res;
  let b: { player_id?: string; role?: string; grant?: boolean }; try { b = await req.json(); } catch { return fail("Bad request."); }
  if (!b.player_id || !["admin", "organizer"].includes(b.role ?? "")) return fail("Invalid request.");
  const { data: p } = await g.sb.from("players").select("id,user_id").eq("id", b.player_id).maybeSingle();
  const pl = p as { id: string; user_id: string | null } | null;
  if (!pl) return fail("Player not found.", 404);
  if (!pl.user_id) return fail("This player has no login account, so a role cannot be attached.", 409);
  if (b.grant) {
    const { error } = await g.sb.from("user_roles").upsert({ user_id: pl.user_id, role: b.role });
    if (error) return dbError(error);
  } else {
    if (b.role === "admin") { const { count } = await g.sb.from("user_roles").select("user_id", { count: "exact", head: true }).eq("role", "admin"); if ((count ?? 0) <= 1) return fail("You cannot remove the last admin.", 409); }
    const { error } = await g.sb.from("user_roles").delete().eq("user_id", pl.user_id).eq("role", b.role as string);
    if (error) return dbError(error);
  }
  await logAdmin(g.sb, b.grant ? "role.grant" : "role.revoke", "user_roles", pl.id, { role: b.role });
  return NextResponse.json({ ok: true });
}
