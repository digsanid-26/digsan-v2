'use client';

/**
 * MK-05 — Detail tawaran. Menampilkan LABEL HUBUNGAN kekerabatan ke pemilik
 * ("sepupu dari pihak ayah") — pembeda ruh Market dari marketplace umum.
 * Dari sini penawar mengajukan kesepakatan.
 */
import { useCallback, useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useAuthApi } from '@/lib/hooks';
import { MarketReportButton } from '@/components/market-report-button';
import {
  ChevronLeft, Loader2, MapPin, Package, Handshake, HeartHandshake,
  ChevronRight as ChevronRIcon,
} from 'lucide-react';
import {
  MODE_LABELS, CIRCLE_LABELS_UI, priceLabel, formatRupiah, type ListingCard,
} from '@/lib/market';

type Detail = ListingCard & {
  owner: { id: string; name: string; avatar: string | null };
  objectKind: string;
  deposit: string | null;
};

export default function TawaranDetailPage() {
  const { request } = useAuthApi();
  const params = useParams();
  const router = useRouter();
  const id = params.id as string;

  const [l, setL] = useState<Detail | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [photoIdx, setPhotoIdx] = useState(0);

  // ajukan kesepakatan
  const [showPropose, setShowPropose] = useState(false);
  const [offeredPrice, setOfferedPrice] = useState('');
  const [myActiveListings, setMyActiveListings] = useState<Array<{ id: string; title: string }>>([]);
  const [swapListingId, setSwapListingId] = useState('');
  const [rep, setRep] = useState<{ kesepakatanSelesai: number; tepatWaktu: number; ucapanTerimaKasih: number } | null>(null);
  const [startAt, setStartAt] = useState('');
  const [dueAt, setDueAt] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  const load = useCallback(async () => {
    try {
      setL(await request<Detail>(`/market/listings/${id}`));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [request, id]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!l) return;
    request<{ kesepakatanSelesai: number; tepatWaktu: number; ucapanTerimaKasih: number }>(`/market/users/${l.owner.id}/reputation`)
      .then(setRep).catch(() => {});
    if (l.mode === 'TUKAR' && !l.isOwner) {
      request<Array<{ id: string; title: string; status: string }>>('/market/listings/mine')
        .then((rows) => setMyActiveListings(rows.filter((x) => x.status === 'AKTIF').map((x) => ({ id: x.id, title: x.title }))))
        .catch(() => {});
    }
  }, [l, request]);

  const propose = async () => {
    setBusy(true);
    setError('');
    try {
      await request(`/market/listings/${id}/deals`, {
        method: 'POST',
        body: JSON.stringify({
          ...(offeredPrice && { offeredPrice: parseFloat(offeredPrice) }),
          ...(startAt && { startAt }),
          ...(dueAt && { dueAt }),
          ...(swapListingId && { swapListingId }),
        }),
      });
      setMsg('Pengajuan terkirim — menunggu persetujuan pemilik.');
      setShowPropose(false);
      router.push('/market');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return <div className="flex justify-center py-24"><Loader2 className="w-6 h-6 animate-spin text-slate-400" /></div>;
  }
  if (!l) {
    return (
      <div className="max-w-2xl mx-auto p-6 text-center text-slate-400">
        <Package className="w-10 h-10 mx-auto mb-2 opacity-50" />
        <p className="text-sm">{error || 'Tawaran tidak ditemukan atau berada di luar lingkaran Anda.'}</p>
      </div>
    );
  }

  const needsDates = l.mode === 'SEWA' || l.mode === 'PINJAM';

  return (
    <div className="max-w-3xl mx-auto p-4 md:p-6 space-y-5">
      <button onClick={() => router.back()} className="flex items-center gap-1 text-sm text-slate-500 hover:text-slate-700">
        <ChevronLeft className="w-4 h-4" /> Kembali
      </button>

      {msg && <p className="text-sm text-emerald-700 bg-emerald-50 dark:bg-emerald-500/10 rounded-lg px-3 py-2">{msg}</p>}
      {error && <p className="text-sm text-rose-600 bg-rose-50 dark:bg-rose-500/10 rounded-lg px-3 py-2">{error}</p>}

      <div className="grid md:grid-cols-2 gap-5">
        {/* foto */}
        <div>
          <div className="aspect-square rounded-xl bg-slate-100 dark:bg-slate-800 overflow-hidden flex items-center justify-center relative">
            {l.photos.length > 0 ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={l.photos[photoIdx]?.url} alt={l.title} className="w-full h-full object-cover" />
            ) : (
              <Package className="w-16 h-16 text-slate-300 dark:text-slate-600" />
            )}
            {l.photos.length > 1 && (
              <div className="absolute bottom-2 right-2 flex gap-1">
                <button
                  onClick={() => setPhotoIdx((i) => (i - 1 + l.photos.length) % l.photos.length)}
                  className="w-7 h-7 rounded-full bg-black/50 text-white flex items-center justify-center"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  onClick={() => setPhotoIdx((i) => (i + 1) % l.photos.length)}
                  className="w-7 h-7 rounded-full bg-black/50 text-white flex items-center justify-center"
                >
                  <ChevronRIcon className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>
          {l.photos.length > 1 && (
            <div className="flex gap-1.5 mt-2">
              {l.photos.map((p, i) => (
                <button
                  key={p.id}
                  onClick={() => setPhotoIdx(i)}
                  className={`w-14 h-14 rounded-lg overflow-hidden border-2 ${i === photoIdx ? 'border-teal-600' : 'border-transparent'}`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.url} alt="" className="w-full h-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* info */}
        <div className="space-y-4">
          <div>
            <div className="flex items-center gap-2 mb-1.5">
              <span className="text-[11px] px-1.5 py-0.5 rounded border bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-500/10 dark:text-teal-300 dark:border-teal-500/20">
                {MODE_LABELS[l.mode]}
              </span>
              {l.category && <span className="text-[11px] text-slate-400">{l.category.name}</span>}
              {l.condition && <span className="text-[11px] text-slate-400">· {l.condition}</span>}
            </div>
            <h1 className="text-xl font-bold leading-snug">{l.title}</h1>
            <p className="text-lg font-bold text-teal-700 dark:text-teal-300 mt-1">{priceLabel(l)}</p>
            {l.deposit && parseFloat(l.deposit) > 0 && (
              <p className="text-xs text-slate-500">Jaminan: {formatRupiah(l.deposit)}</p>
            )}
          </div>

          {/* pemilik + LABEL HUBUNGAN — ruh Market */}
          <div className="flex items-center gap-3 p-3 rounded-xl border border-teal-200 dark:border-teal-500/20 bg-teal-50/50 dark:bg-teal-500/5">
            <div className="w-10 h-10 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden flex items-center justify-center shrink-0">
              {l.owner.avatar ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={l.owner.avatar} alt="" className="w-full h-full object-cover" />
              ) : (
                <span className="text-sm font-bold text-slate-500">{l.owner.name.charAt(0)}</span>
              )}
            </div>
            <div className="min-w-0">
              <p className="text-sm font-medium truncate">{l.isOwner ? 'Tawaran Anda sendiri' : l.owner.name}</p>
              {l.relationLabel && !l.isOwner && (
                <p className="text-xs text-teal-700 dark:text-teal-300 font-medium flex items-center gap-1">
                  <HeartHandshake className="w-3.5 h-3.5" />
                  {l.relationLabel} Anda
                </p>
              )}
              {!l.relationLabel && !l.isOwner && (
                <p className="text-xs text-slate-400">Sesama anggota Digsan</p>
              )}
              {rep && rep.kesepakatanSelesai > 0 && (
                <p className="text-[11px] text-slate-400 mt-0.5">
                  {rep.kesepakatanSelesai} kesepakatan selesai · {rep.tepatWaktu} tepat waktu
                  {rep.ucapanTerimaKasih > 0 ? ` · ${rep.ucapanTerimaKasih} ucapan terima kasih` : ''}
                </p>
              )}
            </div>
          </div>

          {l.district && (
            <p className="text-xs text-slate-500 flex items-center gap-1">
              <MapPin className="w-3.5 h-3.5" /> Kecamatan {l.district}
              <span className="text-slate-400">· lokasi persis dibuka setelah sepakat</span>
            </p>
          )}
          <p className="text-xs text-slate-400">Terlihat oleh: {CIRCLE_LABELS_UI[l.circle]}</p>

          {(l.mode === 'CARI' || l.objectKind === 'TENAGA') && (
            <div className="text-xs text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-500/10 rounded-lg px-3 py-2 space-y-1.5">
              <p>
                Bantuan tenaga berbayar punya rumah sendiri di{' '}
                <a href="/kerja" className="font-medium underline">Digsan Kerja</a>{' '}
                — lengkap dengan jadwal, pembayaran, dan ulasan.
              </p>
              {l.isOwner && l.objectKind === 'TENAGA' && (
                <a
                  href={`/kerja/register?dari=market&judul=${encodeURIComponent(l.title)}&deskripsi=${encodeURIComponent(l.description ?? '')}`}
                  className="inline-block font-medium bg-sky-600 text-white rounded-lg px-3 py-1.5 hover:bg-sky-700"
                >
                  Jadikan layanan di Kerja →
                </a>
              )}
            </div>
          )}

          {l.description && (
            <div>
              <h2 className="text-sm font-medium mb-1">Keterangan</h2>
              <p className="text-sm text-slate-600 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">{l.description}</p>
            </div>
          )}

          {/* aksi */}
          {!l.isOwner && l.status === 'AKTIF' && (
            <button
              onClick={() => setShowPropose(true)}
              className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-teal-600 text-white font-medium hover:bg-teal-700"
            >
              <Handshake className="w-4 h-4" />
              {l.mode === 'BERI' ? 'Mau menerima' :
               l.mode === 'PINJAM' ? 'Ajukan peminjaman' :
               l.mode === 'SEWA' ? 'Ajukan sewa' :
               l.mode === 'TUKAR' ? 'Tawarkan barter' :
               l.mode === 'CARI' ? 'Saya punya / bisa membantu' : 'Ajukan pembelian'}
            </button>
          )}
          {l.isOwner && (
            <p className="text-xs text-slate-400 text-center">
              Kelola tawaran Anda dari tab «Tawaran Saya» di beranda Market.
            </p>
          )}
          {!l.isOwner && <MarketReportButton listingId={l.id} />}
        </div>
      </div>

      {/* dialog pengajuan */}
      {showPropose && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-end md:items-center justify-center p-4" onClick={() => setShowPropose(false)}>
          <div
            className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-800 p-5 space-y-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-bold">Ajukan kesepakatan</h3>
            <p className="text-xs text-slate-500 leading-relaxed">
              Pengajuan Anda diteruskan ke pemilik. Nomor HP kedua pihak baru terbuka
              setelah kesepakatan disetujui — negosiasi dan serah-terima tercatat rapi.
            </p>
            {(l.mode === 'JUAL' || l.mode === 'SEWA') && (
              <div>
                <label className="text-sm font-medium">Tawaran harga <span className="text-slate-400 font-normal">(kosongkan = harga pasang)</span></label>
                <input
                  value={offeredPrice}
                  onChange={(e) => setOfferedPrice(e.target.value.replace(/[^0-9]/g, ''))}
                  inputMode="numeric"
                  placeholder={l.price ? formatRupiah(l.price) : 'mis. 120000'}
                  className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
                />
              </div>
            )}
            {needsDates && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-sm font-medium">Mulai</label>
                  <input
                    type="date" value={startAt} onChange={(e) => setStartAt(e.target.value)}
                    className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
                  />
                </div>
                <div>
                  <label className="text-sm font-medium">Kembali</label>
                  <input
                    type="date" value={dueAt} onChange={(e) => setDueAt(e.target.value)}
                    className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
                  />
                </div>
              </div>
            )}
            {l.mode === 'TUKAR' && (
              <div>
                <label className="text-sm font-medium">Tawaran Anda sebagai imbalan *</label>
                {myActiveListings.length === 0 ? (
                  <p className="text-xs text-amber-700 bg-amber-50 dark:bg-amber-500/10 rounded-lg px-3 py-2 mt-1">
                    Anda belum punya tawaran aktif. Pasang dulu barang yang Anda tawarkan untuk barter.
                  </p>
                ) : (
                  <select
                    value={swapListingId}
                    onChange={(e) => setSwapListingId(e.target.value)}
                    className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
                  >
                    <option value="">Pilih tawaran Anda…</option>
                    {myActiveListings.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}
                  </select>
                )}
              </div>
            )}
            <div className="flex gap-2">
              <button
                onClick={() => setShowPropose(false)}
                className="flex-1 px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm"
              >
                Batal
              </button>
              <button
                onClick={propose}
                disabled={busy || (l.mode === 'TUKAR' && !swapListingId)}
                className="flex-1 flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-teal-600 text-white text-sm font-medium disabled:opacity-40"
              >
                {busy && <Loader2 className="w-4 h-4 animate-spin" />} Kirim pengajuan
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
