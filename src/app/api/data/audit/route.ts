import { NextResponse } from "next/server";
import { adminGuard, dbError } from "@/lib/server/guard";
import { cleanSearch } from "@/lib/server/resources";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const g = await adminGuard(req); if ("res" in g) return g.res;
  const u = new URL(req.url), page = Math.max(1, Number(u.searchParams.get("page")) || 1), size = Math.min(100, Math.max(1, Number(u.searchParams.get("size")) || 30)), term = cleanSearch(u.searchParams.get("q") ?? "");
  let q = g.sb.from("audit_logs").select("id,at,action,entity,entity_id,detail", { count: "exact" }).order("at", { ascending: false }).range((page - 1) * size, page * size - 1);
  if (term) q = q.or(`action.ilike.%${term}%,entity.ilike.%${term}%,entity_id.ilike.%${term}%`);
  const { data, error, count } = await q; if (error) return dbError(error);
  return NextResponse.json({ data, count: count ?? 0, page, size });
}
