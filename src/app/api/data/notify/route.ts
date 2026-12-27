import { NextResponse } from "next/server";
import webpush from "web-push";
import { adminGuard, dbError, fail, logAdmin } from "@/lib/server/guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
interface Sub { endpoint: string; player_id: string | null; p256dh: string; auth: string }

// GET: how many devices can receive notifications. POST { title, body, url?, player_id? }: send to everyone (or one player).
export async function GET(req: Request) {
  const g = await adminGuard(req); if ("res" in g) return g.res;
  const { count, error } = await g.sb.from("push_subscriptions").select("endpoint", { count: "exact", head: true });
  if (error) return dbError(error);
  return NextResponse.json({ devices: count ?? 0, configured: Boolean(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) });
}
export async function POST(req: Request) {
  const g = await adminGuard(req); if ("res" in g) return g.res;
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY, priv = process.env.VAPID_PRIVATE_KEY;
  if (!pub || !priv) return fail("Push is not configured on the app (VAPID keys missing).", 503);
  let b: { title?: string; body?: string; url?: string; player_id?: string }; try { b = await req.json(); } catch { return fail("Bad request."); }
  const title = (b.title ?? "").trim().slice(0, 80); if (!title) return fail("A title is required.");
  const payload = JSON.stringify({ title, body: (b.body ?? "").trim().slice(0, 200), url: b.url?.startsWith("/") ? b.url : "/" });
  // web-push throws unless the subject is a mailto: or https: URL, which used to surface as a 500.
  const raw = (process.env.VAPID_SUBJECT ?? "admin@example.com").trim().replace(/^["']|["']$/g, "");
  const subject = /^(mailto:|https:)/.test(raw) ? raw : `mailto:${raw}`;
  try { webpush.setVapidDetails(subject, pub.trim(), priv.trim()); } catch (e) { return fail(`Push keys are invalid: ${(e as Error).message}`, 503); }
  let q = g.sb.from("push_subscriptions").select("*"); if (b.player_id) q = q.eq("player_id", b.player_id);
  const { data, error } = await q; if (error) return dbError(error);
  let sent = 0, failed = 0;
  await Promise.all(((data ?? []) as Sub[]).map(async (s) => {
    try { await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload); sent++; }
    catch (e) { failed++; const code = (e as { statusCode?: number }).statusCode; if (code === 404 || code === 410) await g.sb.from("push_subscriptions").delete().eq("endpoint", s.endpoint); }
  }));
  await logAdmin(g.sb, "notify", "push", "all", { title, sent, failed, player: b.player_id ?? null });
  return NextResponse.json({ sent, failed });
}
