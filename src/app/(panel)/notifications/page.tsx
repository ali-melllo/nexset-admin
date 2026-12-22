"use client";
import { useState } from "react";
import { Send } from "lucide-react";
import { toast } from "sonner";
import { errMsg, usePushInfoQuery, useSendPushMutation } from "@/lib/api";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/form";
import { RelationField } from "@/components/fields";
import { ErrorBox, PageTitle } from "@/components/ui/misc";
import Skeleton from "@/components/ui/skeleton";

export default function Notifications() {
  const info = usePushInfoQuery(), [send, { isLoading }] = useSendPushMutation();
  const [f, setF] = useState({ title: "", body: "", url: "/" }), [player, setPlayer] = useState<string | null>(null), [err, setErr] = useState<string | null>(null);
  const go = async () => {
    setErr(null);
    try { const r = await send({ ...f, player_id: player ?? undefined }).unwrap(); toast.success(`Sent to ${r.sent} device${r.sent === 1 ? "" : "s"}${r.failed ? ` (${r.failed} failed)` : ""}`); setF({ title: "", body: "", url: "/" }); } catch (e) { setErr(errMsg(e)); }
  };
  return (
    <div className="mx-auto max-w-xl pb-4">
      <PageTitle title="Push messages" sub="Send a push notification to the players' phones. (The bell in the header shows what happened in the app.)" />
      <Card className="mb-4 p-4 text-sm">{info.isLoading ? <Skeleton className="h-5 w-48" /> : info.error ? <ErrorBox message={errMsg(info.error)} retry={() => void info.refetch()} /> : <><b className="text-2xl tabular-nums">{info.data?.devices}</b> device{info.data?.devices === 1 ? "" : "s"} can receive notifications.{!info.data?.configured && <p className="mt-2 rounded-lg bg-gold/25 p-2 text-xs">Push is not configured in the player app (VAPID keys are missing).</p>}</>}</Card>
      <Card className="space-y-4 p-4">
        <Field label="Who gets it"><RelationField resource="players" labelKey="name" value={player} onChange={setPlayer} nullable placeholder="Everyone (tap to pick one player)" /></Field>
        <Field label="Title *"><Input value={f.title} maxLength={80} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="Game tonight 🏐" /></Field>
        <Field label="Message"><Textarea value={f.body} maxLength={200} onChange={(e) => setF({ ...f, body: e.target.value })} placeholder="20:30 at Azadi court. Bring water." /></Field>
        <Field label="Opens this page in the app" hint="Starts with /, for example /games or /events."><Input value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} /></Field>
        {err && <p role="alert" className="rounded-xl bg-danger/10 p-3 text-sm text-danger">{err}</p>}
        <Button className="w-full" loading={isLoading} disabled={!f.title.trim()} onClick={() => void go()}><Send size={16} />Send notification</Button>
      </Card>
    </div>
  );
}
