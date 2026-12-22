import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs));
export const fmtToman = (n: number) => `${new Intl.NumberFormat("en-US").format(n)} T`;
export const TZ = process.env.NEXT_PUBLIC_TIMEZONE || "Asia/Tehran";

const parts = (d: Date, tz: string) => Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(d).map((p) => [p.type, p.value]));
// ISO (UTC) -> "YYYY-MM-DDTHH:mm" in the admin time zone, for <input type="datetime-local">.
export function isoToLocal(iso: string | null | undefined, tz = TZ): string {
  if (!iso) return "";
  const d = new Date(iso); if (Number.isNaN(d.getTime())) return "";
  const p = parts(d, tz); return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}
// "YYYY-MM-DDTHH:mm" typed in the admin time zone -> ISO (UTC).
export function localToIso(v: string, tz = TZ): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(v); if (!m) return "";
  const guess = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  const p = parts(new Date(guess), tz), seen = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute);
  return new Date(guess - (seen - guess)).toISOString();
}
export const fmtDateTime = (iso: string | null | undefined) => (iso ? new Intl.DateTimeFormat("en-GB", { timeZone: TZ, day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(iso)) : "—");
export const fmtDay = (iso: string | null | undefined) => (iso ? new Intl.DateTimeFormat("en-GB", { timeZone: TZ, weekday: "short", day: "numeric", month: "short" }).format(new Date(iso)) : "—");
