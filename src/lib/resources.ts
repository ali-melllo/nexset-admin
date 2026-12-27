import { fmtDateTime, fmtToman } from "@/lib/utils";
import type { Row } from "@/lib/api";

export type Sub = { k: string; label: string; t: "text" | "number" };
export type FieldDef = { k: string; label: string; hint?: string; req?: boolean; placeholder?: string; createOnly?: boolean } & (
  | { t: "text" | "textarea" | "color" | "date" | "datetime" | "lines" | "password" }
  | { t: "number"; step?: string; nullable?: boolean }
  | { t: "select"; options: [string, string][] }
  | { t: "relation"; resource: string; labelKey: string; nullable?: boolean }
  | { t: "image" }
  | { t: "objlist"; sub: Sub[]; addLabel: string }
);
export type FilterDef = { k: string; label: string } & ({ options: [string, string][] } | { resource: string; labelKey: string });
export interface Tone { t: string; tone?: "line" | "brand" | "gold" | "ok" | "danger" }
export interface Cfg {
  key: string; label: string; singular: string; sub: string; canCreate?: boolean; canDelete?: boolean; fields: FieldDef[]; defaults?: Row; filters?: FilterDef[];
  card: (r: Row) => { title: string; sub?: string; image?: string | null; dot?: string; badges?: Tone[]; meta?: string[] };
  tools?: "games" | "players" | "payment-event" | "payment-booking" | "application" | "tournament"; sortOptions?: [string, string][];
}
const st = (v: string): Tone => ({ t: v, tone: (["paid", "confirmed", "open", "approved", "live"].includes(v) ? "ok" : ["awaiting", "pending", "closed"].includes(v) ? "gold" : ["cancelled", "rejected", "unpaid"].includes(v) ? "danger" : "line") as Tone["tone"] });
const opts = (...v: string[]): [string, string][] => v.map((x) => [x, x[0].toUpperCase() + x.slice(1)]);
const ROLES = ["Setter", "Outside Hitter", "Opposite", "Middle Blocker", "Libero", "Flexible"];
const PAY = opts("unpaid", "awaiting", "paid"), STATUS = opts("pending", "confirmed", "cancelled");
const count = (r: Row) => (r.game_players?.[0]?.count as number | undefined) ?? 0;

export const RESOURCES: Record<string, Cfg> = {
  stories: { key: "stories", label: "Stories", singular: "story", sub: "Gallery stories. The app hides them after 24 hours.", canDelete: true, fields: [], card: (r) => ({ title: r.player?.name ?? "Player", image: r.url, meta: [fmtDateTime(r.created_at)] }) },
  spots: {
    key: "spots", label: "Spots", singular: "spot", sub: "Courts shown on the map. Games are created at spots.", canCreate: true, canDelete: true,
    defaults: { environment: "outdoor", courts: 1, country: "Iran", images: [], rating: 4.5, surface: "Hard court", price: "Free", price_toman: 0, features: [] },
    filters: [{ k: "environment", label: "Place", options: opts("indoor", "outdoor") }],
    fields: [
      { k: "name", label: "Name", t: "text", req: true }, { k: "area", label: "Area / neighbourhood", t: "text" }, { k: "description", label: "Description", t: "textarea" },
      { k: "image_url", label: "Photo", t: "image" }, { k: "environment", label: "Indoor or outdoor", t: "select", options: opts("indoor", "outdoor") },
      { k: "lat", label: "Latitude", t: "number", step: "any", req: true, hint: "Example: 35.7219. Right-click the spot in Google Maps to copy it." }, { k: "lng", label: "Longitude", t: "number", step: "any", req: true },
      { k: "courts", label: "Number of courts", t: "number", hint: "Games and bookings at the same time are limited to this." }, { k: "country", label: "Country", t: "text", req: true }, { k: "owner_id", label: "Court owner (paid courts)", t: "relation", resource: "players", labelKey: "name", nullable: true }, { k: "images", label: "More photo URLs (one per line)", t: "lines" }, { k: "surface", label: "Surface", t: "text", placeholder: "Sand, Hard court, Indoor wood…" }, { k: "hours", label: "Opening hours", t: "text", placeholder: "08:00 – 23:00" },
      { k: "price_toman", label: "Entry / booking price per hour (Toman)", t: "number", hint: "0 means free entry." }, { k: "price", label: "Price text shown to players", t: "text", placeholder: "Free" },
      { k: "rating", label: "Rating (0 to 5)", t: "number", step: "0.1" }, { k: "features", label: "Features (one per line)", t: "lines", placeholder: "Showers\nParking" },
    ],
    card: (r) => ({ title: r.name, sub: r.area, image: r.image_url, badges: [{ t: r.environment, tone: "brand" }, r.price_toman > 0 ? { t: fmtToman(r.price_toman), tone: "gold" } : { t: "Free entry", tone: "ok" }], meta: [`${r.courts} court${r.courts > 1 ? "s" : ""}`, r.surface, r.hours].filter(Boolean) }),
  },
  games: {
    key: "games", label: "Games", singular: "game", sub: "Games at spots. Create one, or manage players, status and score.", tools: "games", canCreate: true, canDelete: true,
    defaults: { format: "6v6", max_players: 12, duration_min: 90, status: "open" },
    filters: [{ k: "status", label: "Status", options: opts("open", "live", "finished", "cancelled") }, { k: "format", label: "Type", options: opts("2v2", "3v3", "4v4", "6v6") }, { k: "spot_id", label: "Spot", resource: "spots", labelKey: "name" }],
    fields: [
      { k: "title", label: "Title", t: "text" }, { k: "spot_id", label: "Spot", t: "relation", resource: "spots", labelKey: "name", req: true }, { k: "starts_at", label: "Starts at", t: "datetime", req: true }, { k: "duration_min", label: "Length (minutes)", t: "number" },
      { k: "format", label: "Game type", t: "select", options: opts("3v3", "4v4", "6v6") }, { k: "max_players", label: "Max players", t: "number" }, { k: "status", label: "Status", t: "select", options: opts("open", "live", "finished", "cancelled") },
      { k: "created_by", label: "Host", t: "relation", resource: "players", labelKey: "name", req: true }, { k: "notes", label: "Notes", t: "textarea" },
    ],
    card: (r) => ({ title: r.title || `${r.format} at ${r.spot?.name ?? "spot"}`, sub: `${fmtDateTime(r.starts_at)} · host ${r.host?.name ?? "—"}`, badges: [st(r.status), { t: r.format, tone: "brand" }, { t: `${count(r)}/${r.max_players} players` }], meta: [r.spot?.name].filter(Boolean) }),
  },
  events: {
    key: "events", label: "Events", singular: "event", sub: "Tournaments and meetups players can register for.", canCreate: true, canDelete: true,
    defaults: { status: "open", format: "6v6", capacity: 16, fee_toman: 0, rules: [], schedule: [], prizes: [], awards: [], sponsors: [] },
    filters: [{ k: "status", label: "Status", options: opts("open", "closed", "done") }],
    fields: [
      { k: "title", label: "Title", t: "text", req: true }, { k: "subtitle", label: "Subtitle", t: "text" }, { k: "description", label: "Description", t: "textarea" },
      { k: "starts_at", label: "Starts at", t: "datetime", req: true }, { k: "ends_at", label: "Ends at", t: "datetime" }, { k: "status", label: "Status", t: "select", options: opts("open", "closed", "done") },
      { k: "venue", label: "Venue", t: "text", req: true }, { k: "address", label: "Address", t: "text" }, { k: "lat", label: "Latitude", t: "number", step: "any", nullable: true }, { k: "lng", label: "Longitude", t: "number", step: "any", nullable: true },
      { k: "format", label: "Game type", t: "text", placeholder: "6v6" }, { k: "capacity", label: "Capacity (players)", t: "number" }, { k: "fee_toman", label: "Entry fee (Toman)", t: "number", hint: "0 means free." }, { k: "organizer", label: "Organizer", t: "text" },
      { k: "country", label: "Country", t: "text" },
      { k: "courts", label: "Courts", t: "objlist", addLabel: "Add court", sub: [{ k: "name", label: "Name (Court 1)", t: "text" }, { k: "format", label: "2v2, 4v4 or 6v6", t: "text" }] },
      { k: "rules", label: "Rules (one per line)", t: "lines" },
      { k: "schedule", label: "Schedule", t: "objlist", addLabel: "Add time slot", sub: [{ k: "time", label: "Time", t: "text" }, { k: "label", label: "What happens", t: "text" }] },
      { k: "prizes", label: "Prizes", t: "objlist", addLabel: "Add prize", sub: [{ k: "place", label: "Place", t: "text" }, { k: "prize", label: "Prize", t: "text" }] },
      { k: "awards", label: "Awards", t: "objlist", addLabel: "Add award", sub: [{ k: "title", label: "Title", t: "text" }, { k: "desc", label: "Description", t: "text" }] },
      { k: "sponsors", label: "Sponsors", t: "objlist", addLabel: "Add sponsor", sub: [{ k: "name", label: "Name", t: "text" }, { k: "tier", label: "Tier", t: "text" }] },
    ],
    card: (r) => ({ title: r.title, sub: `${fmtDateTime(r.starts_at)} · ${r.venue}`, badges: [st(r.status), { t: r.format, tone: "brand" }, r.fee_toman > 0 ? { t: fmtToman(r.fee_toman), tone: "gold" } : { t: "Free", tone: "ok" }], meta: [`${r.capacity} players`, r.organizer].filter(Boolean) }),
  },
  registrations: {
    key: "registrations", label: "Registrations", singular: "registration", sub: "Players registered for events, with payment status. Add a player yourself (for example a cash payment).", canCreate: true, canDelete: true,
    defaults: { status: "confirmed", payment_status: "unpaid", amount: 0 }, tools: "payment-event",
    filters: [{ k: "status", label: "Status", options: STATUS }, { k: "payment_status", label: "Payment", options: PAY }, { k: "event_id", label: "Event", resource: "events", labelKey: "title" }],
    fields: [{ k: "court", label: "Assigned court (e.g. Court 1)", t: "text" }, { k: "event_id", label: "Event", t: "relation", resource: "events", labelKey: "title", req: true, createOnly: true }, { k: "player_id", label: "Player", t: "relation", resource: "players", labelKey: "name", req: true, createOnly: true }, { k: "status", label: "Status", t: "select", options: STATUS }, { k: "payment_status", label: "Payment", t: "select", options: PAY }, { k: "amount", label: "Amount (Toman)", t: "number" }, { k: "team_id", label: "Team", t: "relation", resource: "teams", labelKey: "name", nullable: true }],
    card: (r) => ({ title: r.player?.name ?? "Deleted player", sub: r.event?.title, badges: [st(r.status), st(r.payment_status), { t: fmtToman(r.amount) }], meta: [`Ref ${r.ref}`] }),
  },
  bookings: {
    key: "bookings", label: "Bookings", singular: "booking", sub: "Court time booked at spots. Add a booking yourself for walk-ins.", canCreate: true, canDelete: true,
    defaults: { status: "confirmed", payment_status: "unpaid", amount: 0, start_hour: 18, hours: 1 }, tools: "payment-booking",
    filters: [{ k: "status", label: "Status", options: STATUS }, { k: "payment_status", label: "Payment", options: PAY }, { k: "spot_id", label: "Spot", resource: "spots", labelKey: "name" }],
    fields: [{ k: "spot_id", label: "Spot", t: "relation", resource: "spots", labelKey: "name", req: true, createOnly: true }, { k: "player_id", label: "Player", t: "relation", resource: "players", labelKey: "name", req: true, createOnly: true }, { k: "day", label: "Day", t: "date", req: true }, { k: "start_hour", label: "Start hour (6 to 23)", t: "number" }, { k: "hours", label: "Hours (1 to 4)", t: "number" }, { k: "status", label: "Status", t: "select", options: STATUS }, { k: "payment_status", label: "Payment", t: "select", options: PAY }, { k: "amount", label: "Amount (Toman)", t: "number" }],
    card: (r) => ({ title: `${r.player?.name ?? "Deleted player"} · ${r.spot?.name ?? "spot"}`, sub: `${r.day} · ${String(r.start_hour).padStart(2, "0")}:00 for ${r.hours}h`, badges: [st(r.status), st(r.payment_status), { t: fmtToman(r.amount) }], meta: [`Ref ${r.ref}`] }),
  },
  teams: {
    key: "teams", label: "Teams", singular: "team", sub: "Teams, rosters and standings.", canCreate: true, canDelete: true,
    defaults: { color: "#1f5fd1", city: "Tehran", rating: 1000, wins: 0, losses: 0, titles: 0, sets_for: 0, sets_against: 0, roster: [] },
    fields: [
      { k: "name", label: "Name", t: "text", req: true }, { k: "tag", label: "Tag (2 to 3 letters)", t: "text", req: true }, { k: "color", label: "Color", t: "color" }, { k: "city", label: "City", t: "text" }, { k: "about", label: "About", t: "textarea" },
      { k: "founded", label: "Founded (year)", t: "number", nullable: true }, { k: "manager_player_id", label: "Manager", t: "relation", resource: "players", labelKey: "name", nullable: true },
      { k: "wins", label: "Wins", t: "number" }, { k: "losses", label: "Losses", t: "number" }, { k: "titles", label: "Titles", t: "number" }, { k: "rating", label: "Rating", t: "number" }, { k: "sets_for", label: "Sets won", t: "number" }, { k: "sets_against", label: "Sets lost", t: "number" },
      { k: "roster", label: "Roster", t: "objlist", addLabel: "Add player", sub: [{ k: "name", label: "Name", t: "text" }, { k: "role", label: "Role", t: "text" }, { k: "number", label: "Number", t: "number" }] },
    ],
    card: (r) => ({ title: `${r.name} [${r.tag}]`, sub: r.city, dot: r.color, badges: [{ t: `${r.wins}W – ${r.losses}L`, tone: "brand" }, { t: `Rating ${r.rating}` }], meta: [`${(r.roster ?? []).length} players`] }),
  },
  applications: {
    key: "applications", label: "Team applications", singular: "application", sub: "Players who asked to become team managers.", canDelete: true, tools: "application",
    filters: [{ k: "status", label: "Status", options: opts("pending", "approved", "rejected") }, { k: "payment_status", label: "Payment", options: PAY }],
    fields: [{ k: "amount", label: "Fee (Toman)", t: "number" }, { k: "payment_status", label: "Payment", t: "select", options: PAY }, { k: "about", label: "About the team", t: "textarea" }],
    card: (r) => ({ title: `${r.team_name} [${r.tag}]`, sub: `${r.manager_name} · ${r.phone}`, dot: r.color, badges: [st(r.status), st(r.payment_status), { t: fmtToman(r.amount) }], meta: [`${(r.members ?? []).length} players`, `Ref ${r.ref}`] }),
  },
  players: {
    key: "players", label: "Players", singular: "player", sub: "Create players, edit stats, reset passwords, give staff roles, or remove a player with their login.", canCreate: true, canDelete: true, tools: "players",
    defaults: { role: "Flexible", number: 1, country: "Iran", city: "Tehran" },
    filters: [{ k: "role", label: "Position", options: ROLES.map((x) => [x, x] as [string, string]) }],
    fields: [
      { k: "username", label: "Username (used to sign in)", t: "text", req: true, createOnly: true, hint: "3 to 20 letters, numbers or underscores. Cannot be changed later." }, { k: "password", label: "Password", t: "password", req: true, createOnly: true, hint: "At least 8 characters with a letter and a number." },
      { k: "name", label: "Display name", t: "text", req: true }, { k: "full_name", label: "Full name", t: "text", req: true }, { k: "nick", label: "Nickname", t: "text" }, { k: "number", label: "Jersey number", t: "number" },
      { k: "role", label: "Position", t: "select", options: ROLES.map((x) => [x, x] as [string, string]) }, { k: "color", label: "Color", t: "color" }, { k: "avatar_url", label: "Photo", t: "image" },
      { k: "city", label: "City", t: "text", req: true }, { k: "country", label: "Country", t: "text", req: true }, { k: "bio", label: "Bio", t: "textarea" },
      { k: "games", label: "Games", t: "number" }, { k: "wins", label: "Wins", t: "number" }, { k: "losses", label: "Losses", t: "number" }, { k: "mvps", label: "MVPs", t: "number" }, { k: "streak", label: "Streak", t: "number" },
    ],
    card: (r) => ({ title: r.name, sub: `${r.username ? `@${r.username} · ` : ""}${r.city}`, image: r.avatar_url, dot: r.color, badges: [{ t: r.role, tone: "brand" }, { t: `${r.games} games` }], meta: [`${r.wins}W ${r.losses}L`, `${r.mvps} MVP`] }),
  },
  tournaments: {
    key: "tournaments", label: "Tournaments", singular: "tournament", sub: "Brackets. Open a tournament to edit its matches.", canCreate: true, canDelete: true, tools: "tournament",
    defaults: { status: "upcoming" },
    filters: [{ k: "status", label: "Status", options: opts("upcoming", "live", "done") }],
    fields: [{ k: "name", label: "Name", t: "text", req: true }, { k: "event_id", label: "Linked event", t: "relation", resource: "events", labelKey: "title", nullable: true }, { k: "status", label: "Status", t: "select", options: opts("upcoming", "live", "done") }],
    card: (r) => ({ title: r.name, sub: r.event?.title, badges: [st(r.status)] }),
  },
  matches: {
    key: "matches", label: "Matches", singular: "match", sub: "Bracket matches and scores.", canCreate: true, canDelete: true,
    defaults: { round: 1, slot: 1 },
    filters: [{ k: "tournament_id", label: "Tournament", resource: "tournaments", labelKey: "name" }],
    fields: [
      { k: "tournament_id", label: "Tournament", t: "relation", resource: "tournaments", labelKey: "name" }, { k: "round", label: "Round", t: "number", req: true }, { k: "slot", label: "Position in round", t: "number", req: true },
      { k: "team_a", label: "Team A", t: "relation", resource: "teams", labelKey: "name", nullable: true }, { k: "team_b", label: "Team B", t: "relation", resource: "teams", labelKey: "name", nullable: true },
      { k: "score_a", label: "Score A", t: "number", nullable: true }, { k: "score_b", label: "Score B", t: "number", nullable: true },
    ],
    card: (r) => ({ title: `${r.ta?.name ?? "TBD"} vs ${r.tb?.name ?? "TBD"}`, sub: `Round ${r.round} · match ${r.slot}`, badges: [{ t: r.score_a == null ? "Not played" : `${r.score_a} – ${r.score_b}`, tone: r.score_a == null ? "line" : "ok" }] }),
  },
  gallery: {
    key: "gallery", label: "Gallery", singular: "photo", sub: "Photos players uploaded. Remove anything that should not be there.", canDelete: true,
    fields: [{ k: "caption", label: "Caption", t: "text" }, { k: "game", label: "Game / tag", t: "text" }],
    card: (r) => ({ title: r.caption || "No caption", sub: `by ${r.player?.name ?? "deleted player"} · ${fmtDateTime(r.created_at)}`, image: r.url, badges: r.game ? [{ t: r.game }] : [] }),
  },
};
