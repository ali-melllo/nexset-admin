import { NextResponse } from "next/server";
import { adminGuard, dbError, fail, logAdmin } from "@/lib/server/guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const BLANK = { a: 0, b: 0, set: 1, sets: [], setsToWin: 2, winner: null };

// GET: the players of a game. POST { action: "cancel" | "reopen" | "reset_score" | "remove_player" | "add_player", player_id? }
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = await adminGuard(req); if ("res" in g) return g.res;
  const { id } = await params;
  const { data, error } = await g.sb.from("game_players").select("player_id,joined_at,player:players(id,name,nick)").eq("game_id", id).order("joined_at");
  if (error) return dbError(error);
  return NextResponse.json({ data });
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = await adminGuard(req); if ("res" in g) return g.res;
  const { id } = await params;
  let b: { action?: string; player_id?: string }; try { b = await req.json(); } catch { return fail("Bad request."); }
  const { sb } = g;
  const { data: game } = await sb.from("spot_games").select("id,status,max_players,created_by").eq("id", id).maybeSingle();
  const cur = game as { id: string; status: string; max_players: number; created_by: string } | null;
  if (!cur) return fail("Game not found.", 404);
  let error: { message: string } | null = null;
  switch (b.action) {
    case "cancel": await sb.from("game_slots").delete().eq("game_id", id); ({ error } = await sb.from("spot_games").update({ status: "cancelled" }).eq("id", id)); break;
    case "reopen": ({ error } = await sb.from("spot_games").update({ status: "open" }).eq("id", id)); break;
    case "reset_score": ({ error } = await sb.from("spot_games").update({ score: BLANK, status: cur.status === "finished" ? "live" : cur.status }).eq("id", id)); break;
    case "remove_player": {
      if (!b.player_id) return fail("player_id is required.");
      await sb.from("game_slots").delete().eq("game_id", id).eq("player_id", b.player_id);
      ({ error } = await sb.from("game_players").delete().eq("game_id", id).eq("player_id", b.player_id));
      if (!error && cur.created_by === b.player_id) { const { data: n } = await sb.from("game_players").select("player_id").eq("game_id", id).order("joined_at").limit(1); const nxt = (n as { player_id: string }[] | null)?.[0]?.player_id; if (nxt) await sb.from("spot_games").update({ created_by: nxt }).eq("id", id); else await sb.from("spot_games").update({ status: "cancelled" }).eq("id", id); }
      break;
    }
    case "add_player": {
      if (!b.player_id) return fail("player_id is required.");
      const { count } = await sb.from("game_players").select("player_id", { count: "exact", head: true }).eq("game_id", id);
      if ((count ?? 0) >= cur.max_players) return fail("This game is full.", 409);
      ({ error } = await sb.from("game_players").upsert({ game_id: id, player_id: b.player_id }, { onConflict: "game_id,player_id", ignoreDuplicates: true })); break;
    }
    default: return fail("Unknown action.");
  }
  if (error) return dbError(error);
  await logAdmin(sb, `game.${b.action}`, "spot_games", id, b.player_id ? { player: b.player_id } : {});
  return NextResponse.json({ ok: true });
}
