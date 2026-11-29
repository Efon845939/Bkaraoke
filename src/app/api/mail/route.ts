import { NextResponse } from "next/server";
import { Resend } from "resend";

export const runtime = "nodejs";

/**
 * Sends a "new song request" email to the owner.
 *
 * Previously this accepted arbitrary `to`/`subject`/`html`, which let anyone
 * on the internet send mail through the Resend key. Now:
 *  - the recipient is fixed (OWNER_EMAIL),
 *  - the body is built here from escaped fields,
 *  - callers must send `x-mail-secret: $MAIL_API_SECRET`.
 */

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

export async function POST(req: Request) {
  const secret = process.env.MAIL_API_SECRET;
  const to = process.env.OWNER_EMAIL;
  const key = process.env.RESEND_API_KEY;
  if (!secret || !to || !key) {
    return NextResponse.json({ ok: false, error: "Mail is not configured" }, { status: 503 });
  }
  if (req.headers.get("x-mail-secret") !== secret) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }
  const studentName = String(body?.studentName ?? "").slice(0, 120).trim();
  const songTitle = String(body?.songTitle ?? "").slice(0, 200).trim();
  if (!studentName || !songTitle) {
    return NextResponse.json({ ok: false, error: "Missing fields: studentName, songTitle" }, { status: 400 });
  }

  try {
    const result = await new Resend(key).emails.send({
      from: process.env.RESEND_FROM || "BKaraoke <onboarding@resend.dev>",
      to,
      subject: `Yeni istek: ${songTitle}`.slice(0, 200),
      html: `<p><strong>${escapeHtml(studentName)}</strong> yeni bir şarkı istedi:</p><p>${escapeHtml(songTitle)}</p>`,
    });
    return NextResponse.json({ ok: true, id: result.data?.id ?? null });
  } catch (err: any) {
    console.error("[mail] send failed:", err);
    return NextResponse.json({ ok: false, error: "Mail send failed" }, { status: 500 });
  }
}
