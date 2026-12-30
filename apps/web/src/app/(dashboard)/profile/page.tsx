import { redirect } from 'next/navigation';

/**
 * AKUN-02 — halaman ini digantikan pusat akun `/akun` (tab Profil).
 * Tidak ada dua sumber kebenaran untuk pengaturan profil.
 */
export default function ProfileRedirect() {
  redirect('/akun?tab=profil');
}
