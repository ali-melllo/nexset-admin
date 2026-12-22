import { NextResponse, type NextRequest } from "next/server";
import { COOKIE, verifySession } from "@/lib/session";

// Every page and every API call needs a valid login cookie, except the login screen itself and PWA files.
export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const user = await verifySession(req.cookies.get(COOKIE)?.value);
  if (pathname === "/login" || pathname === "/api/auth/login") return user && pathname === "/login" ? NextResponse.redirect(new URL("/", req.url)) : NextResponse.next();
  if (user) return NextResponse.next();
  if (pathname.startsWith("/api/")) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  const url = new URL("/login", req.url);
  if (pathname !== "/") url.searchParams.set("next", pathname + req.nextUrl.search);
  return NextResponse.redirect(url);
}
export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico|sw.js|manifest.webmanifest|offline|icons/).*)"] };
