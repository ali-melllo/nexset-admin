"use client";
import Link from "next/link";
import { useState } from "react";
import { Ban, Check, KeyRound, RotateCcw, ShieldCheck, UserPlus, X } from "lucide-react";
import { toast } from "sonner";
import { errMsg, useAccountActionMutation, useAccountInfoQuery, useDecideApplicationMutation, useGameActionMutation, useGamePlayersQuery, usePayActionMutation, useSetRoleMutation, useStaffQuery, type Row } from "@/lib/api";
import { Badge, toneOf } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Switch } from "@/components/ui/form";
import Skeleton from "@/components/ui/skeleton";
import { RelationField } from "@/components/fields";
import type { Cfg } from "@/lib/resources";
import { fmtDateTime } from "@/lib/utils";

const Box = ({ title, children }: { title: string; children: React.ReactNode }) => <section className="mb-5 rounded-2xl border border-line p-3.5"><h3 className="mb-2.5 text-sm font-bold">{title}</h3>{children}</section>;

function GameTools({ row, done }: { row: Row; done: () => void }) {
  const q = useGamePlayersQuery(row.id), [act, { isLoading }] = useGameActionMutation(); const [add, setAdd] = useState<string | null>(null);
  const run = async (a: Parameters<typeof act>[0]["action"], player_id?: string, msg = "Done") => { try { await act({ id: row.id, action: a, player_id }).unwrap(); toast.success(msg); done(); } catch (e) { toast.error(errMsg(e)); } };
  return (
    <>
      <Box title="Quick actions">
        <div className="flex flex-wrap gap-2">
          {row.status !== "cancelled" ? <Button size="sm" variant="danger-outline" loading={isLoading} onClick={() => void run("cancel", undefined, "Game cancelled")}><Ban size={14} />Cancel game</Button> : <Button size="sm" variant="outline" loading={isLoading} onClick={() => void run("reopen", undefined, "Game reopened")}><RotateCcw size={14} />Reopen</Button>}
          <Button size="sm" variant="outline" loading={isLoading} onClick={() => void run("reset_score", undefined, "Score reset")}><RotateCcw size={14} />Reset score</Button>
        </div>
        {row.score && <p className="mt-2 text-xs text-mute">Score now: A {row.score.a} – B {row.score.b} · set {row.score.set}{row.score.winner ? ` · winner Team ${row.score.winner}` : ""}</p>}
      </Box>
      <Box title={`Players (${q.data?.data.length ?? "…"})`}>
        {q.isLoading ? <Skeleton className="h-12 rounded-xl" /> : (q.data?.data ?? []).length === 0 ? <p className="text-sm text-mute">Nobody joined.</p> : (
          <ul className="space-y-1.5">{q.data?.data.map((p) => <li key={p.player_id} className="flex items-center justify-between rounded-xl bg-muted px-3 py-2 text-sm"><span>{p.player?.name ?? p.player_id}{p.player_id === row.created_by && <span className="ml-2 text-[10px] font-bold text-gold">HOST</span>}</span><button aria-label={`Remove ${p.player?.name}`} onClick={() => void run("remove_player", p.player_id, "Player removed")} className="grid size-8 place-items-center rounded-full text-mute"><X size={16} /></button></li>)}</ul>
        )}
        <div className="mt-3 flex gap-2"><div className="min-w-0 flex-1"><RelationField resource="players" labelKey="name" value={add} onChange={setAdd} placeholder="Add a player…" /></div><Button size="icon" aria-label="Add player" disabled={!add} loading={isLoading} onClick={() => { if (add) { void run("add_player", add, "Player added"); setAdd(null); } }}><UserPlus size={18} /></Button></div>
      </Box>
    </>
  );
}

function PlayerTools({ row }: { row: Row }) {
  const staff = useStaffQuery(), info = useAccountInfoQuery(row.id, { skip: !row.user_id });
  const [setRole, { isLoading }] = useSetRoleMutation(), [account, { isLoading: busy }] = useAccountActionMutation();
  const [pw, setPw] = useState("");
  if (!row.user_id) return <Box title="Login and staff access"><p className="text-sm text-mute">This player has no login account (an old profile), so passwords and roles are not available.</p></Box>;
  const roles = staff.data?.data.find((x) => x.user_id === row.user_id)?.roles ?? [];
  const toggle = async (role: "admin" | "organizer", grant: boolean) => { try { await setRole({ player_id: row.id, role, grant }).unwrap(); toast.success(grant ? `${role} role granted` : `${role} role removed`); } catch (e) { toast.error(errMsg(e)); } };
  const run = async (action: "password" | "disable" | "enable", msg: string) => { try { await account({ id: row.id, action, password: action === "password" ? pw : undefined }).unwrap(); toast.success(msg); setPw(""); } catch (e) { toast.error(errMsg(e)); } };
  const disabled = Boolean(info.data?.banned_until && new Date(info.data.banned_until) > new Date());
  return (
    <>
      <Box title="Login">
        {info.isLoading ? <Skeleton className="h-10 rounded-xl" /> : <p className="mb-3 text-xs text-mute">Last sign in: {info.data?.last_sign_in_at ? fmtDateTime(info.data.last_sign_in_at) : "never"}{disabled && <span className="ml-2 font-bold text-danger">LOGIN DISABLED</span>}</p>}
        <div className="flex gap-2"><Input type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="New password" aria-label="New password" className="h-11" /><Button size="sm" className="h-11" disabled={pw.length < 8} loading={busy} onClick={() => void run("password", "Password changed")}><KeyRound size={14} />Set</Button></div>
        <Button size="sm" variant={disabled ? "outline" : "danger-outline"} className="mt-3" loading={busy} onClick={() => void run(disabled ? "enable" : "disable", disabled ? "Login enabled" : "Login disabled")}><Ban size={14} />{disabled ? "Enable login" : "Disable login"}</Button>
      </Box>
      <Box title="Staff access">
        <p className="mb-3 text-xs text-mute">Organizers can confirm event and booking payments in the player app. Admins can do everything there.</p>
        {(["organizer", "admin"] as const).map((r) => <div key={r} className="flex items-center justify-between py-1.5"><span className="flex items-center gap-2 text-sm capitalize"><ShieldCheck size={16} className="text-mute" />{r}</span><Switch disabled={isLoading || staff.isLoading} checked={roles.includes(r)} onCheckedChange={(v) => void toggle(r, v)} aria-label={`${r} role`} /></div>)}
      </Box>
    </>
  );
}

function PayTools({ row, kind, done }: { row: Row; kind: "event" | "booking"; done: () => void }) {
  const [pay, { isLoading }] = usePayActionMutation();
  const run = async (action: "confirm" | "reject" | "mark_paid" | "mark_unpaid") => { try { await pay({ kind, id: row.id, action }).unwrap(); toast.success("Payment updated"); done(); } catch (e) { toast.error(errMsg(e)); } };
  return (
    <Box title="Payment">
      <div className="mb-3 flex items-center gap-2"><Badge tone={toneOf(row.payment_status)}>{row.payment_status}</Badge><span className="text-xs text-mute">Reference {row.ref}</span></div>
      <div className="flex flex-wrap gap-2">
        {row.payment_status === "awaiting" && <><Button size="sm" variant="ok" loading={isLoading} onClick={() => void run("confirm")}><Check size={14} />Confirm</Button><Button size="sm" variant="outline" loading={isLoading} onClick={() => void run("reject")}><X size={14} />Reject</Button></>}
        {row.payment_status === "unpaid" && <Button size="sm" variant="ok" loading={isLoading} onClick={() => void run("mark_paid")}><Check size={14} />Mark as paid (cash)</Button>}
        {row.payment_status === "paid" && <Button size="sm" variant="outline" loading={isLoading} onClick={() => void run("mark_unpaid")}><RotateCcw size={14} />Mark as unpaid</Button>}
      </div>
    </Box>
  );
}

function AppTools({ row, done }: { row: Row; done: () => void }) {
  const [decide, { isLoading }] = useDecideApplicationMutation(), [pay, { isLoading: p2 }] = usePayActionMutation();
  const members = (row.members ?? []) as { name: string; role: string; player_id?: string }[];
  const go = async (fn: () => Promise<unknown>, msg: string) => { try { await fn(); toast.success(msg); done(); } catch (e) { toast.error(errMsg(e)); } };
  return (
    <>
      <Box title="Decision">
        <div className="mb-3 flex flex-wrap items-center gap-2"><Badge tone={toneOf(row.status)}>{row.status}</Badge><Badge tone={toneOf(row.payment_status)}>payment {row.payment_status}</Badge></div>
        {row.status === "pending" ? (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="ok" loading={isLoading || p2} onClick={() => void go(() => decide({ id: row.id, approve: true }).unwrap(), "Approved. The team and manager were created.")}><Check size={14} />Approve and create team</Button>
            <Button size="sm" variant="danger-outline" loading={isLoading} onClick={() => void go(() => decide({ id: row.id, approve: false }).unwrap(), "Application rejected")}><X size={14} />Reject</Button>
            {row.payment_status === "awaiting" && <Button size="sm" variant="outline" loading={p2} onClick={() => void go(() => pay({ kind: "manager", id: row.id, action: "reject" }).unwrap(), "Payment rejected")}>Reject payment only</Button>}
          </div>
        ) : <p className="text-sm text-mute">{row.status === "approved" ? "Approved." : "Rejected."}</p>}
        <p className="mt-2 text-xs text-mute">Approving creates the team with this roster and makes the player its manager, and counts the payment as paid.</p>
      </Box>
      <Box title={`Roster (${members.length})`}><ul className="space-y-1 text-sm">{members.map((m, i) => <li key={i} className="flex justify-between rounded-lg bg-muted px-3 py-1.5"><span>{m.name}{m.player_id && <span className="ml-2 text-[10px] font-bold text-brand">PROFILE</span>}</span><span className="text-mute">{m.role}</span></li>)}</ul></Box>
    </>
  );
}

export default function RowTools({ cfg, row, done }: { cfg: Cfg; row: Row; done: () => void }) {
  switch (cfg.tools) {
    case "games": return <GameTools row={row} done={done} />;
    case "players": return <PlayerTools row={row} />;
    case "payment-event": return <PayTools row={row} kind="event" done={done} />;
    case "payment-booking": return <PayTools row={row} kind="booking" done={done} />;
    case "application": return <AppTools row={row} done={done} />;
    case "tournament": return <Box title="Bracket"><Button asChild size="sm" variant="outline"><Link href={`/r/matches?f_tournament_id=${encodeURIComponent(row.id)}`}>Open matches</Link></Button></Box>;
    default: return null;
  }
}
