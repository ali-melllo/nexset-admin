import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { COOKIE, verifySession } from "@/lib/session";

export async function GET() {
  const user = await verifySession((await cookies()).get(COOKIE)?.value);
  return user ? NextResponse.json({ user }) : NextResponse.json({ error: "Please sign in." }, { status: 401 });
}
