import { NextResponse } from "next/server";
import { passwordProblem } from "@/lib/server/accounts";
import { adminGuard, dbError, fail, logAdmin } from "@/lib/server/guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

async function loginOf(sb: import("@supabase/supabase-js").SupabaseClient, playerId: string) {
  const { data } = await sb.from("players").select("user_id").eq("id", playerId).maybeSingle();
  return (data as { user_id: string | null } | null)?.user_id ?? null;
}

// GET: login details of a player (email, last sign in, disabled until).
export async function GET(req: Request, { params }: Ctx) {
  const g = await adminGuard(req); if ("res" in g) return g.res;
  const uid = await loginOf(g.sb, (await params).id); if (!uid) return fail("This player has no login account.", 404);
  const { data, error } = await g.sb.auth.admin.getUserById(uid); if (error || !data.user) return fail(error?.message ?? "Login not found.", 404);
  const u = data.user as { email?: string; last_sign_in_at?: string; banned_until?: string | null };
  return NextResponse.json({ email: u.email ?? "", last_sign_in_at: u.last_sign_in_at ?? null, banned_until: u.banned_until ?? null });
}

// POST { action: "password" | "disable" | "enable", password? }
export async function POST(req: Request, { params }: Ctx) {
  const g = await adminGuard(req); if ("res" in g) return g.res;
  const id = (await params).id, uid = await loginOf(g.sb, id); if (!uid) return fail("This player has no login account.", 404);
  let b: { action?: string; password?: string }; try { b = await req.json(); } catch { return fail("Bad request."); }
  if (b.action === "password") {
    const bad = passwordProblem(b.password ?? ""); if (bad) return fail(bad);
    const { error } = await g.sb.auth.admin.updateUserById(uid, { password: b.password }); if (error) return dbError(error);
  } else if (b.action === "disable" || b.action === "enable") {
    const { error } = await g.sb.auth.admin.updateUserById(uid, { ban_duration: b.action === "disable" ? "876000h" : "none" }); if (error) return dbError(error);
  } else return fail("Unknown action.");
  await logAdmin(g.sb, `account.${b.action}`, "players", id);
  return NextResponse.json({ ok: true });
}
