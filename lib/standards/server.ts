import "server-only";
import { createHmac, timingSafeEqual, randomUUID } from "node:crypto";
import { neon } from "@neondatabase/serverless";
import sharp from "sharp";
import { getAdminSession } from "@/lib/auth/session";
import { boundedRequestText } from "@/lib/managed-operations";
import {
  library,
  check,
  LibraryError,
  type Actor,
  type Query,
  type Edition,
} from "./library";
export const origin = "https://www.heliosrealestatemedia.com";
export const target = "https://helios-upload-portal.vercel.app";
export const workspace =
  process.env.STUDIO_MANAGED_OPERATIONS_WORKSPACE_ID || "";
export const publisher = process.env.TEAM_PAY_OWNER_USER_ID || "";
export const production = () =>
  process.env.VERCEL_ENV === "production" &&
  workspace &&
  workspace === process.env.TEAM_PAY_WORKSPACE_ID &&
  publisher;
export const db: Query = async <T>(sql: string, params: unknown[]) =>
  (await neon(process.env.DATABASE_URL!).query(sql, params)) as T[];
export function sign(purpose: string) {
  const key = process.env.STUDIO_MANAGED_OPERATIONS_SECRET;
  check(production() && key && key.length >= 43, "Library unavailable.", 503);
  return createHmac("sha256", key)
    .update("helios-library/v1\n" + workspace + "\n" + purpose)
    .digest("hex");
}
export function equal(a: string, b: string) {
  return (
    Buffer.byteLength(a) === Buffer.byteLength(b) &&
    timingSafeEqual(Buffer.from(a), Buffer.from(b))
  );
}
async function originals(): Promise<Edition[]> {
  const time = String(Date.now());
  const res = await fetch(
    target + "/team-portal/production-standards/originals",
    {
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(8000),
      headers: {
        "x-library-time": time,
        "x-library-signature": sign("originals\n" + time),
      },
    },
  );
  check(res.ok, "Original guides unavailable. Retry later.", 503);
  return res.json();
}
export const store = library(db, workspace, publisher, originals);
export async function current() {
  return production() ? store.identify(await getAdminSession()) : null;
}
export const headers = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex",
};
export const json = (v: unknown, status = 200) =>
  Response.json(v, { status, headers });
export async function handle(fn: () => Promise<Response>) {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof LibraryError) return json({ error: e.message }, e.status);
    return json(
      {
        error:
          "Library unavailable. Check the latest revision before retrying.",
      },
      503,
    );
  }
}
export async function input(req: Request, max = 450000) {
  const raw = await boundedRequestText(req, max);
  check(
    raw &&
      req.headers.get("content-type")?.split(";")[0] === "application/json",
  );
  try {
    return JSON.parse(raw);
  } catch {
    throw new LibraryError("Invalid JSON.");
  }
}
export async function requireActor(req: Request) {
  check(
    req.method === "GET" || req.headers.get("origin") === origin,
    "Open this page in Studio.",
    403,
  );
  const a = await current();
  check(a, "Sign in with library access.", 403);
  return a;
}
export async function upload(a: Actor, data: string) {
  check(
    typeof data === "string" &&
      data.length <= 3200000 &&
      /^[a-zA-Z0-9+/]+=*$/.test(data),
  );
  const raw = Buffer.from(data, "base64");
  const invalid = "Use a JPEG, PNG or WebP file up to 2.4 MB.";
  check(
    raw.length > 12 &&
      (raw.subarray(0, 3).toString("hex") === "ffd8ff" ||
        raw.subarray(0, 8).toString("hex") === "89504e470d0a1a0a" ||
        (raw.subarray(0, 4).toString() === "RIFF" &&
          raw.subarray(8, 12).toString() === "WEBP")),
    invalid,
  );
  const jpeg = await sharp(raw, { limitInputPixels: 24000000 })
    .rotate()
    .resize({
      width: 1800,
      height: 1800,
      fit: "inside",
      withoutEnlargement: true,
    })
    .jpeg({ quality: 85 })
    .toBuffer()
    .catch(() => null);
  check(jpeg && jpeg.length < 3000000, invalid);
  const id = randomUUID();
  await db(
    "INSERT INTO sop_image(id,workspace,author,jpeg) VALUES($1,$2,$3,decode($4,'base64'))",
    [id, workspace, a.userId, jpeg.toString("base64")],
  );
  return { image: id };
}
