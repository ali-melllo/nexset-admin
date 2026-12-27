import "server-only";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { COOKIE, verifySession } from "@/lib/session";
import { admin } from "@/lib/server/supabase";

// Every /api/admin/* route calls this first. It needs the admin panel login cookie (set by /api/auth/login).
// Changes must also carry the x-requested-with header, which blocks cross-site form posts.
// Returns the service-role Supabase client, or a ready-made error response.
export async function adminGuard(req: Request): Promise<{ sb: SupabaseClient } | { res: NextResponse }> {
  const user = await verifySession((await cookies()).get(COOKIE)?.value);
  if (!user) return { res: NextResponse.json({ error: "Please sign in." }, { status: 401 }) };
  if (req.method !== "GET" && req.headers.get("x-requested-with") !== "Haikyuu-admin") return { res: NextResponse.json({ error: "Bad request." }, { status: 400 }) };
  const sb = admin();
  if (!sb) return { res: NextResponse.json({ error: "Server is missing SUPABASE_SERVICE_ROLE_KEY." }, { status: 503 }) };
  return { sb };
}

export const fail = (message: string, status = 400) => NextResponse.json({ error: message }, { status });
export const dbError = (e: { message: string; code?: string }) => {
  if (e.code === "23505") return fail("That value already exists.", 409);
  if (e.code === "23503") return fail("It is linked to other data (or points to something that does not exist).", 409);
  if (e.code === "23514" || e.code === "22P02" || e.code === "22007") return fail(`Invalid value: ${e.message}`, 400);
  return fail(e.message, 500);
};
export const logAdmin = (sb: SupabaseClient, action: string, entity: string, id: string, detail: Record<string, unknown> = {}) =>
  sb.from("audit_logs").insert({ action: `admin.${action}`, entity, entity_id: id, detail: { ...detail, by: "admin-panel" } }).then(() => undefined, () => undefined);

// Keeps the managers table in step with teams.manager_player_id.
export async function syncManager(sb: SupabaseClient, t: { id: string; manager_player_id: string | null }) {
  await sb.from("managers").delete().eq("team_id", t.id);
  if (t.manager_player_id) await sb.from("managers").upsert({ player_id: t.manager_player_id, team_id: t.id });
}
