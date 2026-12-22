"use client";
import { useCallback, useEffect, useState } from "react";

interface BIP extends Event { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }
// Registers the service worker (production only) so the panel can be installed and opens offline with a friendly page.
export default function PwaRegister() {
  useEffect(() => { if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) void navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => undefined); }, []);
  return null;
}
export function usePwaInstall() {
  const [ev, setEv] = useState<BIP | null>(null), [installed, setInstalled] = useState(false), [ios, setIos] = useState(false);
  useEffect(() => {
    setInstalled(window.matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true);
    setIos(/iphone|ipad|ipod/i.test(navigator.userAgent));
    const a = (e: Event) => { e.preventDefault(); setEv(e as BIP); }, b = () => { setInstalled(true); setEv(null); };
    window.addEventListener("beforeinstallprompt", a); window.addEventListener("appinstalled", b);
    return () => { window.removeEventListener("beforeinstallprompt", a); window.removeEventListener("appinstalled", b); };
  }, []);
  const install = useCallback(async () => { if (!ev) return; await ev.prompt(); await ev.userChoice; setEv(null); }, [ev]);
  return { canInstall: Boolean(ev), install, installed, ios };
}
