import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fail, dbError, logAdmin } from "@/lib/server/guard";
import { NextResponse } from "next/server";

const ROLES = ["Setter", "Outside Hitter", "Opposite", "Middle Blocker", "Libero", "Flexible"];
const COLORS = ["#1f5fd1", "#f5b800", "#16a34a", "#db2777", "#7c3aed", "#0891b2", "#ea580c", "#475569"];
// Players log in with a username. Supabase Auth needs an email, so the username becomes an address that never receives mail.
export const emailOf = (username: string) => `${username.trim().toLowerCase()}@${process.env.NEXT_PUBLIC_AUTH_EMAIL_DOMAIN ?? "players.Haikyuu.app"}`;
export const passwordProblem = (pw: string) => (pw.length < 8 || pw.length > 72 || !/[A-Za-z]/.test(pw) || !/[0-9]/.test(pw) ? "Password: at least 8 characters with a letter and a number." : null);

// Creates the login AND the player profile (same rules as the sign-up screen in the player app).
export async function createPlayer(sb: SupabaseClient, b: Record<string, unknown>) {
  const u = String(b.username ?? "").trim().toLowerCase(), pw = String(b.password ?? ""), full = String(b.full_name ?? "").trim(), country = String(b.country ?? "").trim(), city = String(b.city ?? "").trim();
  const name = String(b.name ?? "").trim() || u, role = String(b.role ?? "Flexible"), number = Math.round(Number(b.number ?? 1)), bio = String(b.bio ?? "").trim().slice(0, 140);
  if (!/^[a-z0-9_]{3,20}$/.test(u)) return fail("Username: 3 to 20 letters, numbers or underscores.");
  const pwBad = passwordProblem(pw); if (pwBad) return fail(pwBad);
  if (full.length < 2 || full.length > 60) return fail("Enter the full name (2 to 60 characters).");
  if (country.length < 2 || city.length < 2) return fail("Enter the country and city.");
  if (name.length > 60) return fail("Name is too long.");
  if (!ROLES.includes(role)) return fail("Choose a valid position.");
  if (!(number >= 1 && number <= 99)) return fail("Jersey number must be 1 to 99.");
  const { data: taken } = await sb.from("players").select("id").ilike("username", u).maybeSingle();
  if (taken) return fail("That username is already taken.", 409);
  const { data: created, error } = await sb.auth.admin.createUser({ email: emailOf(u), password: pw, email_confirm: true, user_metadata: { username: u } });
  if (error || !created.user) return fail(/already|registered/i.test(error?.message ?? "") ? "That username is already taken." : (error?.message ?? "Could not create the account."), 409);
  const id = created.user.id;
  const row = { id, user_id: id, username: u, name, nick: String(b.nick ?? "").trim().slice(0, 40), full_name: full, country, city, role, number, bio, color: COLORS[u.length % COLORS.length] };
  const { data, error: pe } = await sb.from("players").insert(row).select().single();
  if (pe) { await sb.auth.admin.deleteUser(id); return dbError(pe); }
  await logAdmin(sb, "create", "players", id, { username: u });
  return NextResponse.json({ data }, { status: 201 });
}
