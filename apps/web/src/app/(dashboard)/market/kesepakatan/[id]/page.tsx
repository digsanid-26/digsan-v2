'use client';

/**
 * MK-05/06 — Halaman kesepakatan: linimasa status, aksi per peran,
 * konfirmasi serah-terima dua pihak, revisi syarat, bukti kesepakatan
 * bernomor unik, dan ucapan terima kasih.
 */
import { useCallback, useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuthApi } from '@/lib/hooks';
import {
  ChevronLeft, Loader2, Package, Check, Clock, Phone, FileText,
  HeartHandshake, AlertTriangle, Handshake,
} from 'lucide-react';
import {
  MODE_LABELS, DEAL_STATUS_LABELS, DEAL_STATUS_COLORS, formatRupiah,
} from '@/lib/market';
import MarketPaymentSection from '@/components/market-payment-section';

type Revision = { revision: number; terms: any; proposedById: string; acceptedAt: string | null };
type Handover = {
  kind: 'SERAH' | 'KEMBALI';
  confirmedByOwnerAt: string | null;
  confirmedByRequesterAt: string | null;
  note: string | null; photos: string[];
};
type Deal = {
  id: string; status: string; myRole: 'owner' | 'requester';
  serialNo: string | null; agreedPrice: string | null;
  startAt: string | null; dueAt: string | null; revision: number;
  relationLabel: string | null;
  listing: { id: string; title: string; mode: string; objectKind: string; photos: Array<{ url: string }> };
  otherParty: { id: string; name: string; phone: string | null } | null;
  revisions: Revision[];
  handovers: Handover[];
  payment: {
    amount: string; methodKind: string; methodLabel: string | null;
    proofUrl: string | null; note: string | null;
    status: 'DIAJUKAN' | 'DIKONFIRMASI' | 'DITOLAK'; rejectReason: string | null;
  } | null;
  paymentRequired?: boolean;
  paymentReceiverId?: string | null;
  paymentMethods?: Array<{
    id: string; kind: 'BANK' | 'QRIS'; label: string | null;
    bankName: string | null; accountNumber: string | null; accountHolder: string | null;
    qrisImageUrl: string | null;
  }>;
};

const TIMELINE = ['DIAJUKAN', 'DISEPAKATI', 'SERAH', 'BERLANGSUNG', 'SELESAI'] as const;

function timelineIndex(d: Deal): number {
  if (d.status === 'SELESAI') return 4;
  if (d.status === 'BERLANGSUNG') return 3;
  const serah = d.handovers.find((h) => h.kind === 'SERAH');
  if (d.status === 'DISEPAKATI' && serah?.confirmedByOwnerAt && serah?.confirmedByRequesterAt) return 3;
  if (d.status === 'DISEPAKATI') return 2;
  return d.status === 'BATAL' ? 0 : 1;
}

export default function KesepakatanPage() {
  const { request } = useAuthApi();
  const params = useParams();
  const router = useRouter();
  const id = params.id as string;

  const [d, setD] = useState<Deal | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  // revisi
  const [showRevise, setShowRevise] = useState(false);
  const [revPrice, setRevPrice] = useState('');
  const [revDue, setRevDue] = useState('');
  // thanks
  const [thanksText, setThanksText] = useState('');
  const [showThanks, setShowThanks] = useState(false);
  // musyawarah
  const [showEscalate, setShowEscalate] = useState(false);
  const [mediation, setMediation] = useState<{ id: string; status: string; resolution?: string; notes: Array<{ byId: string; at: string; text: string }> } | null>(null);
  const [medNote, setMedNote] = useState('');
  const [hoFiles, setHoFiles] = useState<File[]>([]);
  const [mediatorId, setMediatorId] = useState('');
  const [escalateNote, setEscalateNote] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await request<Deal & { mediation?: { id: string; status: string; resolution?: string; notes: Array<{ byId: string; at: string; text: string }> } | null }>(`/market/deals/${id}`);
      setD(res);
      if (res.mediation) setMediation(res.mediation);
    } catch {
      // mungkin saya penengah yang ditunjuk — coba jalur mediator
      try {
        const m = await request<Deal & { mediation?: { id: string; status: string; notes: Array<{ byId: string; at: string; text: string }>; resolution?: string } }>(`/market/deals/${id}/as-mediator`);
        setD(m as Deal);
        setMediation(m.mediation ?? null);
      } catch (e) {
        setError((e as Error).message);
      }
    } finally {
      setLoading(false);
    }
  }, [request, id]);

  useEffect(() => { load(); }, [load]);

  const act = async (action: string, confirmText?: string) => {
    if (confirmText && !window.confirm(confirmText)) return;
    setBusy(true);
    setError('');
    try {
      await request(`/market/deals/${id}/${action}`, { method: 'POST', body: JSON.stringify({}) });
      setMsg('Berhasil.');
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const confirmHandover = async (kind: 'SERAH' | 'KEMBALI') => {
    setBusy(true);
    setError('');
    try {
      // MK-07 — foto kondisi: unggah dulu (EXIF dihapus server), lalu sertakan di konfirmasi
      const photoUrls: string[] = [];
      if (hoFiles.length) {
        const fd = new FormData();
        hoFiles.slice(0, 3).forEach((f) => fd.append('files', f));
        const up = await request<{ urls: string[] }>(`/market/deals/${id}/handover-photos`, { method: 'POST', body: fd });
        photoUrls.push(...up.urls);
      }
      const res = await request<{ dealStatus: string; menungguPihakLain: boolean }>(
        `/market/deals/${id}/handover/${kind}`,
        { method: 'POST', body: JSON.stringify({ photos: photoUrls }) },
      );
      setHoFiles([]);
      setMsg(res.menungguPihakLain
        ? 'Konfirmasi Anda tercatat — menunggu konfirmasi pihak lawan.'
        : 'Serah-terima lengkap dikonfirmasi kedua pihak.');
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const proposeRevision = async () => {
    setBusy(true);
    setError('');
    try {
      await request(`/market/deals/${id}/revisions`, {
        method: 'POST',
        body: JSON.stringify({
          ...(revPrice && { agreedPrice: parseFloat(revPrice) }),
          ...(revDue && { dueAt: revDue }),
        }),
      });
      setMsg('Revisi diusulkan — menunggu persetujuan pihak lawan.');
      setShowRevise(false);
      setRevPrice('');
      setRevDue('');
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const openMediation = async () => {
    setBusy(true);
    setError('');
    try {
      await request(`/market/deals/${id}/mediation`, {
        method: 'POST',
        body: JSON.stringify({ mediatorId: mediatorId.trim(), ...(escalateNote.trim() && { note: escalateNote.trim() }) }),
      });
      setMsg('Musyawarah dibuka — penengah telah dikabari.');
      setShowEscalate(false);
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const addMedNote = async () => {
    setBusy(true);
    try {
      await request(`/market/deals/${id}/mediation/notes`, { method: 'POST', body: JSON.stringify({ text: medNote }) });
      setMedNote('');
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const closeMediation = async (outcome: 'SELESAI' | 'DIADMIN') => {
    const resolution = window.prompt(outcome === 'SELESAI'
      ? 'Tuliskan hasil kesepakatan musyawarah (wajib — ini dokumen pertanggungjawaban):'
      : 'Tuliskan ringkasan mengapa musyawarah tidak mencapai sepakat:');
    if (!resolution?.trim()) return;
    setBusy(true);
    try {
      await request(`/market/deals/${id}/mediation/close`, { method: 'POST', body: JSON.stringify({ outcome, resolution: resolution.trim() }) });
      setMsg(outcome === 'SELESAI' ? 'Musyawarah selesai dengan kesepakatan bersama.' : 'Diteruskan ke admin Digsan.');
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const sendThanks = async () => {
    setBusy(true);
    try {
      await request(`/market/deals/${id}/thanks`, {
        method: 'POST',
        body: JSON.stringify({ message: thanksText, isPublic: false }),
      });
      setMsg('Ucapan terima kasih terkirim.');
      setShowThanks(false);
      setThanksText('');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return <div className="flex justify-center py-24"><Loader2 className="w-6 h-6 animate-spin text-slate-400" /></div>;
  }
  if (!d) {
    return (
      <div className="max-w-2xl mx-auto p-6 text-center text-slate-400">
        <p className="text-sm">{error || 'Kesepakatan tidak ditemukan.'}</p>
        <Link href="/market" className="text-teal-600 text-sm underline mt-2 inline-block">Kembali ke Market</Link>
      </div>
    );
  }

  const pendingRev = d.revisions.find((r) => !r.acceptedAt && r.revision === d.revision + 1)
    ?? d.revisions.filter((r) => !r.acceptedAt).pop();
  const myId = d.myRole; // peran saya
  const serah = d.handovers.find((h) => h.kind === 'SERAH');
  const kembali = d.handovers.find((h) => h.kind === 'KEMBALI');
  const iConfirmedSerah = serah ? (myId === 'owner' ? !!serah.confirmedByOwnerAt : !!serah.confirmedByRequesterAt) : false;
  const iConfirmedKembali = kembali ? (myId === 'owner' ? !!kembali.confirmedByOwnerAt : !!kembali.confirmedByRequesterAt) : false;
  const step = timelineIndex(d);
  const hasReturn = d.listing.mode === 'SEWA' || d.listing.mode === 'PINJAM';
  const tl = hasReturn ? TIMELINE : TIMELINE.filter((t) => t !== 'BERLANGSUNG');
  const tlLabels: Record<string, string> = {
    DIAJUKAN: 'Diajukan', DISEPAKATI: 'Disepakati', SERAH: 'Serah-terima',
    BERLANGSUNG: 'Berlangsung', SELESAI: 'Selesai',
  };

  // Peran pembayaran: penerima = paymentReceiverId; mode CARI membalik arah.
  // myRole owner/requester dibandingkan lewat paymentReceiverId vs otherParty.
  function isReceiverOf(dd: Deal): boolean {
    if (!dd.paymentReceiverId || !dd.otherParty) return false;
    // bila receiver BUKAN pihak lawan, berarti receiver adalah saya
    return dd.paymentReceiverId !== dd.otherParty.id;
  }
  function isPayerOf(dd: Deal): boolean {
    if (!dd.paymentReceiverId || !dd.otherParty) return false;
    return dd.paymentReceiverId === dd.otherParty.id;
  }

  return (
    <div className="max-w-2xl mx-auto p-4 md:p-6 space-y-5">
      <button onClick={() => router.push('/market')} className="flex items-center gap-1 text-sm text-slate-500 hover:text-slate-700">
        <ChevronLeft className="w-4 h-4" /> Kesepakatan
      </button>

      {msg && <p className="text-sm text-emerald-700 bg-emerald-50 dark:bg-emerald-500/10 rounded-lg px-3 py-2">{msg}</p>}
      {error && <p className="text-sm text-rose-600 bg-rose-50 dark:bg-rose-500/10 rounded-lg px-3 py-2">{error}</p>}

      {/* kepala */}
      <div className="flex items-start gap-3">
        <div className="w-16 h-16 rounded-xl bg-slate-100 dark:bg-slate-800 overflow-hidden flex items-center justify-center shrink-0">
          {d.listing.photos?.[0]?.url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={d.listing.photos[0].url} alt="" className="w-full h-full object-cover" />
          ) : (
            <Package className="w-6 h-6 text-slate-400" />
          )}
        </div>
        <div className="flex-1 min-w-0">
          <Link href={`/market/tawaran/${d.listing.id}`} className="font-bold hover:underline leading-snug block">
            {d.listing.title}
          </Link>
          <p className="text-xs text-slate-400 mt-0.5">
            {MODE_LABELS[d.listing.mode as keyof typeof MODE_LABELS]}
            {d.agreedPrice ? ` · ${formatRupiah(d.agreedPrice)}` : ''}
            {d.serialNo ? ` · ${d.serialNo}` : ''}
          </p>
        </div>
        <span className={`text-[11px] px-2 py-1 rounded border shrink-0 ${DEAL_STATUS_COLORS[d.status] ?? ''}`}>
          {DEAL_STATUS_LABELS[d.status] ?? d.status}
        </span>
      </div>

      {/* pihak lawan */}
      {d.otherParty && (
        <div className="flex items-center gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-700">
          <div className="w-9 h-9 rounded-full bg-slate-200 dark:bg-slate-700 flex items-center justify-center shrink-0">
            <span className="text-sm font-bold text-slate-500">{d.otherParty.name.charAt(0)}</span>
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium truncate">{d.otherParty.name}</p>
            {d.relationLabel && (
              <p className="text-xs text-teal-700 dark:text-teal-300 flex items-center gap-1">
                <HeartHandshake className="w-3 h-3" /> {d.relationLabel} Anda
              </p>
            )}
          </div>
          {d.otherParty.phone ? (
            <a href={`tel:${d.otherParty.phone}`} className="flex items-center gap-1 text-xs text-teal-600 font-medium">
              <Phone className="w-3.5 h-3.5" /> {d.otherParty.phone}
            </a>
          ) : (
            <span className="text-[11px] text-slate-400 flex items-center gap-1">
              <Phone className="w-3 h-3" /> terbuka setelah disepakati
            </span>
          )}
        </div>
      )}

      {/* linimasa */}
      {!['BATAL', 'MUSYAWARAH', 'DIADMIN'].includes(d.status) && (
        <div className="flex items-center">
          {tl.map((t, i) => {
            const activeIdx = hasReturn ? step : (step >= 4 ? 3 : step >= 3 ? 2 : step);
            const done = i < activeIdx || (t === 'SELESAI' && d.status === 'SELESAI');
            const current = i === activeIdx && d.status !== 'SELESAI';
            return (
              <div key={t} className="flex items-center flex-1 last:flex-none">
                <div className="flex flex-col items-center">
                  <div className={`w-6 h-6 rounded-full flex items-center justify-center ${
                    done ? 'bg-teal-600 text-white' :
                    current ? 'border-2 border-teal-600 text-teal-600' :
                    'bg-slate-100 dark:bg-slate-800 text-slate-300'
                  }`}>
                    {done ? <Check className="w-3.5 h-3.5" /> : <Clock className="w-3 h-3" />}
                  </div>
                  <span className={`text-[10px] mt-1 whitespace-nowrap ${done || current ? 'text-slate-700 dark:text-slate-200 font-medium' : 'text-slate-400'}`}>
                    {tlLabels[t]}
                  </span>
                </div>
                {i < tl.length - 1 && <div className={`flex-1 h-0.5 mx-1 mb-4 ${i < activeIdx ? 'bg-teal-600' : 'bg-slate-200 dark:bg-slate-700'}`} />}
              </div>
            );
          })}
        </div>
      )}

      {d.status === 'MUSYAWARAH' && (
        <div className="p-3 rounded-xl bg-orange-50 dark:bg-orange-500/10 border border-orange-200 dark:border-orange-500/20 text-sm text-orange-800 dark:text-orange-200 flex gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          Kesepakatan ini sedang dalam musyawarah keluarga. Hubungi penengah atau tetua keluarga
          untuk bermusyawarah — bila tidak selesai, admin Digsan dapat dilibatkan.
        </div>
      )}

      {(d.status === 'MUSYAWARAH' || mediation) && mediation && (
        <div className="p-3 rounded-xl border border-orange-200 dark:border-orange-500/20 space-y-2">
          <p className="text-sm font-medium">Catatan musyawarah <span className="text-xs font-normal text-slate-400">(append-only — tidak dapat disunting)</span></p>
          {mediation.resolution && (
            <p className="text-xs p-2 rounded bg-emerald-50 dark:bg-emerald-500/10 text-emerald-800 dark:text-emerald-200">
              Hasil: {mediation.resolution}
            </p>
          )}
          <div className="space-y-1.5 max-h-48 overflow-y-auto">
            {(mediation.notes ?? []).length === 0 && <p className="text-xs text-slate-400">Belum ada catatan.</p>}
            {(mediation.notes ?? []).map((n, i) => (
              <p key={i} className="text-xs text-slate-600 dark:text-slate-300 border-l-2 border-orange-300 pl-2">
                {n.text}
                <span className="block text-[10px] text-slate-400">{new Date(n.at).toLocaleString('id-ID')}</span>
              </p>
            ))}
          </div>
          {mediation.status === 'BERJALAN' && (
            <div className="flex gap-2 pt-1">
              <input
                value={medNote} onChange={(e) => setMedNote(e.target.value)}
                placeholder="Tambah catatan musyawarah…"
                className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              />
              <button onClick={addMedNote} disabled={busy || !medNote.trim()} className="px-3 py-1.5 rounded-lg bg-orange-600 text-white text-xs font-medium disabled:opacity-40">
                Catat
              </button>
            </div>
          )}
          {mediation.status === 'BERJALAN' && d.myRole === ('mediator' as never) && (
            <div className="flex gap-2 pt-1 border-t border-orange-200 dark:border-orange-500/20">
              <button onClick={() => closeMediation('SELESAI')} disabled={busy} className="flex-1 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-medium disabled:opacity-40">
                Tutup: tercapai sepakat
              </button>
              <button onClick={() => closeMediation('DIADMIN')} disabled={busy} className="flex-1 px-3 py-1.5 rounded-lg border border-rose-300 text-rose-600 text-xs font-medium disabled:opacity-40">
                Eskalasi ke admin
              </button>
            </div>
          )}
        </div>
      )}

      {/* revisi tertunda */}
      {pendingRev && (
        <div className="p-3 rounded-xl border border-amber-200 dark:border-amber-500/20 bg-amber-50 dark:bg-amber-500/10 space-y-2">
          <p className="text-sm font-medium text-amber-800 dark:text-amber-200">
            Revisi #{pendingRev.revision} menunggu persetujuan
          </p>
          <p className="text-xs text-amber-700 dark:text-amber-300">
            {pendingRev.terms?.agreedPrice ? `Nilai: ${formatRupiah(pendingRev.terms.agreedPrice)}` : ''}
            {pendingRev.terms?.dueAt ? ` · Tempo: ${new Date(pendingRev.terms.dueAt).toLocaleDateString('id-ID')}` : ''}
          </p>
          <p className="text-[11px] text-amber-600">
            {pendingRev.proposedById === d.otherParty?.id
              ? 'Diusulkan pihak lawan — Anda yang menyetujui.'
              : 'Anda yang mengusulkan — menunggu pihak lawan.'}
          </p>
          {pendingRev.proposedById === d.otherParty?.id && (
            <button
              onClick={() => act('revisions/accept')}
              disabled={busy}
              className="px-4 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-medium"
            >
              Setujui revisi
            </button>
          )}
        </div>
      )}

      {/* aksi utama per status */}
      <div className="space-y-2">
        {d.status === 'DIAJUKAN' && d.myRole === 'owner' && (
          <div className="flex gap-2">
            <button
              onClick={() => act('accept')}
              disabled={busy || !!pendingRev}
              className="flex-1 px-4 py-2.5 rounded-xl bg-teal-600 text-white text-sm font-medium disabled:opacity-40"
            >
              Setujui pengajuan
            </button>
            <button
              onClick={() => act('reject', 'Tolak pengajuan ini?')}
              disabled={busy}
              className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-sm"
            >
              Tolak
            </button>
          </div>
        )}
        {d.status === 'DIAJUKAN' && d.myRole === 'requester' && (
          <p className="text-xs text-slate-400 text-center">Menunggu persetujuan pemilik tawaran…</p>
        )}

        {d.paymentRequired && !['DIAJUKAN', 'BATAL'].includes(d.status) && (
          <MarketPaymentSection
            dealId={d.id}
            payment={d.payment ?? null}
            paymentMethods={d.paymentMethods ?? []}
            isPayer={isPayerOf(d)}
            isReceiver={isReceiverOf(d)}
            agreedPrice={d.agreedPrice}
            onChanged={load}
          />
        )}

        {d.status === 'DISEPAKATI' && (
          <div className="space-y-2">
            <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 space-y-2">
              <p className="text-sm font-medium">Serah-terima barang</p>
              <div className="flex items-center gap-3 text-xs">
                <span className={serah?.confirmedByOwnerAt ? 'text-emerald-600' : 'text-slate-400'}>
                  {serah?.confirmedByOwnerAt ? '✓' : '○'} Pemilik
                </span>
                <span className={serah?.confirmedByRequesterAt ? 'text-emerald-600' : 'text-slate-400'}>
                  {serah?.confirmedByRequesterAt ? '✓' : '○'} Penawar
                </span>
              </div>
              {!iConfirmedSerah ? (
                <div className="space-y-2">
                  <label className="block text-[11px] text-slate-400">
                    Foto kondisi (opsional, maks 3){' '}
                    <input
                      type="file" accept="image/*" multiple className="text-[11px]"
                      onChange={(e) => setHoFiles(Array.from(e.target.files ?? []).slice(0, 3))}
                    />
                  </label>
                  <button
                    onClick={() => confirmHandover('SERAH')}
                    disabled={busy}
                    className="w-full px-4 py-2.5 rounded-xl bg-teal-600 text-white text-sm font-medium disabled:opacity-40"
                  >
                    Konfirmasi barang sudah diserahkan/diterima
                  </button>
                </div>
              ) : (
                <p className="text-xs text-slate-400">Konfirmasi Anda tercatat — menunggu pihak lawan.</p>
              )}
            </div>
            <button
              onClick={() => setShowEscalate(true)}
              disabled={busy}
              className="w-full px-4 py-2 rounded-xl border border-orange-200 text-orange-600 text-sm"
            >
              Ada masalah — ajak bermusyawarah
            </button>
            <div className="flex gap-2">
              <button
                onClick={() => setShowRevise(true)}
                className="flex-1 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm"
              >
                Usulkan revisi
              </button>
              <button
                onClick={() => act('cancel', 'Batalkan kesepakatan ini? Sebaiknya bicarakan dulu dengan pihak lawan.')}
                disabled={busy}
                className="px-4 py-2 rounded-xl border border-rose-200 text-rose-600 text-sm"
              >
                Batalkan
              </button>
            </div>
          </div>
        )}

        {d.status === 'BERLANGSUNG' && (
          <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 space-y-2">
            <p className="text-sm font-medium">Pengembalian</p>
            {d.dueAt && (
              <p className="text-xs text-slate-500">
                Jatuh tempo: {new Date(d.dueAt).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}
              </p>
            )}
            <div className="flex items-center gap-3 text-xs">
              <span className={kembali?.confirmedByOwnerAt ? 'text-emerald-600' : 'text-slate-400'}>
                {kembali?.confirmedByOwnerAt ? '✓' : '○'} Pemilik
              </span>
              <span className={kembali?.confirmedByRequesterAt ? 'text-emerald-600' : 'text-slate-400'}>
                {kembali?.confirmedByRequesterAt ? '✓' : '○'} Penawar
              </span>
            </div>
            {!iConfirmedKembali ? (
              <div className="space-y-2">
                <label className="block text-[11px] text-slate-400">
                  Foto kondisi pengembalian (maks 3){' '}
                  <input
                    type="file" accept="image/*" multiple className="text-[11px]"
                    onChange={(e) => setHoFiles(Array.from(e.target.files ?? []).slice(0, 3))}
                  />
                </label>
                <button
                  onClick={() => confirmHandover('KEMBALI')}
                  disabled={busy}
                  className="w-full px-4 py-2.5 rounded-xl bg-teal-600 text-white text-sm font-medium disabled:opacity-40"
                >
                  Konfirmasi barang sudah dikembalikan/diterima kembali
                </button>
              </div>
            ) : (
              <p className="text-xs text-slate-400">Konfirmasi Anda tercatat — menunggu pihak lawan.</p>
            )}
            <button
              onClick={() => setShowEscalate(true)}
              disabled={busy}
              className="w-full px-4 py-2 rounded-xl border border-orange-200 text-orange-600 text-sm"
            >
              Ada masalah — ajak bermusyawarah
            </button>
          </div>
        )}

        {d.status === 'SELESAI' && (
          <div className="space-y-2">
            <button
              onClick={() => setShowThanks(true)}
              className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-teal-200 dark:border-teal-500/20 text-teal-700 dark:text-teal-300 text-sm font-medium"
            >
              <Handshake className="w-4 h-4" /> Kirim ucapan terima kasih
            </button>
          </div>
        )}
      </div>

      {/* bukti kesepakatan */}
      {d.serialNo && (
        <BuktiCard id={id} request={request} />
      )}

      {/* dialog revisi */}
      {showRevise && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-end md:items-center justify-center p-4" onClick={() => setShowRevise(false)}>
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-800 p-5 space-y-4 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-bold">Usulkan revisi syarat</h3>
            <p className="text-xs text-slate-500">Revisi berlaku setelah disetujui pihak lawan — bukan sekadar pesan chat.</p>
            <div>
              <label className="text-sm font-medium">Nilai baru (kosongkan bila tetap)</label>
              <input
                value={revPrice}
                onChange={(e) => setRevPrice(e.target.value.replace(/[^0-9]/g, ''))}
                inputMode="numeric"
                placeholder={d.agreedPrice ? formatRupiah(d.agreedPrice) : 'mis. 100000'}
                className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
              />
            </div>
            {hasReturn && (
              <div>
                <label className="text-sm font-medium">Tanggal kembali baru</label>
                <input
                  type="date" value={revDue} onChange={(e) => setRevDue(e.target.value)}
                  className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
                />
              </div>
            )}
            <div className="flex gap-2">
              <button onClick={() => setShowRevise(false)} className="flex-1 px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm">Batal</button>
              <button
                onClick={proposeRevision}
                disabled={busy || (!revPrice && !revDue)}
                className="flex-1 px-4 py-2 rounded-lg bg-teal-600 text-white text-sm font-medium disabled:opacity-40"
              >
                Usulkan
              </button>
            </div>
          </div>
        </div>
      )}

      {/* dialog buka musyawarah */}
      {showEscalate && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-end md:items-center justify-center p-4" onClick={() => setShowEscalate(false)}>
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-800 p-5 space-y-4 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-bold">Ajak bermusyawarah</h3>
            <p className="text-xs text-slate-500 leading-relaxed">
              Jalan keluarga: pilih penengah yang dipercaya kedua pihak — tetua, steward, atau kerabat
              yang dihormati. Mereka akan membaca kesepakatan ini dan membantu mencari sepakat.
              Penengah tidak boleh salah satu pihak.
            </p>
            <div>
              <label className="text-sm font-medium">ID anggota penengah</label>
              <input
                value={mediatorId} onChange={(e) => setMediatorId(e.target.value)}
                placeholder="ID pengguna penengah"
                className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
              />
              <p className="text-[11px] text-slate-400 mt-0.5">Salin ID dari halaman profil tetua/kerabat yang Anda berdua hormati.</p>
            </div>
            <div>
              <label className="text-sm font-medium">Ceritakan masalahnya (opsional)</label>
              <textarea
                value={escalateNote} onChange={(e) => setEscalateNote(e.target.value)}
                rows={2}
                placeholder="mis. barang dikembalikan dengan kerusakan…"
                className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
              />
            </div>
            <div className="flex gap-2">
              <button onClick={() => setShowEscalate(false)} className="flex-1 px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm">Batal</button>
              <button
                onClick={openMediation}
                disabled={busy || !mediatorId.trim()}
                className="flex-1 px-4 py-2 rounded-lg bg-orange-600 text-white text-sm font-medium disabled:opacity-40"
              >
                Buka musyawarah
              </button>
            </div>
          </div>
        </div>
      )}

      {/* dialog thanks */}
      {showThanks && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-end md:items-center justify-center p-4" onClick={() => setShowThanks(false)}>
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-800 p-5 space-y-4 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-bold">Ucapan terima kasih</h3>
            <p className="text-xs text-slate-500">
              Tidak ada bintang 1–5 antarsaudara — yang ada ucapan tulus. Ini reputasi yang santun.
            </p>
            <textarea
              value={thanksText}
              onChange={(e) => setThanksText(e.target.value)}
              rows={3}
              placeholder="mis. Terima kasih, barangnya terawat sekali…"
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
            />
            <div className="flex gap-2">
              <button onClick={() => setShowThanks(false)} className="flex-1 px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm">Batal</button>
              <button
                onClick={sendThanks}
                disabled={busy || thanksText.trim().length < 3}
                className="flex-1 px-4 py-2 rounded-lg bg-teal-600 text-white text-sm font-medium disabled:opacity-40"
              >
                Kirim
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** MK-06 — kartu bukti kesepakatan bernomor unik. */
function BuktiCard({ id, request }: { id: string; request: <T>(p: string, o?: RequestInit) => Promise<T> }) {
  const [open, setOpen] = useState(false);
  const [cert, setCert] = useState<any>(null);
  const loadCert = async () => {
    if (!open && !cert) {
      setCert(await request(`/market/deals/${id}/certificate`));
    }
    setOpen(!open);
  };
  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
      <button onClick={loadCert} className="w-full flex items-center gap-2 p-3 text-sm font-medium hover:bg-slate-50 dark:hover:bg-slate-800">
        <FileText className="w-4 h-4 text-slate-400" />
        Bukti kesepakatan
        <span className="text-xs text-slate-400 ml-auto">{open ? 'tutup' : 'lihat'}</span>
      </button>
      {open && cert && (
        <div className="p-4 border-t border-slate-200 dark:border-slate-700 space-y-2 text-sm bg-slate-50/50 dark:bg-slate-800/50">
          <div className="text-center pb-2 border-b border-dashed border-slate-300 dark:border-slate-600">
            <p className="font-bold">Bukti Kesepakatan Digsan Market</p>
            <p className="text-xs text-slate-400 font-mono">{cert.serialNo}</p>
          </div>
          <div className="grid grid-cols-2 gap-y-1.5 text-xs">
            <span className="text-slate-400">Barang/objek</span><span className="font-medium">{cert.tawaran.judul}</span>
            <span className="text-slate-400">Pemilik</span><span>{cert.pihakPemilik}</span>
            <span className="text-slate-400">Penawar</span><span>{cert.pihakPenawar}</span>
            {cert.nilaiDisepakati && (
              <>
                <span className="text-slate-400">Nilai disepakati</span>
                <span className="font-medium">{formatRupiah(cert.nilaiDisepakati)}</span>
              </>
            )}
            {cert.tempoPada && (
              <>
                <span className="text-slate-400">Jatuh tempo</span>
                <span>{new Date(cert.tempoPada).toLocaleDateString('id-ID')}</span>
              </>
            )}
            <span className="text-slate-400">Status</span><span>{DEAL_STATUS_LABELS[cert.status]}</span>
          </div>
          {cert.riwayatSerahTerima.length > 0 && (
            <div className="pt-2 border-t border-dashed border-slate-300 dark:border-slate-600">
              <p className="text-xs font-medium mb-1">Riwayat serah-terima</p>
              {cert.riwayatSerahTerima.map((h: any, i: number) => (
                <p key={i} className="text-xs text-slate-500">
                  {h.jenis === 'SERAH' ? 'Penyerahan' : 'Pengembalian'}:
                  pemilik {h.konfirmasiPemilik ? '✓' : '—'} · penawar {h.konfirmasiPenawar ? '✓' : '—'}
                </p>
              ))}
            </div>
          )}
          <p className="text-[10px] text-slate-400 leading-relaxed pt-2 border-t border-dashed border-slate-300 dark:border-slate-600">
            {cert.catatan}
          </p>
        </div>
      )}
    </div>
  );
}
