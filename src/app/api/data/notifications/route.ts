import { NextResponse } from "next/server";
import { adminGuard } from "@/lib/server/guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET /api/data/notifications: the important things that happened in the last 7 days, cleaned up and grouped.
// Sources: payments (audit log), new registrations, bookings, team applications, teams, games, photos, sign-ups, sign-ins,
// staff role changes, deleted content and admin sign-in security events. Your own panel actions are left out.
type Sev = "action" | "info" | "warning";
type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
interface Notif { id: string; type: string; severity: Sev; title: string; subtitle: string; at: string; href: string; count?: number }
const toman = (n: number) => `${new Intl.NumberFormat("en-US").format(n || 0)} T`;
const names = (list: string[]) => (list.length <= 3 ? list.join(", ") : `${list.slice(0, 3).join(", ")} and ${list.length - 3} more`);

export async function GET(req: Request) {
  const g = await adminGuard(req); if ("res" in g) return g.res;
  const sb = g.sb, now = Date.now(), since = new Date(now - 7 * 864e5).toISOString(), warnings: string[] = [];
  // One failing source never breaks the whole feed.
  const q = async (name: string, p: PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<Row[]> => {
    try { const r = await p; if (r.error) { warnings.push(`${name}: ${r.error.message}`); return []; } return (r.data ?? []) as Row[]; } catch (e) { warnings.push(`${name}: ${(e as Error).message}`); return []; }
  };
  const count = async (p: PromiseLike<{ count: number | null; error: unknown }>) => { try { return (await p).count ?? 0; } catch { return 0; } };
  const head = { count: "exact" as const, head: true };

  const [audit, regs, books, apps, games, teams, photos, awReg, awBook, awApp] = await Promise.all([
    q("audit", sb.from("audit_logs").select("id,at,action,entity,entity_id,detail").gte("at", since).order("at", { ascending: false }).limit(400)),
    q("registrations", sb.from("event_registrations").select("id,created_at,status,amount,player:players(name),event:events(title)").gte("created_at", since).neq("status", "cancelled").order("created_at", { ascending: false }).limit(12)),
    q("bookings", sb.from("spot_bookings").select("id,created_at,day,start_hour,status,player:players(name),spot:spots(name)").gte("created_at", since).neq("status", "cancelled").order("created_at", { ascending: false }).limit(12)),
    q("applications", sb.from("manager_applications").select("id,created_at,team_name,manager_name,status").gte("created_at", since).order("created_at", { ascending: false }).limit(10)),
    q("games", sb.from("spot_games").select("id,created_at,format,spot:spots(name),host:players!created_by(name)").gte("created_at", since).order("created_at", { ascending: false }).limit(10)),
    q("teams", sb.from("teams").select("id,created_at,name,tag,city").gte("created_at", since).order("created_at", { ascending: false }).limit(10)),
    q("photos", sb.from("gallery_images").select("id,created_at").gte("created_at", since).order("created_at", { ascending: false }).limit(200)),
    count(sb.from("event_registrations").select("id", head).eq("payment_status", "awaiting").neq("status", "cancelled")),
    count(sb.from("spot_bookings").select("id", head).eq("payment_status", "awaiting").neq("status", "cancelled")),
    count(sb.from("manager_applications").select("id", head).eq("payment_status", "awaiting").eq("status", "pending")),
  ]);

  // Payment and content details for audit rows
  const idsOf = (pred: (a: Row) => boolean, kind?: string) => [...new Set(audit.filter((a) => pred(a) && a.entity_id && (!kind || a.entity === kind)).map((a) => String(a.entity_id)))];
  const isPay = (a: Row) => /^payment\./.test(a.action);
  const [pe, pb, pm, evs, sps] = await Promise.all([
    idsOf(isPay, "event").length ? q("pay-events", sb.from("event_registrations").select("id,amount,payment_status,player:players(name),event:events(title)").in("id", idsOf(isPay, "event"))) : [],
    idsOf(isPay, "booking").length ? q("pay-bookings", sb.from("spot_bookings").select("id,amount,payment_status,player:players(name),spot:spots(name)").in("id", idsOf(isPay, "booking"))) : [],
    idsOf(isPay, "manager").length ? q("pay-teams", sb.from("manager_applications").select("id,amount,payment_status,team_name,player:players(name)").in("id", idsOf(isPay, "manager"))) : [],
    idsOf((a) => a.action.startsWith("db."), "events").length ? q("event-names", sb.from("events").select("id,title").in("id", idsOf((a) => a.action.startsWith("db."), "events"))) : [],
    idsOf((a) => a.action.startsWith("db."), "spots").length ? q("spot-names", sb.from("spots").select("id,name").in("id", idsOf((a) => a.action.startsWith("db."), "spots"))) : [],
  ]);
  const pay = new Map<string, { who: string; what: string; amount: number; status: string }>();
  pe.forEach((r) => pay.set(`event:${r.id}`, { who: r.player?.name ?? "A player", what: r.event?.title ?? "an event", amount: r.amount, status: r.payment_status }));
  pb.forEach((r) => pay.set(`booking:${r.id}`, { who: r.player?.name ?? "A player", what: r.spot?.name ?? "a spot", amount: r.amount, status: r.payment_status }));
  pm.forEach((r) => pay.set(`manager:${r.id}`, { who: r.player?.name ?? "A player", what: `Team ${r.team_name}`, amount: r.amount, status: r.payment_status }));
  const nameOf = new Map<string, string>([...evs.map((e) => [`events:${e.id}`, e.title] as [string, string]), ...sps.map((s) => [`spots:${s.id}`, s.name] as [string, string])]);

  // Actions made from this panel are not news to you: hide database rows written within 8 seconds of one.
  const mine = audit.filter((a) => a.action.startsWith("admin.") && !a.action.startsWith("admin.login")).map((a) => Date.parse(a.at));
  const byPanel = (at: string) => mine.some((t) => Math.abs(t - Date.parse(at)) < 8000);

  const items: Notif[] = [];
  const add = (n: Notif) => items.push(n);

  // Needs you: payments waiting
  const pending = awReg + awBook + awApp;
  if (pending > 0) add({ id: "pending-payments", type: "payment", severity: "action", title: `${pending} payment${pending > 1 ? "s" : ""} waiting`, subtitle: "Confirm or reject them", at: new Date(now).toISOString(), href: "/payments", count: pending });

  for (const a of audit) {
    const label = a.entity === "event" ? "event" : a.entity === "booking" ? "booking" : "team";
    if (a.action === "payment.reported") { const p = pay.get(`${a.entity}:${a.entity_id}`); add({ id: `a${a.id}`, type: "payment", severity: p?.status === "awaiting" ? "action" : "info", title: "Payment reported", subtitle: p ? `${p.who} · ${p.what} · ${toman(p.amount)}` : `A ${label} payment`, at: a.at, href: "/payments" }); }
    else if (a.action === "payment.confirmed" || a.action === "payment.rejected") { const p = pay.get(`${a.entity}:${a.entity_id}`); add({ id: `a${a.id}`, type: "payment", severity: "info", title: a.action === "payment.confirmed" ? "Payment confirmed" : "Payment rejected", subtitle: p ? `${p.who} · ${p.what} · ${toman(p.amount)}` : `A ${label} payment`, at: a.at, href: "/payments" }); }
    else if (a.action === "admin.login") add({ id: `a${a.id}`, type: "security", severity: "info", title: "Admin signed in", subtitle: `From ${a.entity_id ?? "unknown address"}`, at: a.at, href: "/audit" });
    else if (a.action === "admin.login_failed") add({ id: `a${a.id}`, type: "security", severity: "warning", title: "Failed admin sign-in", subtitle: `From ${a.entity_id ?? "unknown address"}`, at: a.at, href: "/audit" });
    else if (a.action === "admin.login_locked") add({ id: `a${a.id}`, type: "security", severity: "warning", title: "Admin sign-in locked", subtitle: `Too many wrong passwords from ${a.entity_id ?? "an address"}`, at: a.at, href: "/audit" });
    else if (a.action.startsWith("db.") && !byPanel(a.at)) {
      const op = a.action.slice(3), nm = nameOf.get(`${a.entity}:${a.entity_id}`);
      if (a.entity === "user_roles" && (op === "insert" || op === "delete")) add({ id: `a${a.id}`, type: "staff", severity: "warning", title: op === "insert" ? "Staff role granted" : "Staff role removed", subtitle: "Someone's access in the player app changed", at: a.at, href: "/admins" });
      else if (["events", "spots", "tournaments"].includes(a.entity) && op === "insert") add({ id: `a${a.id}`, type: "content", severity: "info", title: `New ${a.entity.replace(/s$/, "")}`, subtitle: nm ?? "Added in the player app", at: a.at, href: `/r/${a.entity}` });
      else if (["events", "spots", "teams", "tournaments"].includes(a.entity) && op === "delete") add({ id: `a${a.id}`, type: "content", severity: "warning", title: `${a.entity.replace(/s$/, "")[0].toUpperCase()}${a.entity.replace(/s$/, "").slice(1)} deleted`, subtitle: nm ?? "Removed in the player app", at: a.at, href: "/audit" });
    }
  }
  regs.forEach((r) => add({ id: `reg-${r.id}`, type: "registration", severity: "info", title: "New registration", subtitle: `${r.player?.name ?? "A player"} joined ${r.event?.title ?? "an event"}`, at: r.created_at, href: "/r/registrations" }));
  books.forEach((b) => add({ id: `book-${b.id}`, type: "booking", severity: "info", title: "New booking", subtitle: `${b.player?.name ?? "A player"} · ${b.spot?.name ?? "a spot"} · ${b.day} ${String(b.start_hour).padStart(2, "0")}:00`, at: b.created_at, href: "/r/bookings" }));
  apps.forEach((a) => add({ id: `app-${a.id}`, type: "application", severity: a.status === "pending" ? "action" : "info", title: a.status === "pending" ? "Team application waiting" : "Team application", subtitle: `${a.team_name} · ${a.manager_name}`, at: a.created_at, href: "/r/applications" }));
  teams.forEach((t) => add({ id: `team-${t.id}`, type: "team", severity: "info", title: "New team", subtitle: `${t.name} [${t.tag}]${t.city ? ` · ${t.city}` : ""}`, at: t.created_at, href: "/r/teams" }));
  games.forEach((m) => add({ id: `game-${m.id}`, type: "game", severity: "info", title: "New game", subtitle: `${m.host?.name ?? "A player"} created a ${m.format} at ${m.spot?.name ?? "a spot"}`, at: m.created_at, href: "/r/games" }));
  if (photos.length) add({ id: "photos", type: "photo", severity: "info", title: photos.length > 1 ? "New photos" : "New photo", subtitle: `${photos.length} uploaded this week`, at: photos[0].created_at, href: "/r/gallery", count: photos.length > 1 ? photos.length : undefined });

  // Sign-ups and sign-ins from Supabase Auth (first 1000 accounts), grouped so they stay readable.
  try {
    const { data } = await sb.auth.admin.listUsers({ page: 1, perPage: 1000 });
    const users = (data?.users ?? []) as { id: string; created_at: string; last_sign_in_at?: string | null }[];
    const nameBy = new Map<string, string>();
    const wanted = users.filter((u) => u.created_at >= since || (u.last_sign_in_at ?? "") >= new Date(now - 864e5).toISOString());
    if (wanted.length) for (const p of await q("players", sb.from("players").select("id,name,user_id").in("user_id", wanted.map((u) => u.id).slice(0, 300)))) nameBy.set(p.user_id, p.name);
    const nm = (u: { id: string }) => nameBy.get(u.id) ?? "A player";
    const fresh = users.filter((u) => u.created_at >= since).sort((a, b) => b.created_at.localeCompare(a.created_at));
    if (fresh.length) add({ id: "signups", type: "signup", severity: "info", title: fresh.length > 1 ? "New players" : "New player", subtitle: fresh.length > 1 ? `${names(fresh.map(nm))} signed up` : `${nm(fresh[0])} signed up`, at: fresh[0].created_at, href: "/r/players", count: fresh.length > 1 ? fresh.length : undefined });
    const dayAgo = new Date(now - 864e5).toISOString();
    const freshIds = new Set(fresh.filter((u) => u.created_at >= dayAgo).map((u) => u.id));
    const ins = users.filter((u) => (u.last_sign_in_at ?? "") >= dayAgo && !freshIds.has(u.id)).sort((a, b) => (b.last_sign_in_at ?? "").localeCompare(a.last_sign_in_at ?? ""));
    if (ins.length) add({ id: "signins", type: "login", severity: "info", title: ins.length > 1 ? "Players signed in" : "Player signed in", subtitle: names(ins.map(nm)), at: ins[0].last_sign_in_at as string, href: "/r/players", count: ins.length > 1 ? ins.length : undefined });
  } catch (e) { warnings.push(`auth: ${(e as Error).message}`); }

  items.sort((a, b) => (a.id === "pending-payments" ? -1 : b.id === "pending-payments" ? 1 : b.at.localeCompare(a.at)));
  if (items.length === 0 && warnings.length >= 5) return NextResponse.json({ error: `Could not read the activity feed (${warnings[0]})` }, { status: 500 });
  return NextResponse.json({ items: items.slice(0, 40), pending, generatedAt: new Date(now).toISOString(), warnings });
}
