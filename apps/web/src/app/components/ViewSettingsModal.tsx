'use client';

import { useState, useEffect } from 'react';
import { X, Settings, Eye, EyeOff, Loader2 } from 'lucide-react';
import { authedJson } from '@/lib/session';

/**
 * Pengaturan visibilitas profil — SERVER-ENFORCED.
 *
 * Sebelumnya modal ini menyimpan ke localStorage browser: tidak menyembunyikan
 * apa pun karena data tetap ada di payload untuk siapa pun. Kini setiap
 * perubahan ditulis ke server (users.profileVisibility) dan server yang
 * memutuskan apa yang keluar di profil publik. Toggle ON = tampil ke publik;
 * OFF = hanya keluarga (anggota keluarga yang login).
 *
 * Bawaan server mengikuti perilaku efektif lama: tempat/tanggal lahir tidak
 * pernah tampil ke non-keluarga (OFF), bidang lain tampil (ON).
 */

type Vis = 'PUBLIC' | 'FAMILY';
type VisMap = Record<string, Vis>;

const FIELDS: { key: string; label: string; desc: string; defaultVis: Vis }[] = [
  { key: 'bio', label: 'Bio / Sekilas Info', desc: 'Cerita singkat tentang diri Anda', defaultVis: 'PUBLIC' },
  { key: 'birthPlace', label: 'Tempat Lahir', desc: 'Kota atau daerah tempat Anda lahir', defaultVis: 'FAMILY' },
  { key: 'birthDate', label: 'Tanggal Lahir', desc: 'Tanggal lengkap kelahiran Anda', defaultVis: 'FAMILY' },
  { key: 'occupation', label: 'Pekerjaan', desc: 'Profesi atau pekerjaan saat ini', defaultVis: 'PUBLIC' },
  { key: 'education', label: 'Pendidikan', desc: 'Riwayat pendidikan terakhir', defaultVis: 'PUBLIC' },
  { key: 'hobbies', label: 'Hobi / Kegemaran', desc: 'Aktivitas atau kesukaan Anda', defaultVis: 'PUBLIC' },
];

interface Props {
  open: boolean;
  onClose: () => void;
}

export default function ViewSettingsModal({ open, onClose }: Props) {
  const [map, setMap] = useState<VisMap>({});
  const [loading, setLoading] = useState(false);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    setError(null);
    authedJson<any>('/users/me')
      .then((me) => setMap((me?.profileVisibility as VisMap) ?? {}))
      .catch(() => setError('Gagal memuat pengaturan'))
      .finally(() => setLoading(false));
  }, [open]);

  const visOf = (key: string, def: Vis): Vis => map[key] ?? def;

  const toggle = async (key: string, def: Vis) => {
    const next: Vis = visOf(key, def) === 'PUBLIC' ? 'FAMILY' : 'PUBLIC';
    const nextMap = { ...map, [key]: next };
    setMap(nextMap); // optimistik
    setSavingKey(key);
    setError(null);
    try {
      await authedJson('/users/me', {
        method: 'PUT',
        body: JSON.stringify({ profileVisibility: nextMap }),
      });
    } catch (e: any) {
      setMap(map); // rollback
      setError(e?.message || 'Gagal menyimpan — coba lagi');
    } finally {
      setSavingKey(null);
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50" onClick={onClose}>
      <div
        className="bg-white dark:bg-[#0a0e1a] rounded-2xl shadow-2xl w-full max-w-md mx-4 max-h-[90vh] overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-white/10 shrink-0">
          <div className="flex items-center gap-2">
            <Settings size={20} className="text-slate-600 dark:text-white/60" />
            <h2 className="text-lg font-semibold text-slate-900 dark:text-white">Visibilitas Profil</h2>
          </div>
          <button onClick={onClose} className="w-8 h-8 flex items-center justify-center rounded-full text-slate-400 hover:text-slate-900 hover:bg-slate-100 dark:text-white/50 dark:hover:text-white dark:hover:bg-white/10">
            <X size={20} />
          </button>
        </div>

        <div className="overflow-y-auto flex-1 px-6 py-5">
          <p className="text-sm text-slate-500 dark:text-white/50 mb-1">
            Atur informasi yang tampil di profil publik Anda. Pengaturan ini <strong>dipaksa oleh server</strong> — bukan sekadar tampilan di browser ini.
          </p>
          <p className="text-xs text-slate-400 dark:text-white/40 mb-4">
            Aktif = semua pengunjung. Nonaktif = hanya keluarga yang masuk. Agama diatur terpisah di Atur Akun.
          </p>
          {error && <p className="text-xs text-red-500 mb-3">{error}</p>}
          {loading ? (
            <div className="flex justify-center py-8"><Loader2 size={20} className="animate-spin text-slate-400" /></div>
          ) : (
            <div className="space-y-3">
              {FIELDS.map((field) => {
                const visible = visOf(field.key, field.defaultVis) === 'PUBLIC';
                const busy = savingKey === field.key;
                return (
                  <div
                    key={field.key}
                    className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-white/10 px-4 py-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 dark:text-white">{field.label}</p>
                      <p className="text-xs text-slate-400 dark:text-white/40">{field.desc}</p>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => toggle(field.key, field.defaultVis)}
                      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors disabled:opacity-50 ${
                        visible ? 'bg-blue-600' : 'bg-slate-300 dark:bg-white/15'
                      }`}
                    >
                      <span
                        className={`inline-flex h-4 w-4 transform items-center justify-center rounded-full bg-white transition-transform ${
                          visible ? 'translate-x-6' : 'translate-x-1'
                        }`}
                      >
                        {visible ? <Eye size={10} className="text-blue-600" /> : <EyeOff size={10} className="text-slate-400" />}
                      </span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex justify-end px-6 py-4 border-t border-slate-200 dark:border-white/10 shrink-0">
          <button onClick={onClose}
            className="px-5 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg">
            Selesai
          </button>
        </div>
      </div>
    </div>
  );
}
