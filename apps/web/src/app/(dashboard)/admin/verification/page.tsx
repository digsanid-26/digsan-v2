'use client';

/**
 * MB-05 — antrean peninjauan verifikasi identitas untuk admin/super_admin.
 * Berkas KTP/swafoto dibuka lewat endpoint ber-autentikasi (dekripsi di memori
 * server) — tidak ada URL statis. Catatan penolakan wajib, karena pemohon
 * harus tahu apa yang perlu diperbaiki.
 */
import { useCallback, useEffect, useState } from 'react';
import { useAuthApi } from '@/lib/hooks';
import { authedFetch } from '@/lib/session';
import { ShieldCheck, Loader2, ZoomIn, X } from 'lucide-react';

type Item = {
  id: string;
  fullName: string;
  nikLast4: string | null;
  submittedAt: string;
  otpConfirmed: boolean;
  user: { id: string; name: string; email: string | null; phone: string | null } | null;
};

async function openEncryptedFile(verificationId: string, kind: 'ktp' | 'selfie'): Promise<string> {
  const res = await authedFetch(`/admin/verification/${verificationId}/file/${kind}`);
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new Error(body?.message ?? 'Berkas tidak dapat dibuka — mungkin sudah dimusnahkan.');
  }
  return URL.createObjectURL(await res.blob());
}

export default function AdminVerificationPage() {
  const { request } = useAuthApi();
  const [queue, setQueue] = useState<Item[] | null>(null);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [preview, setPreview] = useState<{ url: string; name: string } | null>(null);
  const [imgLoading, setImgLoading] = useState(false);

  const load = useCallback(async () => {
    try {
      setQueue(await request<Item[]>('/admin/verification/queue'));
    } catch (e) {
      setError((e as Error).message);
    }
  }, [request]);

  useEffect(() => { load(); }, [load]);

  const viewFile = async (id: string, kind: 'ktp' | 'selfie') => {
    setImgLoading(true);
    setError('');
    try {
      const url = await openEncryptedFile(id, kind);
      setPreview({ url, name: kind === 'ktp' ? 'Foto KTP' : 'Swafoto memegang KTP' });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setImgLoading(false);
    }
  };

  const decide = async (id: string, action: 'approve' | 'reject') => {
    const note = notes[id] ?? '';
    if (action === 'reject' && !note.trim()) {
      setError('Penolakan wajib menyertakan catatan — pemohon harus tahu apa yang harus diperbaiki.');
      return;
    }
    setBusy(id);
    setError('');
    setMsg('');
    try {
      await request(`/admin/verification/${id}/${action}`, {
        method: 'POST',
        body: JSON.stringify({ note: note || undefined }),
      });
      setMsg(action === 'approve'
        ? 'Identitas disetujui — pengguna kini terverifikasi.'
        : 'Pengajuan ditolak; berkas dimusnahkan otomatis sesuai janji privasi.');
      setOpenId(null);
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy('');
    }
  };

  if (!queue && !error) {
    return <div className="flex justify-center py-24"><Loader2 className="w-8 h-8 animate-spin text-teal-600" /></div>;
  }

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <ShieldCheck className="w-6 h-6 text-teal-600" /> Antrean Verifikasi Identitas
        </h1>
        <p className="text-slate-500 dark:text-white/50 mt-1 text-sm">
          Tugas ini memikul amanah: berkas sensitif warga. Buka hanya untuk meninjau, jangan mengunduh.
        </p>
      </div>

      {queue?.length === 0 && (
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 p-8 text-center text-slate-400 dark:text-white/40 text-sm">
          Antrean kosong — semua pengajuan sudah ditinjau.
        </div>
      )}

      {queue?.map((item) => (
        <div key={item.id} className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.03] p-5 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="font-semibold text-slate-800 dark:text-white/85">{item.fullName}</p>
              <p className="text-xs text-slate-500 dark:text-white/45 mt-0.5">
                Akun: {item.user?.name ?? '-'} · {item.user?.email ?? item.user?.phone ?? '-'}
                {item.nikLast4 ? ` · NIK ****${item.nikLast4}` : ''}
              </p>
              <p className="text-xs text-slate-400 dark:text-white/35 mt-0.5">
                Diajukan {new Date(item.submittedAt).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}
                {' · '}OTP WhatsApp terkonfirmasi
              </p>
            </div>
            <button onClick={() => setOpenId(openId === item.id ? null : item.id)}
              className="px-3 py-1.5 text-xs font-medium rounded-lg border border-teal-600 text-teal-700 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-500/10">
              {openId === item.id ? 'Tutup' : 'Tinjau'}
            </button>
          </div>

          {openId === item.id && (
            <div className="space-y-3 pt-3 border-t border-slate-100 dark:border-white/10">
              <div className="flex flex-wrap gap-2">
                <button onClick={() => viewFile(item.id, 'ktp')} disabled={imgLoading}
                  className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-white/70 hover:bg-slate-200 dark:hover:bg-white/15">
                  <ZoomIn className="w-3.5 h-3.5" /> Foto KTP
                </button>
                <button onClick={() => viewFile(item.id, 'selfie')} disabled={imgLoading}
                  className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-white/70 hover:bg-slate-200 dark:hover:bg-white/15">
                  <ZoomIn className="w-3.5 h-3.5" /> Swafoto
                </button>
                {imgLoading && <Loader2 className="w-4 h-4 animate-spin text-teal-600 self-center" />}
              </div>

              <input value={notes[item.id] ?? ''}
                onChange={(e) => setNotes({ ...notes, [item.id]: e.target.value })}
                placeholder="Catatan peninjau (wajib bila menolak)"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-white/10 bg-transparent" />

              <div className="flex gap-2">
                <button onClick={() => decide(item.id, 'approve')} disabled={busy === item.id}
                  className="px-4 py-2 text-sm font-medium rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50">
                  Terima — verifikasi identitas
                </button>
                <button onClick={() => decide(item.id, 'reject')} disabled={busy === item.id}
                  className="px-4 py-2 text-sm font-medium rounded-lg bg-rose-600 text-white hover:bg-rose-700 disabled:opacity-50">
                  Tolak dengan catatan
                </button>
              </div>
            </div>
          )}
        </div>
      ))}

      {preview && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-6" onClick={() => {
          URL.revokeObjectURL(preview.url);
          setPreview(null);
        }}>
          <div className="relative max-w-3xl max-h-full" onClick={(e) => e.stopPropagation()}>
            <button className="absolute -top-2 -right-2 p-1.5 rounded-full bg-white text-slate-800" onClick={() => {
              URL.revokeObjectURL(preview.url);
              setPreview(null);
            }}>
              <X className="w-4 h-4" />
            </button>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={preview.url} alt={preview.name} className="max-w-full max-h-[85vh] rounded-xl object-contain" />
          </div>
        </div>
      )}

      {msg && <p className="text-sm text-emerald-700 bg-emerald-50 dark:bg-emerald-500/10 rounded-lg px-3 py-2">{msg}</p>}
      {error && <p className="text-sm text-rose-600 bg-rose-50 dark:bg-rose-500/10 rounded-lg px-3 py-2">{error}</p>}
    </div>
  );
}
