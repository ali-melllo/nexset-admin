"use client";
import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Eye, EyeOff, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form";

function Form() {
  const router = useRouter(), next = useSearchParams().get("next");
  const [u, setU] = useState(""), [p, setP] = useState(""), [show, setShow] = useState(false), [busy, setBusy] = useState(false), [err, setErr] = useState<string | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setErr(null);
    try {
      const r = await fetch("/api/auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ username: u, password: p }) });
      if (!r.ok) { setErr(((await r.json().catch(() => ({}))) as { error?: string }).error ?? "Could not sign in."); setBusy(false); return; }
      router.replace(next && next.startsWith("/") && !next.startsWith("//") ? next : "/"); router.refresh();
    } catch { setErr("No connection. Check your internet."); setBusy(false); }
  };
  return (
    <form onSubmit={(e) => void submit(e)} className="w-full max-w-sm space-y-4 rounded-3xl border border-line bg-surface p-6 shadow-xl">
      <div className="flex flex-col items-center text-center"><span className="grid size-14 place-items-center rounded-2xl bg-brand text-3xl text-white">🏐</span><h1 className="mt-3 text-2xl font-bold">Haikyuu Admin</h1><p className="text-sm text-mute">Sign in to manage the app.</p></div>
      <Field label="Username"><Input value={u} onChange={(e) => setU(e.target.value)} autoComplete="username" autoCapitalize="none" autoCorrect="off" required autoFocus /></Field>
      <Field label="Password"><div className="relative"><Input type={show ? "text" : "password"} value={p} onChange={(e) => setP(e.target.value)} autoComplete="current-password" required className="pr-12" /><button type="button" onClick={() => setShow(!show)} aria-label={show ? "Hide password" : "Show password"} className="absolute right-2 top-1/2 grid size-9 -translate-y-1/2 place-items-center text-mute">{show ? <EyeOff size={18} /> : <Eye size={18} />}</button></div></Field>
      {err && <p role="alert" className="rounded-xl bg-danger/10 p-3 text-sm text-danger">{err}</p>}
      <Button type="submit" className="w-full" loading={busy}><Lock size={16} />Sign in</Button>
    </form>
  );
}
export default function Login() { return <div className="safe-top safe-bottom grid min-h-dvh place-items-center p-4"><Suspense><Form /></Suspense></div>; }
