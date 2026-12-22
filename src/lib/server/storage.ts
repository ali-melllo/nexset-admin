import "server-only";
import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { admin } from "@/lib/server/supabase";

export const MAX_BYTES = 100 * 1024;
export const MIME: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
const e = process.env;

// Two ways to store files, chosen by which variables you fill in:
//  1. Supabase Storage (recommended, simplest): only needs STORAGE_BUCKET + SUPABASE_SERVICE_ROLE_KEY.
//  2. Any S3 compatible service (AWS S3, Cloudflare R2, ...): S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY, S3_ENDPOINT, S3_PUBLIC_URL.
const useS3 = () => Boolean(e.S3_BUCKET && e.S3_ACCESS_KEY_ID && e.S3_SECRET_ACCESS_KEY && e.S3_PUBLIC_URL);
const bucket = () => e.STORAGE_BUCKET || e.S3_BUCKET || "";

// Returns the names of the variables that are missing (empty list = ready).
export function storageMissing(): string[] {
  if (useS3()) return [];
  const miss: string[] = [];
  if (!e.STORAGE_BUCKET) miss.push("STORAGE_BUCKET");
  if (!e.NEXT_PUBLIC_SUPABASE_URL) miss.push("NEXT_PUBLIC_SUPABASE_URL");
  if (!e.SUPABASE_SERVICE_ROLE_KEY) miss.push("SUPABASE_SERVICE_ROLE_KEY");
  return miss;
}

export const publicUrl = (key: string) =>
  useS3() ? `${(e.S3_PUBLIC_URL ?? "").replace(/\/$/, "")}/${key}` : `${(e.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/$/, "")}/storage/v1/object/public/${bucket()}/${key}`;

// Magic bytes: the real file type, not what the browser claims.
export function sniff(b: Uint8Array): "image/jpeg" | "image/png" | "image/webp" | null {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (String.fromCharCode(...b.slice(0, 4)) === "RIFF" && String.fromCharCode(...b.slice(8, 12)) === "WEBP") return "image/webp";
  return null;
}

// Uploads on the server (no presigned URL, so no browser CORS or signature problems). Returns an error message or null.
export async function putObject(key: string, bytes: Uint8Array, type: string): Promise<string | null> {
  if (useS3()) {
    try {
      const c = new S3Client({
        region: e.S3_REGION || "us-east-1", endpoint: e.S3_ENDPOINT || undefined, forcePathStyle: e.S3_FORCE_PATH_STYLE === "true",
        requestChecksumCalculation: "WHEN_REQUIRED", responseChecksumValidation: "WHEN_REQUIRED", // newer SDKs add checksums that most S3 compatible services reject
        credentials: { accessKeyId: e.S3_ACCESS_KEY_ID ?? "", secretAccessKey: e.S3_SECRET_ACCESS_KEY ?? "" },
      });
      await c.send(new PutObjectCommand({ Bucket: e.S3_BUCKET, Key: key, Body: bytes, ContentType: type, ContentLength: bytes.length }));
      return null;
    } catch (x) { return `S3 upload failed: ${x instanceof Error ? x.message : "unknown error"}`; }
  }
  const sb = admin(); if (!sb) return "Server storage is not configured.";
  const { error } = await sb.storage.from(bucket()).upload(key, bytes, { contentType: type, upsert: false });
  if (!error) return null;
  return /not found/i.test(error.message) ? `Storage bucket "${bucket()}" does not exist. Create it in Supabase > Storage and make it public.` : `Storage upload failed: ${error.message}`;
}
