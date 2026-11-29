import { NextResponse } from "next/server";
import { Resend } from "resend";

export const runtime = "nodejs";

// ESKİ HALİ: `to`, `subject`, `html` doğrudan istekten alınıyordu → internetteki
// herkes bu adrese POST atıp SİZİN Resend hesabınızdan istediği kişiye istediği
// maili atabiliyordu (open relay / spam). Şimdi:
//  - alıcı sadece sunucudaki OWNER_EMAIL env değişkeni
//  - içerik sunucuda üretiliyor, kullanıcı girdisi HTML-escape ediliyor
//  - uzunluk sınırı var

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

export async function POST(req: Request) {
  const key = process.env.RESEND_API_KEY;
  const to = process.env.OWNER_EMAIL;
  if (!key || !to) {
    return NextResponse.json({ ok: false, error: "Mail is not configured" }, { status: 503 });
  }

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }

  const studentName = String(body?.studentName ?? "").slice(0, 120).trim();
  const songTitle = String(body?.songTitle ?? "").slice(0, 200).trim();
  if (!songTitle) {
    return NextResponse.json({ ok: false, error: "Missing songTitle" }, { status: 400 });
  }

  try {
    const result = await new Resend(key).emails.send({
      from: process.env.RESEND_FROM || "BKaraoke <onboarding@resend.dev>",
      to,
      subject: `Yeni şarkı isteği: ${songTitle}`,
      html: `<p><strong>${escapeHtml(studentName || "Biri")}</strong> yeni bir istek gönderdi:</p><p>${escapeHtml(songTitle)}</p>`,
    });
    return NextResponse.json({ ok: true, id: result.data?.id ?? null });
  } catch (err: any) {
    console.error("Mail send failed:", err);
    return NextResponse.json({ ok: false, error: "Mail send failed" }, { status: 500 });
  }
}
