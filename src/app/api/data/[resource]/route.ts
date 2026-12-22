import { NextResponse } from "next/server";
import { adminGuard, dbError, fail, logAdmin, syncManager } from "@/lib/server/guard";
import { createPlayer } from "@/lib/server/accounts";
import { cleanSearch, coerce, RESOURCES } from "@/lib/server/resources";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ resource: string }> };

// GET /api/admin/<resource>?page=1&size=20&q=text&sort=col&dir=asc|desc&f_<column>=value
export async function GET(req: Request, { params }: Ctx) {
  const g = await adminGuard(req); if ("res" in g) return g.res;
  const r = RESOURCES[(await params).resource]; if (!r) return fail("Unknown resource.", 404);
  const u = new URL(req.url), page = Math.max(1, Number(u.searchParams.get("page")) || 1), size = Math.min(100, Math.max(1, Number(u.searchParams.get("size")) || 20));
  let q = g.sb.from(r.table).select(r.select, { count: "exact" });
  const term = cleanSearch(u.searchParams.get("q") ?? "");
  if (term && r.search.length) q = q.or(r.search.map((c) => `${c}.ilike.%${term}%`).join(","));
  for (const c of r.filters) { const v = u.searchParams.get(`f_${c}`); if (v) q = q.eq(c, v); }
  const sort = u.searchParams.get("sort") ?? r.order, col = sort === r.order || sort === r.pk || r.filters.includes(sort) || sort in r.fields || sort === "created_at" ? sort : r.order;
  const asc = u.searchParams.get("dir") ? u.searchParams.get("dir") === "asc" : (r.asc ?? true);
  const { data, error, count } = await q.order(col, { ascending: asc }).range((page - 1) * size, page * size - 1);
  if (error) return dbError(error);
  return NextResponse.json({ data, count: count ?? 0, page, size });
}

export async function POST(req: Request, { params }: Ctx) {
  const g = await adminGuard(req); if ("res" in g) return g.res;
  const r = RESOURCES[(await params).resource]; if (!r) return fail("Unknown resource.", 404);
  if (!r.create) return fail("This item cannot be created here.", 405);
  let body: Record<string, unknown>; try { body = (await req.json()) as Record<string, unknown>; } catch { return fail("Bad request."); }
  if (r.table === "players") return createPlayer(g.sb, body); // creates the login and the profile together
  const c = coerce(r, body, true); if ("error" in c) return fail(c.error);
  const id = typeof body.id === "string" && /^[a-z0-9-]{3,60}$/.test(body.id) ? body.id : r.idFrom?.({ ...body, ...c.values });
  const extra = r.defaults?.() ?? {}, row = id ? { [r.pk]: id, ...c.values, ...extra } : { ...c.values, ...extra };
  const { data, error } = await g.sb.from(r.table).insert(row).select().single();
  if (error) return dbError(error);
  if (r.afterWrite === "teams") await syncManager(g.sb, data as { id: string; manager_player_id: string | null });
  if (r.afterWrite === "games") { const gm = data as { id: string; created_by: string }; await g.sb.from("game_players").upsert({ game_id: gm.id, player_id: gm.created_by }, { onConflict: "game_id,player_id", ignoreDuplicates: true }); }
  await logAdmin(g.sb, "create", r.table, String((data as Record<string, unknown>)[r.pk]));
  return NextResponse.json({ data }, { status: 201 });
}
