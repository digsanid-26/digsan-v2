/**
 * SES-02/03 — verifikasi cookie penanda sesi untuk landing.
 * Tanda tangan HMAC diverifikasi di server sehingga hint palsu/basi tidak
 * menyesatkan UI. Tidak ada data pribadi yang dikembalikan.
 */
import { NextRequest, NextResponse } from 'next/server';
import { verifyHint, HINT_COOKIE } from '../../../../lib/sessionHintShared';

export async function GET(req: NextRequest) {
  const raw = req.cookies.get(HINT_COOKIE)?.value;
  const ts = verifyHint(raw);
  return NextResponse.json({ valid: ts !== null });
}
