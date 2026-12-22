"use client";
import { useState } from "react";
import { ShieldCheck, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { errMsg, useSetRoleMutation, useStaffQuery } from "@/lib/api";
import { Badge, Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/form";
import { Confirm } from "@/components/ui/sheet";
import { RelationField } from "@/components/fields";
import { Empty, ErrorBox, PageTitle } from "@/components/ui/misc";
import { ListSkeleton } from "@/components/ui/skeletons";

export default function Admins() {
  const q = useStaffQuery(), [setRole, { isLoading }] = useSetRoleMutation();
  const [player, setPlayer] = useState<string | null>(null), [role, setR] = useState<"admin" | "organizer">("organizer"), [ask, setAsk] = useState<{ id: string; role: "admin" | "organizer"; name: string } | null>(null);
  const run = async (player_id: string, r: "admin" | "organizer", grant: boolean) => { try { await setRole({ player_id, role: r, grant }).unwrap(); toast.success(grant ? "Role granted" : "Role removed"); setPlayer(null); } catch (e) { toast.error(errMsg(e)); } setAsk(null); };
  return (
    <div className="mx-auto max-w-2xl pb-4">
      <PageTitle title="Admins" sub="Players with staff powers inside the player app. This panel itself has one fixed login (set in its environment variables)." />
      <Card className="mb-5 space-y-3 p-4"><div className="text-sm font-bold">Give a player a staff role</div>
        <RelationField resource="players" labelKey="name" value={player} onChange={setPlayer} placeholder="Choose a player…" />
        <Select aria-label="Role" value={role} onChange={(e) => setR(e.target.value as "admin" | "organizer")}><option value="organizer">Organizer: confirms event and booking payments</option><option value="admin">Admin: full access in the app</option></Select>
        <Button className="w-full" disabled={!player} loading={isLoading} onClick={() => player && void run(player, role, true)}><UserPlus size={16} />Grant role</Button></Card>
      {q.isLoading ? <ListSkeleton count={3} className="h-20" /> : q.error ? <ErrorBox message={errMsg(q.error)} retry={() => void q.refetch()} /> : (q.data?.data ?? []).length === 0 ? <Empty>No staff yet.</Empty> : (
        <ul className="space-y-2.5">{q.data?.data.map((s) => (
          <li key={s.user_id}><Card className="p-4"><div className="flex items-center gap-2"><ShieldCheck size={18} className="text-brand" /><b>{s.player?.name ?? "Unknown player"}</b></div>
            <div className="mt-3 flex flex-wrap gap-2">{s.roles.map((r) => <span key={r} className="flex items-center gap-1"><Badge tone={r === "admin" ? "brand" : "gold"}>{r}</Badge>{s.player && <button aria-label={`Remove ${r} from ${s.player.name}`} onClick={() => setAsk({ id: s.player!.id, role: r as "admin" | "organizer", name: s.player!.name })} className="rounded-full px-2 py-0.5 text-[11px] text-danger hover:bg-danger/10">remove</button>}</span>)}</div></Card></li>))}</ul>
      )}
      <Confirm open={Boolean(ask)} onClose={() => setAsk(null)} title="Remove this role?" text={`${ask?.name} will lose the ${ask?.role} role in the player app.`} action="Remove" loading={isLoading} onConfirm={() => ask && void run(ask.id, ask.role, false)} />
    </div>
  );
}
