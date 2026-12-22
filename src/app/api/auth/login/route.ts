import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { COOKIE, sessionReady, sessionSeconds, signSession } from "@/lib/session";
import { logAdmin } from "@/lib/server/guard";
import { admin } from "@/lib/server/supabase";

export const runtime = "nodejs";
const digest = (s: string) => createHash("sha256").update(s).digest();
const same = (a: string, b: string) => timingSafeEqual(digest(a), digest(b));

// Best-effort brute force brake: 5 wrong tries per IP, then 10 minutes locked (memory of one server instance).
const tries = new Map<string, { n: number; until: number }>();

export async function POST(req: Request) {
  const user = process.env.ADMIN_USERNAME ?? "", pass = process.env.ADMIN_PASSWORD ?? "";
  if (!user || pass.length < 8 || !sessionReady()) return NextResponse.json({ error: "The panel is not configured. Set ADMIN_USERNAME, ADMIN_PASSWORD (8+ characters) and SESSION_SECRET (32+ characters)." }, { status: 503 });
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local", rec = tries.get(ip) ?? { n: 0, until: 0 };
  if (rec.until > Date.now()) return NextResponse.json({ error: `Too many attempts. Try again in ${Math.ceil((rec.until - Date.now()) / 60000)} minutes.` }, { status: 429 });
  let b: { username?: string; password?: string }; try { b = await req.json(); } catch { return NextResponse.json({ error: "Bad request." }, { status: 400 }); }
  // both comparisons always run, so timing does not reveal which one was wrong
  const ok = [same(String(b.username ?? ""), user), same(String(b.password ?? ""), pass)].every(Boolean);
  if (!ok) {
    rec.n += 1; const locked = rec.n >= 5; if (locked) { rec.n = 0; rec.until = Date.now() + 10 * 60_000; } tries.set(ip, rec);
    const sb = admin(); if (sb) await logAdmin(sb, locked ? "login_locked" : "login_failed", "panel", ip); // shows up in the notifications
    await new Promise((r) => setTimeout(r, 400));
    return NextResponse.json({ error: "Wrong username or password." }, { status: 401 });
  }
  tries.delete(ip);
  const sb2 = admin(); if (sb2) await logAdmin(sb2, "login", "panel", ip);
  const res = NextResponse.json({ ok: true });
  res.cookies.set(COOKIE, await signSession(user), { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict", path: "/", maxAge: sessionSeconds() });
  return res;
}
