"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { useTheme } from "next-themes";
import { Bell, CalendarDays, CalendarCheck, CreditCard, Download, ImageIcon, LayoutDashboard, LogOut, MapPin, Menu, Moon, Network, ScrollText, Share, Shield, Sun, Swords, Trophy, UserCog, Users, UsersRound, FileCheck2, ClipboardList, type LucideIcon } from "lucide-react";
import { useDashboardQuery } from "@/lib/api";
import { usePwaInstall } from "@/components/pwa";
import { NotificationList } from "@/components/notification-list";
import { Sheet } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface Item { href: string; label: string; Icon: LucideIcon; group: string }
export const NAV: Item[] = [
  { href: "/", label: "Dashboard", Icon: LayoutDashboard, group: "Overview" },
  { href: "/live", label: "Live courts", Icon: CreditCard, group: "Overview" },
  { href: "/payments", label: "Payments", Icon: CreditCard, group: "Overview" },
  { href: "/r/games", label: "Games", Icon: Swords, group: "Play" },
  { href: "/r/spots", label: "Spots", Icon: MapPin, group: "Play" },
  { href: "/r/events", label: "Events", Icon: CalendarDays, group: "Play" },
  { href: "/r/registrations", label: "Registrations", Icon: ClipboardList, group: "Play" },
  { href: "/r/bookings", label: "Bookings", Icon: CalendarCheck, group: "Play" },
  { href: "/r/tournaments", label: "Tournaments", Icon: Trophy, group: "Competition" },
  { href: "/r/matches", label: "Matches", Icon: Network, group: "Competition" },
  { href: "/r/teams", label: "Teams", Icon: UsersRound, group: "Competition" },
  { href: "/r/applications", label: "Team applications", Icon: FileCheck2, group: "Competition" },
  { href: "/r/players", label: "Players", Icon: Users, group: "People" },
  { href: "/r/stories", label: "Stories", Icon: ImageIcon, group: "People" },
  { href: "/r/gallery", label: "Gallery", Icon: ImageIcon, group: "People" },
  { href: "/notifications", label: "Push messages", Icon: Bell, group: "Tools" },
  { href: "/admins", label: "Admins", Icon: Shield, group: "Tools" },
  { href: "/audit", label: "Audit log", Icon: ScrollText, group: "Tools" },
];
const TABS = ["/", "/payments", "/r/games", "/r/events"];
const on = (path: string, href: string) => (href === "/" ? path === "/" : path === href || path.startsWith(`${href}/`));

function Brand() { return <div className="flex items-center gap-2.5"><span className="grid size-9 place-items-center rounded-xl bg-brand text-lg text-white">🏐</span><span className="leading-tight"><b className="block text-sm">Haikyuu</b><span className="text-[10px] font-semibold uppercase tracking-widest text-mute">Admin</span></span></div>; }

function Links({ onGo, pending }: { onGo?: () => void; pending: number }) {
  const path = usePathname(), groups = [...new Set(NAV.map((n) => n.group))];
  return (
    <nav aria-label="Sections" className="space-y-4">
      {groups.map((g) => <div key={g}><div className="mb-1 px-3 text-[10px] font-bold uppercase tracking-widest text-mute">{g}</div>
        {NAV.filter((n) => n.group === g).map((n) => <Link key={n.href} href={n.href} onClick={onGo} aria-current={on(path, n.href) ? "page" : undefined} className={cn("flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium", on(path, n.href) ? "bg-brand text-white" : "text-mute hover:bg-muted")}><n.Icon size={18} />{n.label}{n.href === "/payments" && pending > 0 && <span className="ml-auto rounded-full bg-gold px-2 py-0.5 text-[10px] font-bold text-black">{pending}</span>}</Link>)}</div>)}
    </nav>
  );
}

export default function AppShell({ children }: { children: React.ReactNode }) {
  const path = usePathname(), router = useRouter(), { resolvedTheme, setTheme } = useTheme(), { canInstall, install, installed, ios } = usePwaInstall();
  const [more, setMore] = useState(false);
  const dash = useDashboardQuery(undefined, { pollingInterval: 60000 });
  const pending = dash.data ? dash.data.pending.events + dash.data.pending.bookings + dash.data.pending.managers : 0;
  const logout = async () => { await fetch("/api/auth/logout", { method: "POST" }); router.replace("/login"); router.refresh(); };
  const title = NAV.find((n) => on(path, n.href))?.label ?? "Admin";
  const tools = (
    <div className="space-y-2">
      <Button variant="outline" className="w-full justify-start" onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}>{resolvedTheme === "dark" ? <Sun size={16} /> : <Moon size={16} />}{resolvedTheme === "dark" ? "Light mode" : "Dark mode"}</Button>
      {!installed && canInstall && <Button variant="outline" className="w-full justify-start" onClick={() => void install()}><Download size={16} />Install the app</Button>}
      {!installed && ios && !canInstall && <p className="flex items-start gap-2 rounded-xl bg-muted p-3 text-xs text-mute"><Share size={14} className="mt-0.5 shrink-0" />To install on iPhone: tap Share, then “Add to Home Screen”.</p>}
      <Button variant="danger-outline" className="w-full justify-start" onClick={() => void logout()}><LogOut size={16} />Sign out</Button>
    </div>
  );
  return (
    <div className="min-h-dvh md:flex">
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col gap-5 overflow-y-auto border-r border-line bg-surface p-4 md:flex"><Brand /><Links pending={pending} /><div className="mt-auto">{tools}</div></aside>
      <div className="min-w-0 flex-1">
        <header className="safe-top sticky top-0 z-30 border-b border-line bg-bg/85 backdrop-blur">
          <div className="flex h-14 items-center justify-between px-4 md:h-16 md:px-8">
            <span className="md:hidden"><Brand /></span>
            <span className="hidden text-lg font-bold md:block">{title}</span>
            <div className="flex items-center gap-3"><span className="text-sm font-semibold text-mute md:hidden">{title}</span><NotificationList /></div>
          </div>
        </header>
        <main className="px-4 pb-28 pt-4 md:px-8 md:pb-10 md:pt-6">{children}</main>
      </div>
      <nav aria-label="Main" className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface/95 backdrop-blur md:hidden">
        <ul className="grid grid-cols-5">
          {TABS.map((h) => { const n = NAV.find((x) => x.href === h)!; const a = on(path, h); return (
            <li key={h}><Link href={h} aria-current={a ? "page" : undefined} className={cn("relative flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium", a ? "text-brand" : "text-mute")}><n.Icon size={21} />{n.label}{h === "/payments" && pending > 0 && <span className="absolute right-[22%] top-2 rounded-full bg-gold px-1.5 text-[10px] font-bold text-black">{pending}</span>}</Link></li>); })}
          <li><button onClick={() => setMore(true)} className={cn("flex h-16 w-full flex-col items-center justify-center gap-1 text-[11px] font-medium", !TABS.some((h) => on(path, h)) ? "text-brand" : "text-mute")}><Menu size={21} />More</button></li>
        </ul>
      </nav>
      <Sheet open={more} onClose={() => setMore(false)} title="All sections"><div className="space-y-5 pb-2"><Links pending={pending} onGo={() => setMore(false)} />{tools}</div></Sheet>
    </div>
  );
}
