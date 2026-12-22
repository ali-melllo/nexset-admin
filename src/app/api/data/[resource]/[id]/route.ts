import { NextResponse } from "next/server";
import { adminGuard, dbError, fail, logAdmin, syncManager } from "@/lib/server/guard";
import { coerce, RESOURCES } from "@/lib/server/resources";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ resource: string; id: string }> };

export async function GET(req: Request, { params }: Ctx) {
  const g = await adminGuard(req); if ("res" in g) return g.res;
  const { resource, id } = await params, r = RESOURCES[resource]; if (!r) return fail("Unknown resource.", 404);
  const { data, error } = await g.sb.from(r.table).select(r.select).eq(r.pk, id).maybeSingle();
  if (error) return dbError(error); if (!data) return fail("Not found.", 404);
  return NextResponse.json({ data });
}

export async function PATCH(req: Request, { params }: Ctx) {
  const g = await adminGuard(req); if ("res" in g) return g.res;
  const { resource, id } = await params, r = RESOURCES[resource]; if (!r) return fail("Unknown resource.", 404);
  let body: Record<string, unknown>; try { body = (await req.json()) as Record<string, unknown>; } catch { return fail("Bad request."); }
  const c = coerce(r, body, false); if ("error" in c) return fail(c.error);
  if (Object.keys(c.values).length === 0) return fail("Nothing to change.");
  const { data, error } = await g.sb.from(r.table).update(c.values).eq(r.pk, id).select().maybeSingle();
  if (error) return dbError(error); if (!data) return fail("Not found.", 404);
  if (r.afterWrite === "teams" && "manager_player_id" in c.values) await syncManager(g.sb, data as { id: string; manager_player_id: string | null });
  await logAdmin(g.sb, "update", r.table, id, { fields: Object.keys(c.values) });
  return NextResponse.json({ data });
}

export async function DELETE(req: Request, { params }: Ctx) {
  const g = await adminGuard(req); if ("res" in g) return g.res;
  const { resource, id } = await params, r = RESOURCES[resource]; if (!r) return fail("Unknown resource.", 404);
  if (!r.remove) return fail("This item cannot be deleted.", 405);
  let loginId: string | null = null;
  if (r.table === "players") { const { data: p } = await g.sb.from("players").select("user_id").eq("id", id).maybeSingle(); loginId = (p as { user_id: string | null } | null)?.user_id ?? null; }
  const { data, error } = await g.sb.from(r.table).delete().eq(r.pk, id).select(r.pk);
  if (error) return dbError(error); if (!data?.length) return fail("Not found.", 404);
  if (loginId) await g.sb.auth.admin.deleteUser(loginId); // the player can no longer sign in either
  await logAdmin(g.sb, "delete", r.table, id);
  return NextResponse.json({ ok: true });
}
