import { NextResponse } from "next/server";
import { createHash, timingSafeEqual } from "node:crypto";

export const runtime = "nodejs";

/**
 * Checks the admin panel password on the server, so no password (or hash)
 * ships in the browser bundle.
 *
 * Set OWNER_PASSWORD / ADMIN_PASSWORD in the hosting env (e.g. Vercel) to
 * choose new passwords. While a variable is unset, the original password
 * for that role keeps working (checked against its old md5 hash).
 */

const LEGACY_MD5 = {
  owner: "0a8a46f5c4a84c9f35cf8f8a231d1936",
  admin: "bfbb9631e2d34e8875654a7402a19f1b",
} as const;

function sha(s: string) {
  return createHash("sha256").update(s, "utf8").digest();
}

function matches(input: string, role: "owner" | "admin") {
  const configured = process.env[role === "owner" ? "OWNER_PASSWORD" : "ADMIN_PASSWORD"];
  if (configured) return timingSafeEqual(sha(input), sha(configured));
  const md5 = createHash("md5").update(input, "utf8").digest("hex");
  return timingSafeEqual(Buffer.from(md5), Buffer.from(LEGACY_MD5[role]));
}

export async function POST(req: Request) {
  let password = "";
  try {
    password = String((await req.json())?.password ?? "");
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }

  if (password && matches(password, "owner")) return NextResponse.json({ ok: true, role: "owner" });
  if (password && matches(password, "admin")) return NextResponse.json({ ok: true, role: "admin" });

  // Small delay to slow down guessing.
  await new Promise((r) => setTimeout(r, 600));
  return NextResponse.json({ ok: false }, { status: 401 });
}
