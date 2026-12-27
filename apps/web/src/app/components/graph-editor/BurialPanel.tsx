'use client';

/**
 * PS-04/05/06 — panel Persemayaman untuk orang wafat di editor graf.
 * Identitas makam, waktu, pin lokasi di peta (PS-06, dimuat dinamis), foto makam
 * dengan kompresi klien (PS-05), dan jalur usulan untuk kerabat berwenang PROPOSAL.
 *
 * Penegasan yang sengaja tertulis di layar: data ini untuk ziarah dan kenangan
 * keluarga — bukan untuk publik luas kecuali keluarga memilihnya lewat visibilitas.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { Camera, Download, MapPin, QrCode, Star, Trash2 } from 'lucide-react';
import { graphApi, type Burial, type BurialEditorData, type BurialPhoto } from '@/lib/tree';

// PS-06 — Leaflet hanya dimuat saat panel ini terbuka, tidak pernah di server.
const BurialMap = dynamic(() => import('./burial-map'), { ssr: false });

const inputCls = 'w-full rounded-lg bg-white/5 border border-white/15 px-3 py-2 text-sm text-white placeholder-white/30 focus:outline-none focus:border-blue-400/60';
const labelCls = 'block text-xs text-white/50 mb-1';

const PLACE_KIND: Record<string, string> = {
  PUBLIC_CEMETERY: 'TPU (pemakaman umum)',
  FAMILY_GRAVE: 'Makam keluarga',
  WAQF_CEMETERY: 'Pemakaman wakaf',
  HEROES_CEMETERY: 'Taman makam pahlawan',
  COLUMBARIUM: 'Kolumbarium',
  SCATTERED: 'Dilarung/ditabur',
  OTHER: 'Lainnya',
};
const PRAYER: Record<string, string> = {
  ISLAM: 'Islam (Al-Fatihah & doa ziarah)',
  KRISTEN: 'Kristen',
  KATOLIK: 'Katolik',
  HINDU: 'Hindu',
  BUDDHA: 'Buddha',
  KONGHUCU: 'Konghucu',
  NONE: 'Tanpa doa',
};
const VIS: Record<string, string> = {
  PUBLIC: 'Publik — peziarah pemindai QR melihat lokasi',
  FAMILY: 'Keluarga — hanya kerabat yang masuk',
  PRIVATE: 'Privat — hanya pengelola',
};
const PHOTO_KIND: Record<string, string> = { GRAVE: 'Makam/kijing', HEADSTONE: 'Nisan (tulisan)', SURROUNDING: 'Lingkungan/gerbang' };

/** Kompresi klien (PS-05): sisi maks. 1600px, JPEG ±80% — lebih kecil, lebih cepat diunggah dari area makam. */
async function compressImage(file: File): Promise<File> {
  const bmp = await createImageBitmap(file).catch(() => null);
  if (!bmp) return file;
  const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  if (scale >= 1 && file.size < 400 * 1024) { bmp.close(); return file; }
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) { bmp.close(); return file; }
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.8));
  if (!blob) return file;
  return new File([blob], file.name.replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' });
}

interface Props {
  personId: string;
  flash: (msg: string) => void;
}

export default function BurialPanel({ personId, flash }: Props) {
  const [data, setData] = useState<BurialEditorData | null>(null);
  const [form, setForm] = useState<Record<string, unknown>>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [photoKind, setPhotoKind] = useState('GRAVE');
  const [photoCaption, setPhotoCaption] = useState('');
  const [qrSize, setQrSize] = useState(5);
  const [qrBusy, setQrBusy] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    try {
      const d = await graphApi.getBurial(personId);
      setData(d);
      const b = d.burial;
      setForm(b ? {
        placeKind: b.placeKind, cemeteryName: b.cemeteryName ?? '', address: b.address ?? '', region: b.region ?? '',
        block: b.block ?? '', plotRow: b.plotRow ?? '', plotNumber: b.plotNumber ?? '', directions: b.directions ?? '',
        latitude: b.latitude != null ? Number(b.latitude) : null, longitude: b.longitude != null ? Number(b.longitude) : null,
        accuracyM: b.accuracyM ?? null, locationVisibility: b.locationVisibility,
        burialDate: b.burialDate ? b.burialDate.slice(0, 10) : '', burialDatePrecision: b.burialDatePrecision,
        showHijri: b.showHijri, epitaph: b.epitaph ?? '', prayerPreset: b.prayerPreset ?? '', showNasab: b.showNasab, allowIndexing: b.allowIndexing,
        haulReminders: b.haulReminders ?? undefined,
      } : {
        placeKind: 'PUBLIC_CEMETERY', locationVisibility: 'PUBLIC', burialDatePrecision: 'EXACT', showHijri: false, showNasab: true, allowIndexing: false,
      });
      setErr('');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Gagal memuat data persemayaman');
    }
  }, [personId]);

  useEffect(() => { void load(); }, [load]);

  if (!data) return <div className="p-4 text-sm text-white/40">{err || 'Memuat…'}</div>;

  const canWrite = data.permission.edit.decision === 'DIRECT';
  const canPropose = data.permission.edit.decision === 'PROPOSAL';
  const readOnly = !canWrite && !canPropose;
  const burial = data.burial;

  const set = (k: string, v: unknown) => setForm((f) => ({ ...f, [k]: v }));

  const save = async () => {
    setBusy(true);
    setErr('');
    try {
      const payload: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(form)) {
        if (v === '' || v === undefined) continue;
        payload[k] = v;
      }
      if (burial) payload.version = burial.version;
      const r = await graphApi.putBurial(personId, payload);
      if (r.proposed) {
        flash('Usulan terkirim — menunggu persetujuan pengelola/kerabat terdekat');
      } else if (r.conflicts && Object.keys(r.conflicts).length) {
        flash(`Tersimpan sebagian — ${Object.keys(r.conflicts).length} isian dibekukan karena berbeda dengan tulisan kerabat lain`);
      } else {
        flash('Data persemayaman tersimpan');
      }
      await load();
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Gagal menyimpan';
      if (msg.includes('muat ulang') || msg.includes('409')) {
        setErr('Data sudah berubah oleh orang lain — data terbaru dimuat ulang, silakan sunting kembali.');
        await load();
      } else {
        setErr(msg);
      }
    } finally {
      setBusy(false);
    }
  };

  const uploadPhoto = async (file: File) => {
    setBusy(true);
    try {
      const compressed = await compressImage(file);
      await graphApi.uploadBurialPhoto(personId, compressed, photoKind, photoCaption || undefined);
      setPhotoCaption('');
      flash('Foto tersimpan');
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Gagal mengunggah foto');
    } finally {
      setBusy(false);
    }
  };

  const photoAction = async (run: () => Promise<unknown>, okMsg: string) => {
    setBusy(true);
    try {
      await run();
      flash(okMsg);
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Gagal');
    } finally {
      setBusy(false);
    }
  };

  const num = (v: unknown) => (v == null ? null : Number(v));
  const lat = num(form.latitude);
  const lng = num(form.longitude);

  return (
    <div className="space-y-4 p-4">
      <p className="text-xs leading-relaxed text-white/45">
        Tempat peristirahatan terakhir untuk ziarah dan kenangan keluarga. Yang melihat lokasi diatur lewat visibilitas di bawah.
      </p>

      {/* ─── identitas makam ─── */}
      <div className="space-y-2">
        <div>
          <label className={labelCls}>Jenis tempat</label>
          <select className={inputCls} value={String(form.placeKind ?? 'PUBLIC_CEMETERY')} disabled={readOnly || busy} onChange={(e) => set('placeKind', e.target.value)}>
            {Object.entries(PLACE_KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </div>
        <div>
          <label className={labelCls}>Nama TPU / kompleks makam</label>
          <input className={inputCls} value={String(form.cemeteryName ?? '')} disabled={readOnly || busy} onChange={(e) => set('cemeteryName', e.target.value)} placeholder="mis. TPU Karet Bivak" maxLength={120} />
        </div>
        <div className="grid grid-cols-3 gap-2">
          <div>
            <label className={labelCls}>Blok</label>
            <input className={inputCls} value={String(form.block ?? '')} disabled={readOnly || busy} onChange={(e) => set('block', e.target.value)} maxLength={30} />
          </div>
          <div>
            <label className={labelCls}>Baris</label>
            <input className={inputCls} value={String(form.plotRow ?? '')} disabled={readOnly || busy} onChange={(e) => set('plotRow', e.target.value)} maxLength={30} />
          </div>
          <div>
            <label className={labelCls}>Nomor petak</label>
            <input className={inputCls} value={String(form.plotNumber ?? '')} disabled={readOnly || busy} onChange={(e) => set('plotNumber', e.target.value)} maxLength={30} />
          </div>
        </div>
        <div>
          <label className={labelCls}>Alamat / wilayah</label>
          <input className={inputCls} value={String(form.address ?? '')} disabled={readOnly || busy} onChange={(e) => set('address', e.target.value)} placeholder="mis. Kec. Menteng, Jakarta Pusat" maxLength={300} />
        </div>
        <div>
          <label className={labelCls}>Petunjuk arah di lokasi</label>
          <textarea className={inputCls} rows={2} value={String(form.directions ?? '')} disabled={readOnly || busy} onChange={(e) => set('directions', e.target.value)} placeholder="mis. masuk gerbang utara, lurus 50 m, sebelah pohon kamboja besar" maxLength={500} />
        </div>
      </div>

      {/* ─── lokasi peta (PS-06) ─── */}
      <div className="space-y-2">
        <div className="flex items-center gap-2 text-xs text-white/50">
          <MapPin size={13} />
          <span>{lat != null && lng != null ? `${lat.toFixed(6)}, ${lng.toFixed(6)}${form.accuracyM ? ` (±${form.accuracyM} m)` : ''}` : readOnly ? 'Lokasi belum dicatat' : 'Ketuk peta untuk menaruh pin — paling akurat bila dicatat di lokasi makam'}</span>
        </div>
        {(!readOnly || (lat != null && lng != null)) && (
          <BurialMap
            lat={lat}
            lng={lng}
            onPick={readOnly ? undefined : (la, ln) => { set('latitude', la); set('longitude', ln); }}
          />
        )}
        {!readOnly && lat != null && lng != null && (
          <button type="button" className="text-xs text-red-300/70 hover:text-red-300" onClick={() => { set('latitude', null); set('longitude', null); set('accuracyM', null); }}>
            Hapus titik lokasi
          </button>
        )}
        <div>
          <label className={labelCls}>Siapa yang melihat lokasi</label>
          <select className={inputCls} value={String(form.locationVisibility ?? 'PUBLIC')} disabled={readOnly || busy} onChange={(e) => set('locationVisibility', e.target.value)}>
            {Object.entries(VIS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </div>
      </div>

      {/* ─── waktu ─── */}
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className={labelCls}>Tanggal pemakaman</label>
          <input type="date" className={inputCls} value={String(form.burialDate ?? '')} disabled={readOnly || busy} onChange={(e) => set('burialDate', e.target.value)} />
        </div>
        <div>
          <label className={labelCls}>Ketepatan tanggal</label>
          <select className={inputCls} value={String(form.burialDatePrecision ?? 'EXACT')} disabled={readOnly || busy} onChange={(e) => set('burialDatePrecision', e.target.value)}>
            <option value="EXACT">Persis</option>
            <option value="MONTH">Bulan &amp; tahun saja</option>
            <option value="YEAR">Tahun saja</option>
            <option value="CIRCA">Kira-kira</option>
            <option value="UNKNOWN">Tidak diketahui</option>
          </select>
        </div>
      </div>
      <label className="flex items-center gap-2 text-xs text-white/60">
        <input type="checkbox" checked={!!form.showHijri} disabled={readOnly || busy} onChange={(e) => set('showHijri', e.target.checked)} />
        Tampilkan tanggal Hijriah di halaman ziarah (±1 hari dari penetapan rukyat)
      </label>

      {/* ─── kenangan ─── */}
      <div className="space-y-2">
        <div>
          <label className={labelCls}>Epitaf / kalimat kenangan</label>
          <textarea className={inputCls} rows={2} value={String(form.epitaph ?? '')} disabled={readOnly || busy} onChange={(e) => set('epitaph', e.target.value)} maxLength={500} />
        </div>
        <div>
          <label className={labelCls}>Doa yang ditampilkan (pilihan keluarga)</label>
          <select className={inputCls} value={String(form.prayerPreset ?? '')} disabled={readOnly || busy} onChange={(e) => set('prayerPreset', e.target.value || null)}>
            <option value="">— Belum dipilih —</option>
            {Object.entries(PRAYER).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </div>
        <label className="flex items-center gap-2 text-xs text-white/60">
          <input type="checkbox" checked={!!form.showNasab} disabled={readOnly || busy} onChange={(e) => set('showNasab', e.target.checked)} />
          Tampilkan nasab bin/binti di halaman ziarah
        </label>
        <div className="rounded-lg border border-white/10 p-3">
          <p className="text-xs font-medium text-white/70">Pengingat peringatan wafat untuk kerabat</p>
          <p className="mt-0.5 text-[11px] leading-snug text-white/40">Tradisi tiap keluarga berbeda — pilih yang sesuai. Dihitung dari tanggal wafat; hanya kerabat yang menerima.</p>
          {(() => {
            const cfg = (form.haulReminders ?? null) as { days?: number[]; annualMasehi?: boolean; annualHijri?: boolean } | null;
            const days = new Set(cfg?.days ?? []);
            const put = (next: { days?: number[]; annualMasehi?: boolean; annualHijri?: boolean }) => {
              const merged = { days: [...days].sort((a, b) => a - b), annualMasehi: cfg?.annualMasehi === true, annualHijri: cfg?.annualHijri === true, ...next };
              const empty = !merged.days.length && !merged.annualMasehi && !merged.annualHijri;
              set('haulReminders', empty ? null : merged);
            };
            const toggleDay = (d: number) => {
              const nd = new Set(days);
              if (nd.has(d)) nd.delete(d); else nd.add(d);
              put({ days: [...nd].sort((a, b) => a - b) });
            };
            return (
              <>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {[3, 7, 40, 100, 1000].map((d) => (
                    <button
                      key={d} type="button" disabled={readOnly || busy} onClick={() => toggleDay(d)}
                      className={`rounded-full border px-2.5 py-1 text-[11px] ${days.has(d) ? 'border-blue-400 bg-blue-500/20 text-blue-200' : 'border-white/15 text-white/45 hover:bg-white/5'} disabled:opacity-50`}
                    >
                      {d} hari
                    </button>
                  ))}
                </div>
                <label className="mt-2 flex items-center gap-2 text-xs text-white/60">
                  <input type="checkbox" checked={cfg?.annualMasehi === true} disabled={readOnly || busy} onChange={(e) => put({ annualMasehi: e.target.checked })} />
                  Haul tahunan (Masehi)
                </label>
                <label className="mt-1 flex items-center gap-2 text-xs text-white/60">
                  <input type="checkbox" checked={cfg?.annualHijri === true} disabled={readOnly || busy} onChange={(e) => put({ annualHijri: e.target.checked })} />
                  Haul tahunan (Hijriah)
                </label>
                {(!cfg || (!cfg.days?.length && !cfg.annualMasehi && !cfg.annualHijri)) && (
                  <p className="mt-1.5 text-[11px] text-white/30">Tidak ada pengingat aktif.</p>
                )}
              </>
            );
          })()}
        </div>
      </div>

      {err && <p className="text-xs text-red-300">{err}</p>}

      {!readOnly && (
        <button
          type="button"
          disabled={busy}
          onClick={() => void save()}
          className="w-full rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-50"
        >
          {busy ? 'Menyimpan…' : canPropose ? 'Usulkan perubahan' : burial ? 'Simpan perubahan' : 'Catat persemayaman'}
        </button>
      )}
      {readOnly && <p className="text-xs text-white/35">{data.permission.edit.reason}</p>}

      {/* ─── foto makam (PS-05) ─── */}
      {burial && (
        <div className="space-y-2 border-t border-white/10 pt-3">
          <div className="flex items-center gap-2 text-sm font-medium text-white/80">
            <Camera size={15} />
            <span>Foto makam ({burial.photos.length}/10)</span>
          </div>
          {burial.photos.length > 0 && (
            <div className="grid grid-cols-3 gap-2">
              {burial.photos.map((p: BurialPhoto) => (
                <div key={p.id} className="group relative overflow-hidden rounded-lg border border-white/10">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.url} alt={p.caption ?? 'Foto makam'} className="aspect-square w-full object-cover" />
                  {p.isPrimary && <span className="absolute left-1 top-1 rounded bg-blue-600/90 px-1.5 py-0.5 text-[10px] text-white">Utama</span>}
                  <div className="absolute inset-x-0 bottom-0 bg-black/70 px-1.5 py-1 text-[10px] text-white/80">
                    {PHOTO_KIND[p.kind]}{p.caption ? ` — ${p.caption}` : ''}
                  </div>
                  {canWrite && (
                    <div className="absolute right-1 top-1 flex gap-1 opacity-0 transition group-hover:opacity-100">
                      {!p.isPrimary && (
                        <button type="button" title="Jadikan foto utama" className="rounded bg-black/70 p-1 text-yellow-300 hover:bg-black" onClick={() => void photoAction(() => graphApi.updateBurialPhoto(p.id, { isPrimary: true }), 'Foto utama diganti')}>
                          <Star size={12} />
                        </button>
                      )}
                      <button type="button" title="Hapus foto" className="rounded bg-black/70 p-1 text-red-300 hover:bg-black" onClick={() => { if (window.confirm('Hapus foto ini?')) void photoAction(() => graphApi.removeBurialPhoto(p.id), 'Foto dihapus'); }}>
                        <Trash2 size={12} />
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
      {/* ─── kode & label QR (PS-07/08) ─── */}
      {burial && data.permission.qr.decision === 'DIRECT' && (
        <div className="space-y-2 border-t border-white/10 pt-3">
          <div className="flex items-center gap-2 text-sm font-medium text-white/80">
            <QrCode size={15} />
            <span>QR nisan</span>
          </div>
          <p className="text-xs leading-relaxed text-white/45">
            QR di nisan selalu membuka halaman terkini — bukan salinan. Kode lama yang diganti tidak pernah hidup lagi.
          </p>
          {burial.publicCode ? (
            <>
              <div className="rounded-lg border border-white/10 bg-white/5 px-3 py-2">
                <div className="font-mono text-sm tracking-widest text-white/90">{burial.publicCode}</div>
                <div className="mt-0.5 break-all text-[11px] text-white/40">digsan.id/m/{burial.publicCode}</div>
                {'qrInstalledAt' in burial && (burial as { qrInstalledAt?: string | null }).qrInstalledAt && (
                  <div className="mt-1 text-[11px] text-emerald-300/80">Tercatat terpasang di makam</div>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={!!qrBusy}
                  onClick={() => {
                    if (!window.confirm('Ganti kode QR? Plakat/cetakan lama tidak akan berfungsi lagi — kode lama pensiun selamanya.')) return;
                    setQrBusy('regen');
                    graphApi.activateBurialCode(personId)
                      .then(() => { flash('Kode QR baru dibuat — kode lama pensiun'); return load(); })
                      .catch((e) => setErr(e instanceof Error ? e.message : 'Gagal'))
                      .finally(() => setQrBusy(''));
                  }}
                  className="rounded-lg border border-white/15 px-3 py-2 text-xs text-white/70 hover:bg-white/5 disabled:opacity-50"
                >
                  {qrBusy === 'regen' ? 'Membuat…' : 'Ganti kode (plakat hilang/rusak)'}
                </button>
                <button
                  type="button"
                  disabled={!!qrBusy}
                  onClick={() => {
                    setQrBusy('install');
                    graphApi.markBurialQrInstalled(personId)
                      .then(() => { flash('Pemasangan QR tercatat'); return load(); })
                      .catch((e) => setErr(e instanceof Error ? e.message : 'Gagal'))
                      .finally(() => setQrBusy(''));
                  }}
                  className="rounded-lg border border-white/15 px-3 py-2 text-xs text-white/70 hover:bg-white/5 disabled:opacity-50"
                >
                  Tandai sudah terpasang
                </button>
              </div>
              <div className="space-y-2 rounded-lg border border-dashed border-white/15 p-2">
                <div className="flex items-center gap-2">
                  <Download size={13} className="text-white/50" />
                  <span className="text-xs text-white/60">Unduh untuk dicetak</span>
                  <select
                    className="ml-auto rounded-lg bg-white/5 border border-white/15 px-2 py-1 text-xs text-white"
                    value={qrSize}
                    onChange={(e) => setQrSize(Number(e.target.value))}
                  >
                    <option value={3}>Label 3×3 cm</option>
                    <option value={5}>Label 5×5 cm</option>
                    <option value={7}>Label 7×7 cm</option>
                  </select>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {(['svg', 'png', 'pdf'] as const).map((fmt) => (
                    <button
                      key={fmt}
                      type="button"
                      disabled={!!qrBusy}
                      onClick={() => {
                        setQrBusy(fmt);
                        graphApi.downloadBurialQr(personId, fmt, qrSize)
                          .then(() => flash(fmt === 'pdf' ? 'Label PDF terunduh — cetak pada ukuran asli (100%)' : `QR ${fmt.toUpperCase()} terunduh`))
                          .catch((e) => setErr(e instanceof Error ? e.message : 'Gagal mengunduh'))
                          .finally(() => setQrBusy(''));
                      }}
                      className="rounded-lg border border-white/15 px-2 py-2 text-xs uppercase text-white/70 hover:bg-white/5 disabled:opacity-50"
                    >
                      {qrBusy === fmt ? '…' : fmt}
                    </button>
                  ))}
                </div>
                <details className="text-[11px] leading-relaxed text-white/35">
                  <summary className="cursor-pointer text-white/50 hover:text-white/70">Panduan media cetak awet luar ruang</summary>
                  <ul className="mt-1 list-disc space-y-1 pl-4">
                    <li>PDF memuat nama, tahun, dan kode cadangan — cetak pada ukuran asli (100%), jangan "fit to page".</li>
                    <li>Selalu gelap di atas terang — jangan pernah dibalik (QR putih di atas hitam sulit terbaca).</li>
                    <li>Untuk nisan/plakat: minta pembuat plakat menggrafir atau mencetak UV dari berkas SVG — tidak memudar seperti stiker.</li>
                    <li>Untuk cetak sendiri: gunakan kertas foto/laminasi doff, atau akrilik bening minimal 2 mm di atasnya.</li>
                    <li>Ukuran minimal QR: 3 cm untuk dalam ruang, 5 cm untuk nisan luar ruang — makin besar makin mudah terbaca dari jongkok/berdiri.</li>
                    <li>Uji pindai hasil cetak dengan dua HP berbeda dari ±20 cm sebelum dipasang permanen — coba juga di bawah terik matahari dan saat teduh.</li>
                  </ul>
                </details>
              </div>
              <button
                type="button"
                disabled={!!qrBusy}
                onClick={() => {
                  if (!window.confirm('Nonaktifkan QR sepenuhnya? Kode ini pensiun selamanya dan tidak bisa dihidupkan lagi.')) return;
                  setQrBusy('off');
                  graphApi.deactivateBurialCode(personId)
                    .then(() => { flash('QR dinonaktifkan — kode pensiun selamanya'); return load(); })
                    .catch((e) => setErr(e instanceof Error ? e.message : 'Gagal'))
                    .finally(() => setQrBusy(''));
                }}
                className="text-xs text-red-300/70 hover:text-red-300"
              >
                Nonaktifkan QR
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={!!qrBusy}
              onClick={() => {
                setQrBusy('activate');
                graphApi.activateBurialCode(personId)
                  .then(() => { flash('Kode QR aktif — unduh labelnya untuk dicetak'); return load(); })
                  .catch((e) => setErr(e instanceof Error ? e.message : 'Gagal'))
                  .finally(() => setQrBusy(''));
              }}
              className="w-full rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-200 hover:bg-emerald-500/20 disabled:opacity-50"
            >
              {qrBusy === 'activate' ? 'Mengaktifkan…' : 'Aktifkan kode QR untuk makam ini'}
            </button>
          )}
        </div>
      )}

          {canWrite && burial.photos.length < 10 && (
            <div className="space-y-2 rounded-lg border border-dashed border-white/15 p-2">
              <div className="grid grid-cols-2 gap-2">
                <select className={inputCls} value={photoKind} onChange={(e) => setPhotoKind(e.target.value)}>
                  {Object.entries(PHOTO_KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
                <input className={inputCls} value={photoCaption} onChange={(e) => setPhotoCaption(e.target.value)} placeholder="Keterangan (opsional)" maxLength={200} />
              </div>
              <input
                ref={fileRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void uploadPhoto(f);
                  e.target.value = '';
                }}
              />
              <button type="button" disabled={busy} onClick={() => fileRef.current?.click()} className="w-full rounded-lg border border-white/15 px-3 py-2 text-xs text-white/70 hover:bg-white/5 disabled:opacity-50">
                {busy ? 'Mengunggah…' : 'Unggah foto (dikompresi otomatis, data lokasi kamera dibuang)'}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
