import { NextResponse } from "next/server";
import { adminGuard, dbError, fail, logAdmin } from "@/lib/server/guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// POST { approve: boolean }. Approving creates the team, its roster and the manager role (same as confirming the payment).
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = await adminGuard(req); if ("res" in g) return g.res;
  const { id } = await params;
  let b: { approve?: boolean }; try { b = await req.json(); } catch { return fail("Bad request."); }
  if (b.approve) {
    const { data, error } = await g.sb.rpc("approve_manager", { p_app: id });
    if (error) return dbError(error);
    await logAdmin(g.sb, "application.approve", "manager_applications", id, { team: data });
    return NextResponse.json({ ok: true, team_id: data });
  }
  const { data, error } = await g.sb.from("manager_applications").update({ status: "rejected" }).eq("id", id).eq("status", "pending").select("id");
  if (error) return dbError(error); if (!data?.length) return fail("No pending application with that id.", 404);
  await logAdmin(g.sb, "application.reject", "manager_applications", id);
  return NextResponse.json({ ok: true });
}
