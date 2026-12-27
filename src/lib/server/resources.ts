import "server-only";

// What the admin panel may read and write. Anything not listed here cannot be touched through /api/admin.
type T = "text" | "int" | "num" | "bool" | "json" | "ts" | "date" | "uuid";
export interface Field { t: T; req?: boolean; max?: number; min?: number; oneOf?: string[]; arr?: boolean; nullable?: boolean }
export interface Resource {
  table: string; pk: string; select: string; search: string[]; order: string; asc?: boolean; filters: string[];
  fields: Record<string, Field>; create?: boolean; remove?: boolean; idFrom?: (b: Record<string, unknown>) => string; afterWrite?: "teams" | "games";
  defaults?: () => Record<string, unknown>; // server-made columns on create (for example a payment reference)
}
const txt = (max = 200, req = false): Field => ({ t: "text", max, req });
const int = (min = 0, max = 1_000_000_000): Field => ({ t: "int", min, max });
const slug = (s: unknown) => String(s ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "item";
const rnd = () => Math.random().toString(36).slice(2, 6);
const ref = (p: string) => `${p}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
const PAY = ["unpaid", "awaiting", "paid"], ST = ["pending", "confirmed", "cancelled"];

export const RESOURCES: Record<string, Resource> = {
  spots: {
    table: "spots", pk: "id", select: "*", search: ["name", "area"], order: "name", asc: true, filters: ["environment"], create: true, remove: true,
    idFrom: (b) => `${slug(b.name)}-${rnd()}`,
    fields: {
      name: txt(80, true), area: txt(80), description: txt(600), lat: { t: "num", req: true, min: -90, max: 90 }, lng: { t: "num", req: true, min: -180, max: 180 }, image_url: { t: "text", max: 500, nullable: true },
      courts: int(1, 50), country: txt(60), owner_id: { t: "text", max: 80, nullable: true }, images: { t: "json", arr: true }, surface: txt(60), hours: txt(80), price: txt(40), price_toman: int(0, 100_000_000), rating: { t: "num", min: 0, max: 5 }, features: { t: "json", arr: true }, environment: { t: "text", oneOf: ["indoor", "outdoor"] },
    },
  },
  events: {
    table: "events", pk: "id", select: "*", search: ["title", "venue", "organizer"], order: "starts_at", asc: false, filters: ["status", "format"], create: true, remove: true, idFrom: (b) => `${slug(b.title)}-${rnd()}`,
    fields: {
      title: txt(120, true), subtitle: txt(160), description: txt(2000), starts_at: { t: "ts", req: true }, ends_at: { t: "ts", nullable: true }, venue: txt(120, true), address: txt(200),
      lat: { t: "num", nullable: true, min: -90, max: 90 }, lng: { t: "num", nullable: true, min: -180, max: 180 }, format: txt(20), country: txt(60), courts: { t: "json", arr: true }, capacity: int(1, 10000), fee_toman: int(0, 1_000_000_000),
      status: { t: "text", oneOf: ["open", "closed", "done"] }, organizer: txt(80), rules: { t: "json", arr: true }, schedule: { t: "json", arr: true }, prizes: { t: "json", arr: true }, awards: { t: "json", arr: true }, sponsors: { t: "json", arr: true },
    },
  },
  teams: {
    table: "teams", pk: "id", select: "*", search: ["name", "tag", "city"], order: "name", asc: true, filters: [], create: true, remove: true, idFrom: (b) => `${slug(b.name)}-${rnd()}`, afterWrite: "teams",
    fields: {
      name: txt(60, true), tag: { t: "text", max: 3, req: true }, color: { t: "text", max: 7 }, city: txt(60), about: txt(300), founded: { t: "int", min: 1900, max: 2100, nullable: true },
      wins: int(), losses: int(), titles: int(), rating: int(0, 5000), sets_for: int(), sets_against: int(), manager_player_id: { t: "text", max: 80, nullable: true }, roster: { t: "json", arr: true },
    },
  },
  players: {
    table: "players", pk: "id", select: "*", search: ["name", "nick", "username", "full_name"], order: "name", asc: true, filters: ["role"], create: true, remove: true,
    fields: {
      name: txt(60, true), nick: txt(40), number: int(0, 99), role: { t: "text", oneOf: ["Setter", "Outside Hitter", "Opposite", "Middle Blocker", "Libero", "Flexible"] }, color: txt(7), games: int(), wins: int(), losses: int(), mvps: int(), streak: int(0, 1000),
      bio: txt(300), city: txt(60), country: txt(60), full_name: txt(80), avatar_url: { t: "text", max: 500, nullable: true },
    },
  },
  games: {
    table: "spot_games", pk: "id", select: "*, spot:spots(id,name), host:players!created_by(id,name), game_players(count)", search: ["title"], order: "starts_at", asc: false, filters: ["status", "format", "spot_id"], create: true, remove: true, afterWrite: "games",
    fields: {
      title: txt(60), notes: txt(300), starts_at: { t: "ts", req: true }, duration_min: int(30, 300), format: { t: "text", oneOf: ["2v2", "3v3", "4v4", "6v6"] }, max_players: int(6, 30),
      status: { t: "text", oneOf: ["open", "live", "finished", "cancelled"] }, spot_id: { t: "text", max: 80, req: true }, created_by: { t: "text", max: 80, req: true }, score: { t: "json" },
    },
  },
  registrations: {
    table: "event_registrations", pk: "id", select: "*, player:players(id,name,nick), event:events(id,title)", search: ["ref"], order: "created_at", asc: false, filters: ["event_id", "status", "payment_status"], create: true, remove: true, defaults: () => ({ ref: ref("EV") }),
    fields: { court: { t: "text", max: 40, nullable: true }, event_id: { t: "text", max: 80, req: true }, player_id: { t: "text", max: 80, req: true }, status: { t: "text", oneOf: ST }, payment_status: { t: "text", oneOf: PAY }, amount: int(0, 1_000_000_000), team_id: { t: "text", max: 80, nullable: true } },
  },
  bookings: {
    table: "spot_bookings", pk: "id", select: "*, player:players(id,name,nick), spot:spots(id,name)", search: ["ref"], order: "created_at", asc: false, filters: ["spot_id", "status", "payment_status"], create: true, remove: true, defaults: () => ({ ref: ref("BK") }),
    fields: { spot_id: { t: "text", max: 80, req: true }, player_id: { t: "text", max: 80, req: true }, status: { t: "text", oneOf: ST }, payment_status: { t: "text", oneOf: PAY }, amount: int(0, 1_000_000_000), day: { t: "date", req: true }, start_hour: int(6, 23), hours: int(1, 4) },
  },
  applications: {
    table: "manager_applications", pk: "id", select: "*, player:players(id,name,nick)", search: ["team_name", "manager_name", "phone", "ref"], order: "created_at", asc: false, filters: ["status", "payment_status"], remove: true,
    fields: { amount: int(0, 1_000_000_000), payment_status: { t: "text", oneOf: PAY }, about: txt(140) },
  },
  tournaments: {
    table: "tournaments", pk: "id", select: "*, event:events(id,title)", search: ["name"], order: "name", asc: true, filters: ["status", "event_id"], create: true, remove: true, idFrom: (b) => `${slug(b.name)}-${rnd()}`,
    fields: { name: txt(100, true), event_id: { t: "text", max: 80, nullable: true }, status: { t: "text", oneOf: ["upcoming", "live", "done"] } },
  },
  matches: {
    table: "tournament_matches", pk: "id", select: "*, ta:teams!team_a(id,name,tag), tb:teams!team_b(id,name,tag)", search: [], order: "round", asc: true, filters: ["tournament_id", "round"], create: true, remove: true,
    idFrom: (b) => `${slug(b.tournament_id)}-r${b.round}-s${b.slot}-${rnd()}`,
    fields: { tournament_id: { t: "text", req: true, max: 80 }, round: { t: "int", req: true, min: 1, max: 20 }, slot: { t: "int", req: true, min: 1, max: 64 }, team_a: { t: "text", max: 80, nullable: true }, team_b: { t: "text", max: 80, nullable: true }, score_a: { t: "int", min: 0, max: 99, nullable: true }, score_b: { t: "int", min: 0, max: 99, nullable: true } },
  },
  stories: { table: "stories", pk: "id", select: "*, player:players(name)", search: [], order: "created_at", asc: false, filters: [], fields: {}, remove: true },
  gallery: {
    table: "gallery_images", pk: "id", select: "*, player:players(id,name)", search: ["caption", "game"], order: "created_at", asc: false, filters: [], remove: true,
    fields: { caption: txt(80), game: txt(50) },
  },
};

export type Coerced = { values: Record<string, unknown> } | { error: string };
// Turns a request body into safe column values. Unknown keys are dropped. On create, required fields must be present.
export function coerce(r: Resource, body: Record<string, unknown>, creating: boolean): Coerced {
  const values: Record<string, unknown> = {};
  for (const [k, f] of Object.entries(r.fields)) {
    const has = Object.prototype.hasOwnProperty.call(body, k), raw = body[k];
    if (!has) { if (creating && f.req) return { error: `${k} is required.` }; continue; }
    if ((raw === null || raw === "") && f.nullable) { values[k] = null; continue; }
    if (raw === null || raw === undefined || (raw === "" && f.t !== "text")) { if (f.req) return { error: `${k} is required.` }; continue; }
    switch (f.t) {
      case "text": { const s = String(raw).trim(); if (f.req && !s) return { error: `${k} is required.` }; if (f.max && s.length > f.max) return { error: `${k} is too long (max ${f.max}).` }; if (f.oneOf && !f.oneOf.includes(s)) return { error: `${k} must be one of: ${f.oneOf.join(", ")}.` }; values[k] = s; break; }
      case "int": case "num": { const n = Number(raw); if (!Number.isFinite(n) || (f.t === "int" && !Number.isInteger(n))) return { error: `${k} must be a ${f.t === "int" ? "whole " : ""}number.` }; if (f.min !== undefined && n < f.min) return { error: `${k} must be at least ${f.min}.` }; if (f.max !== undefined && n > f.max) return { error: `${k} must be at most ${f.max}.` }; values[k] = n; break; }
      case "bool": values[k] = raw === true || raw === "true"; break;
      case "ts": { const d = new Date(String(raw)); if (Number.isNaN(d.getTime())) return { error: `${k} is not a valid date and time.` }; values[k] = d.toISOString(); break; }
      case "date": { const s = String(raw); if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return { error: `${k} must look like 2026-12-31.` }; values[k] = s; break; }
      case "json": { let v = raw; if (typeof v === "string") { try { v = JSON.parse(v); } catch { return { error: `${k} is not valid JSON.` }; } } if (f.arr && !Array.isArray(v)) return { error: `${k} must be a list.` }; if (JSON.stringify(v).length > 20000) return { error: `${k} is too large.` }; values[k] = v; break; }
      default: values[k] = String(raw);
    }
  }
  return { values };
}
export const cleanSearch = (q: string) => q.replace(/[,()*%\\:"']/g, " ").trim().slice(0, 60);
