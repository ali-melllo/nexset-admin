// Edge-safe (used by middleware and route handlers).
import { SignJWT, jwtVerify } from "jose";

export const COOKIE = "nx_admin";
const key = () => new TextEncoder().encode(process.env.SESSION_SECRET ?? "");
export const sessionReady = () => (process.env.SESSION_SECRET ?? "").length >= 32;
export const sessionSeconds = () => Math.round((Number(process.env.SESSION_HOURS) || 12) * 3600);

export async function signSession(user: string): Promise<string> {
  return new SignJWT({ u: user }).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime(`${sessionSeconds()}s`).sign(key());
}
export async function verifySession(token: string | undefined): Promise<string | null> {
  if (!token || !sessionReady()) return null;
  try { const { payload } = await jwtVerify(token, key(), { algorithms: ["HS256"] }); return typeof payload.u === "string" ? payload.u : null; } catch { return null; }
}
