import { NextResponse } from "next/server";
import { adminGuard, dbError } from "@/lib/server/guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Read only on purpose: only the court owner confirms these payments, in the app.
export async function GET(req: Request) {
  const g = await adminGuard(req); if ("res" in g) return g.res;
  const pay = await g.sb.from("court_payments").select("*").order("updated_at", { ascending: false }).limit(100);
  if (pay.error) return dbError(pay.error);
  const rows = pay.data ?? [];
  const [players, games] = await Promise.all([
    g.sb.from("players").select("id,name").in("id", rows.map((r) => r.player_id)),
    g.sb.from("spot_games").select("id,starts_at,spot:spots(name)").in("id", rows.map((r) => r.game_id)),
  ]);
  if (players.error) return dbError(players.error);
  if (games.error) return dbError(games.error);
  return NextResponse.json(rows.map((r) => {
    const game = games.data.find((x) => x.id === r.game_id);
    return { key: `${r.game_id}:${r.player_id}`, player: players.data.find((p) => p.id === r.player_id)?.name ?? r.player_id, spot: (game?.spot as unknown as { name?: string } | null)?.name ?? "Court", starts: game?.starts_at, amount: r.amount, step: r.step };
  }));
}
