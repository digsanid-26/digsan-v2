/**
 * SES-01 — menulis/menghapus cookie penanda sesi di domain induk.
 *
 * Cookie dipasang oleh server (route handler) agar tanda tangan HMAC tidak
 * pernah terekspos ke klien. Domain induk (`.digsan.id`) hanya dipasang bila
 * dikonfigurasi lewat `SESSION_HINT_DOMAIN` — di localhost cookie jatuh ke
 * host-only agar alur dev tetap bisa diuji.
 *
 * POST → pasang/perbarui (dipanggil setelah login/refresh berhasil)
 * DELETE → hapus (dipanggil saat logout)
 */
import { NextResponse } from 'next/server';
import { encodeHint, HINT_COOKIE, HINT_MAX_AGE } from '../../../lib/sessionHintShared';

function cookieDomain(): string | undefined {
  const d = process.env.SESSION_HINT_DOMAIN?.trim();
  return d || undefined; // undefined → host-only (dev)
}

export async function POST() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set({
    name: HINT_COOKIE,
    value: encodeHint(Date.now()),
    domain: cookieDomain(),
    path: '/',
    maxAge: HINT_MAX_AGE,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    // Bukan HttpOnly — landing perlu membacanya lewat JS. Aman karena isinya
    // bukan kredensial, hanya timestamp bertanda tangan (lihat SES-06).
  });
  return res;
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set({
    name: HINT_COOKIE,
    value: '',
    domain: cookieDomain(),
    path: '/',
    maxAge: 0,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
  });
  return res;
}
