'use client';

import * as React from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import { Bell, RotateCcw, ArrowUpRight, X, RefreshCw } from 'lucide-react';
import { motion, AnimatePresence, type Transition } from 'motion/react';
import { errMsg, useNotificationsQuery, type Notif } from '@/lib/api';
import Skeleton from '@/components/ui/skeleton';

const springy: Transition = { type: 'spring', stiffness: 420, damping: 24, mass: 0.9 };
const panelSpring: Transition = { type: 'spring', stiffness: 380, damping: 28, mass: 0.9 };
const cardSpring: Transition = { type: 'spring', stiffness: 320, damping: 24 };

const getCardVariants = (i: number) => ({
  collapsed: {
    marginTop: i === 0 ? 0 : -44,
    scaleX: Math.max(0.8, 1 - i * 0.05),
  },
  expanded: {
    marginTop: i === 0 ? 0 : 4,
    scaleX: 1,
    transition: { ...cardSpring, delay: 0.08 + Math.min(i, 6) * 0.06 },
  },
});

const textSwitchTransition: Transition = {
  duration: 0.22,
  ease: 'easeInOut',
};

const notificationTextVariants = {
  collapsed: { opacity: 1, y: 0, pointerEvents: 'auto' as const },
  expanded: { opacity: 0, y: -16, pointerEvents: 'none' as const },
};

const viewAllTextVariants = {
  collapsed: { opacity: 0, y: 16, pointerEvents: 'none' as const },
  expanded: { opacity: 1, y: 0, pointerEvents: 'auto' as const },
};

const SEEN_KEY = 'nx-admin-notif-seen';
const MAX_SHOWN = 12;

// "just now", "5m", "3h", "2d"
function ago(iso: string, now: number): string {
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (s < 45) return 'just now';
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))}m`;
  if (s < 86400) return `${Math.round(s / 3600)}h`;
  return `${Math.round(s / 86400)}d`;
}

function NotificationList() {
  const router = useRouter();
  const [isOpen, setIsOpen] = React.useState(false);
  const [mounted, setMounted] = React.useState(false);
  const [now, setNow] = React.useState(() => Date.now());
  const [seen, setSeen] = React.useState<number | null>(null); // last time you closed the list
  const [baseline, setBaseline] = React.useState(0); // what counted as "new" when you opened it

  const { data, isLoading, error, refetch } = useNotificationsQuery(undefined, {
    pollingInterval: 45000,
    skipPollingIfUnfocused: true,
    refetchOnMountOrArgChange: 20,
  });
  const items: Notif[] = data?.items ?? [];
  const shown = items.slice(0, MAX_SHOWN);

  // Ensure portals only render on the client (avoids SSR mismatch)
  React.useEffect(() => {
    setMounted(true);
    const v = localStorage.getItem(SEEN_KEY);
    setSeen(v ? Number(v) : Date.now() - 864e5); // first time: the last 24 hours count as new
  }, []);

  // keeps "5m" labels fresh
  React.useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);

  const unread = seen === null ? 0 : items.filter((n) => new Date(n.at).getTime() > seen).length;

  const open = () => {
    setBaseline(seen ?? Date.now());
    setNow(Date.now());
    setIsOpen(true);
  };
  const close = React.useCallback(() => {
    setIsOpen(false);
    const t = Date.now();
    localStorage.setItem(SEEN_KEY, String(t));
    setSeen(t);
  }, []);
  const go = (href: string) => {
    close();
    router.push(href);
  };

  React.useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, close]);

  return (
    <>
      {/* Bell trigger — stays inline where the component is placed */}
      <AnimatePresence initial={false}>
        {!isOpen && (
          <motion.button
            key="bell"
            type="button"
            aria-label={unread > 0 ? `Open notifications, ${unread} new` : 'Open notifications'}
            aria-haspopup="dialog"
            className="relative z-50 size-10 rounded-full bg-bg [box-shadow:0_0_0_1px_rgba(0,0,0,.03),0_2px_4px_rgba(0,0,0,.05),0_12px_24px_rgba(0,0,0,.05)] transform-gpu dark:[border:1px_solid_rgba(255,255,255,.1)] dark:[box-shadow:0_-20px_80px_-20px_#ffffff1f_inset] shadow-2xl flex items-center justify-center cursor-pointer"
            initial={{ opacity: 0, scale: 0.5 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.5 }}
            transition={springy}
            whileHover={{ scale: 1.1 }}
            whileTap={{ scale: 0.9 }}
            onClick={open}
          >
            <motion.span
              className="flex"
              animate={{ rotate: [0, -14, 12, -8, 6, 0] }}
              transition={{ duration: 0.7, ease: 'easeInOut' }}
            >
              <Bell className="size-5" />
            </motion.span>

            {isLoading ? (
              <Skeleton className="absolute -top-1 -right-1 size-5 rounded-full" />
            ) : (
              unread > 0 && (
                <span className="absolute -top-1 -right-1 min-w-5 h-5 px-1 rounded-full bg-rose-500 text-white text-[10px] font-semibold flex items-center justify-center shadow">
                  {unread > 99 ? '99+' : unread}
                </span>
              )
            )}
          </motion.button>
        )}
      </AnimatePresence>

      {/* Overlay + panel rendered into document.body so `fixed` is always viewport-relative */}
      {mounted &&
        createPortal(
          <>
            <AnimatePresence>
              {isOpen && (
                <motion.div
                  key="overlay"
                  aria-hidden="true"
                  className="fixed inset-0 z-60 bg-black/30 backdrop-blur-md cursor-pointer"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.2 }}
                  onClick={close}
                />
              )}
            </AnimatePresence>

            <AnimatePresence initial={false}>
              {isOpen && (
                <motion.div
                  key="panel"
                  role="dialog"
                  aria-label="Notifications"
                  className="fixed top-[calc(env(safe-area-inset-top)+4rem)] right-4 md:right-8 z-70 w-88 max-w-[calc(100vw-2rem)] origin-bottom-right bg-bg [box-shadow:0_0_0_1px_rgba(0,0,0,.03),0_2px_4px_rgba(0,0,0,.05),0_12px_24px_rgba(0,0,0,.05)] transform-gpu dark:[border:1px_solid_rgba(255,255,255,.1)] dark:[box-shadow:0_-20px_80px_-20px_#ffffff1f_inset] shadow-2xl p-3 rounded-3xl"
                  initial={{ opacity: 0, scale: 0.85, y: 16 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.9, y: 12 }}
                  transition={panelSpring}
                >
                  {/* Close button — sibling of the scroll area, so it isn't clipped */}
                  <motion.button
                    type="button"
                    aria-label="Close notifications"
                    className="absolute -top-3 -right-3 size-7 rounded-full bg-neutral-900 text-white dark:bg-white dark:text-neutral-900 flex items-center justify-center shadow-lg cursor-pointer"
                    initial={{ opacity: 0, scale: 0.6, rotate: -90 }}
                    animate={{ opacity: 1, scale: 1, rotate: 0 }}
                    exit={{ opacity: 0, scale: 0.6, rotate: 90 }}
                    transition={{ ...springy, delay: 0.08 }}
                    whileHover={{ scale: 1.1 }}
                    whileTap={{ scale: 0.95 }}
                    onClick={close}
                  >
                    <X className="size-4" />
                  </motion.button>

                  {/* Scrollable content */}
                  <motion.div
                    className="max-h-[min(28rem,calc(100vh-7rem))] overflow-y-auto gap-y-5 pr-1"
                    initial="collapsed"
                    animate="expanded"
                  >
                    <div>
                      {isLoading ? (
                        // Same shimmer skeleton as everywhere else in the panel
                        <div role="status" aria-label="Loading notifications" className="space-y-1">
                          {[0, 1, 2].map((i) => (
                            <Skeleton key={i} className="h-13 rounded-xl" />
                          ))}
                        </div>
                      ) : error ? (
                        <div role="alert" className="bg-neutral-100 dark:bg-neutral-800 rounded-xl px-4 py-3 text-xs">
                          <p className="font-medium text-neutral-600 dark:text-neutral-300">{errMsg(error)}</p>
                          <button
                            type="button"
                            onClick={() => void refetch()}
                            className="mt-2 inline-flex items-center gap-1 text-sm font-medium cursor-pointer"
                          >
                            <RefreshCw className="size-3.5" /> Try again
                          </button>
                        </div>
                      ) : shown.length === 0 ? (
                        <div className="bg-neutral-100 dark:bg-neutral-800 rounded-xl px-4 py-3">
                          <h1 className="text-sm font-medium">You&apos;re all caught up</h1>
                          <div className="text-xs text-neutral-500 font-medium">Nothing new in the last 7 days.</div>
                        </div>
                      ) : (
                        shown.map((notification, i) => (
                          <motion.div
                            key={notification.id}
                            role="link"
                            tabIndex={0}
                            onClick={() => go(notification.href)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                go(notification.href);
                              }
                            }}
                            className="bg-neutral-100 dark:bg-neutral-800 rounded-xl px-4 py-2 shadow-sm hover:shadow-lg transition-shadow duration-200 relative cursor-pointer"
                            variants={getCardVariants(i)}
                            style={{ zIndex: shown.length - i }}
                          >
                            <div className="flex justify-between items-center gap-2">
                              <h1 className="text-sm font-medium flex items-center gap-1.5 min-w-0">
                                {new Date(notification.at).getTime() > baseline && (
                                  <span aria-label="New" className="size-1.5 shrink-0 rounded-full bg-rose-500" />
                                )}
                                <span className="truncate">{notification.title}</span>
                              </h1>
                              {notification.count && (
                                <div className="flex items-center text-xs gap-0.5 font-medium text-neutral-500 dark:text-neutral-300">
                                  <RotateCcw className="size-3" />
                                  <span>{notification.count}</span>
                                </div>
                              )}
                            </div>
                            <div className="text-xs text-neutral-500 font-medium truncate">
                              <span>{ago(notification.at, now)}</span>
                              &nbsp;•&nbsp;
                              <span>{notification.subtitle}</span>
                            </div>
                          </motion.div>
                        ))
                      )}
                    </div>

                    <div className="sticky -bottom-5 z-20 flex items-center gap-2  pt-2 pb-0.5">
                      <div className="size-5 rounded-full bg-neutral-400 text-white text-xs flex items-center justify-center font-medium">
                        {isLoading ? '…' : Math.min(items.length, 99)}
                      </div>
                      <span className="grid">
                        <motion.span
                          className="text-sm font-medium text-neutral-600 dark:text-neutral-300 row-start-1 col-start-1"
                          variants={notificationTextVariants}
                          transition={textSwitchTransition}
                        >
                          Notifications
                        </motion.span>
                        <motion.button
                          type="button"
                          onClick={() => go('/audit')}
                          className="text-sm font-medium text-neutral-600 dark:text-neutral-300 flex items-center gap-1 cursor-pointer select-none row-start-1 col-start-1"
                          variants={viewAllTextVariants}
                          transition={textSwitchTransition}
                        >
                          View all <ArrowUpRight className="size-4" />
                        </motion.button>
                      </span>
                    </div>
                  </motion.div>
                </motion.div>
              )}
            </AnimatePresence>
          </>,
          document.body
        )}
    </>
  );
}

export { NotificationList };
