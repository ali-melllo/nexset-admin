"use client";
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";

export default function NavProgress() {
  const path = usePathname();
  const reduce = Boolean(useReducedMotion());
  const [show, setShow] = useState(false);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  
  // Route resolved → let the sweep finish a beat, then hide
  useEffect(() => {
    clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => setShow(false), 400);
    return () => clearTimeout(hideTimer.current);
  }, [path]);

  // Internal link click → show immediately
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element).closest("a");
      if (!a || !a.href) return;
      const target = a.getAttribute("target");
      if (target && target !== "_self") return;
      if (a.hasAttribute("download")) return;
      const u = new URL(a.href, location.href);
      if (u.origin !== location.origin) return;
      if (u.pathname === location.pathname && u.search === location.search) return;
      clearTimeout(hideTimer.current);
      setShow(true);
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  return (
    <div
      aria-hidden
      className="pointer-events-none fixed inset-x-0 top-[env(safe-area-inset-top)] z-60 h-0.5 overflow-hidden"
    >
      <AnimatePresence>
        {show && (
          <motion.div
            key="bar"
            className={`absolute inset-y-0 rounded-full bg-linear-to-r from-brand via-gold to-brand ${
              reduce ? "inset-x-0" : "animate-loader"
            }`}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
          />
        )}
      </AnimatePresence>
    </div>
  );
}