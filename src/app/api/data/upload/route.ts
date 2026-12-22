import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { adminGuard, fail, logAdmin } from "@/lib/server/guard";
import { MIME, publicUrl, putObject, sniff, storageMissing } from "@/lib/server/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// multipart/form-data with a "file" (JPEG, PNG or WebP, up to 1 MB). Returns { url }. Used for spot photos.
export async function POST(req: Request) {
  const g = await adminGuard(req); if ("res" in g) return g.res;
  const miss = storageMissing(); if (miss.length) return fail(`File storage is not configured. Missing: ${miss.join(", ")}.`, 503);
  let form: FormData; try { form = await req.formData(); } catch { return fail("Bad request."); }
  const file = form.get("file");
  if (!(file instanceof File)) return fail("No file received.");
  if (file.size < 1 || file.size > 1024 * 1024) return fail("Images must be 1 MB or smaller.");
  const bytes = new Uint8Array(await file.arrayBuffer()), type = sniff(bytes);
  if (!type) return fail("Only real JPEG, PNG or WebP images are allowed.");
  const key = `admin/${randomUUID()}.${MIME[type]}`;
  const err = await putObject(key, bytes, type); if (err) return fail(err, 502);
  await logAdmin(g.sb, "upload", "storage", key);
  return NextResponse.json({ url: publicUrl(key) });
}
