'use client';

/**
 * MK-05/P2 — Pasang tawaran dalam TIGA LANGKAH:
 * (1) Apa? foto+judul → (2) Mau diapakan? mode → (3) Untuk siapa? lingkaran.
 * Field lanjutan (harga, satuan sewa, jaminan) muncul hanya bila relevan.
 */
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuthApi } from '@/lib/hooks';
import { ChevronLeft, ChevronRight, Loader2, X, ImagePlus } from 'lucide-react';
import { MODE_LABELS, MODE_DESCS, CIRCLE_LABELS_UI, CIRCLE_DESCS, type MarketMode } from '@/lib/market';

type Category = { id: string; name: string; forbidden: boolean };

const MODES: MarketMode[] = ['JUAL', 'CARI', 'TUKAR', 'SEWA', 'PINJAM', 'BERI'];
const STEPS = ['Apa?', 'Mau diapakan?', 'Untuk siapa?'];

export default function PasangPage() {
  const { request } = useAuthApi();
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);

  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // langkah 1
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);
  const [categoryId, setCategoryId] = useState('');
  const [categories, setCategories] = useState<Category[]>([]);
  const [condition, setCondition] = useState('');
  const [district, setDistrict] = useState('');

  // langkah 2
  const [mode, setMode] = useState<MarketMode | ''>('');
  const [price, setPrice] = useState('');
  const [priceUnit, setPriceUnit] = useState('per hari');
  const [deposit, setDeposit] = useState('');

  // langkah 3
  const [circle, setCircle] = useState('BESAR');
  const [circleDepth, setCircleDepth] = useState(3);

  useEffect(() => {
    request<Category[]>('/market/categories')
      .then((cs) => setCategories(cs.filter((c) => !c.forbidden)))
      .catch(() => {});
  }, [request]);

  const addFiles = (list: FileList | null) => {
    if (!list) return;
    const next = [...files, ...Array.from(list)].slice(0, 6);
    setFiles(next);
    setPreviews(next.map((f) => URL.createObjectURL(f)));
  };

  const removeFile = (i: number) => {
    const next = files.filter((_, idx) => idx !== i);
    setFiles(next);
    setPreviews(next.map((f) => URL.createObjectURL(f)));
  };

  const needsPrice = mode === 'JUAL' || mode === 'SEWA';
  const needsPriceUnit = mode === 'SEWA';

  const canNext =
    step === 0 ? title.trim().length >= 3 :
    step === 1 ? !!mode && (!needsPrice || parseFloat(price) > 0) :
    true;

  const submit = async () => {
    if (!mode) return;
    setBusy(true);
    setError('');
    try {
      const listing = await request<{ id: string }>('/market/listings', {
        method: 'POST',
        body: JSON.stringify({
          mode,
          objectKind: 'BARANG',
          title: title.trim(),
          description: description.trim(),
          ...(categoryId && { categoryId }),
          ...(condition && { condition }),
          ...(district.trim() && { district: district.trim() }),
          ...(needsPrice && { price: parseFloat(price) }),
          ...(needsPriceUnit && { priceUnit }),
          ...(mode === 'SEWA' && deposit && parseFloat(deposit) > 0 && { deposit: parseFloat(deposit) }),
          circle,
          ...(circle === 'KERABAT_N' && { circleDepth }),
        }),
      });
      // unggah foto satu per satu batch (maks 4 per permintaan)
      for (let i = 0; i < files.length; i += 4) {
        const fd = new FormData();
        files.slice(i, i + 4).forEach((f) => fd.append('files', f));
        await request(`/market/listings/${listing.id}/photos`, { method: 'POST', body: fd });
      }
      router.push(`/market/tawaran/${listing.id}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto p-4 md:p-6 space-y-5">
      <div className="flex items-center gap-3">
        <button onClick={() => router.back()} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">
          <ChevronLeft className="w-5 h-5" />
        </button>
        <h1 className="text-xl font-bold">Pasang Tawaran</h1>
      </div>

      {/* indikator langkah */}
      <div className="flex items-center gap-2">
        {STEPS.map((s, i) => (
          <div key={s} className="flex items-center gap-2 flex-1">
            <div className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
              i < step ? 'bg-teal-600 text-white' :
              i === step ? 'bg-teal-100 text-teal-700 border-2 border-teal-600 dark:bg-teal-500/20 dark:text-teal-300' :
              'bg-slate-100 text-slate-400 dark:bg-slate-800'
            }`}>
              {i + 1}
            </div>
            <span className={`text-xs font-medium ${i === step ? '' : 'text-slate-400'}`}>{s}</span>
            {i < STEPS.length - 1 && <div className="flex-1 h-px bg-slate-200 dark:bg-slate-700" />}
          </div>
        ))}
      </div>

      {error && <p className="text-sm text-rose-600 bg-rose-50 dark:bg-rose-500/10 rounded-lg px-3 py-2">{error}</p>}

      {/* ── Langkah 1: Apa? ── */}
      {step === 0 && (
        <div className="space-y-4">
          <div>
            <label className="text-sm font-medium">Foto <span className="text-slate-400 font-normal">(opsional, maks 6)</span></label>
            <div className="mt-2 flex flex-wrap gap-2">
              {previews.map((p, i) => (
                <div key={i} className="relative w-20 h-20 rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p} alt="" className="w-full h-full object-cover" />
                  <button
                    onClick={() => removeFile(i)}
                    className="absolute top-0.5 right-0.5 w-5 h-5 rounded-full bg-black/60 text-white flex items-center justify-center"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ))}
              {files.length < 6 && (
                <button
                  onClick={() => fileRef.current?.click()}
                  className="w-20 h-20 rounded-lg border-2 border-dashed border-slate-300 dark:border-slate-600 flex flex-col items-center justify-center text-slate-400 hover:border-teal-500 hover:text-teal-500"
                >
                  <ImagePlus className="w-5 h-5" />
                  <span className="text-[10px] mt-0.5">Tambah</span>
                </button>
              )}
              <input ref={fileRef} type="file" accept="image/*" multiple className="hidden" onChange={(e) => addFiles(e.target.files)} />
            </div>
            <p className="text-[11px] text-slate-400 mt-1">Info lokasi kamera (EXIF) otomatis dihapus demi privasi.</p>
          </div>

          <div>
            <label className="text-sm font-medium">Judul *</label>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="mis. Sepeda anak bekas baik"
              className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
          </div>

          <div>
            <label className="text-sm font-medium">Ceritakan sedikit</label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
              placeholder="Kondisi, alasan berbagi, hal yang perlu diketahui keluarga…"
              className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-sm font-medium">Kategori</label>
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              >
                <option value="">Pilih…</option>
                {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div>
              <label className="text-sm font-medium">Kondisi</label>
              <select
                value={condition}
                onChange={(e) => setCondition(e.target.value)}
                className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              >
                <option value="">Pilih…</option>
                <option value="baru">Baru</option>
                <option value="bekas baik">Bekas baik</option>
                <option value="bekas wajar">Bekas wajar</option>
              </select>
            </div>
          </div>

          <div>
            <label className="text-sm font-medium">Kecamatan <span className="text-slate-400 font-normal">(hanya tingkat kecamatan — privasi)</span></label>
            <input
              value={district}
              onChange={(e) => setDistrict(e.target.value)}
              placeholder="mis. Ciputat"
              className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
          </div>
        </div>
      )}

      {/* ── Langkah 2: Mau diapakan? ── */}
      {step === 1 && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
            {MODES.map((m) => (
              <button
                key={m}
                onClick={() => setMode(m)}
                className={`p-3 rounded-xl border text-left transition-colors ${
                  mode === m
                    ? 'border-teal-600 bg-teal-50 dark:bg-teal-500/10'
                    : 'border-slate-200 dark:border-slate-700 hover:border-slate-300'
                }`}
              >
                <p className="font-medium text-sm">{MODE_LABELS[m]}</p>
                <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">{MODE_DESCS[m]}</p>
              </button>
            ))}
          </div>

          {mode === 'PINJAM' && (
            <p className="text-xs text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-500/10 rounded-lg px-3 py-2">
              Pinjam selalu gratis dan ada pengembalian — serah dan kembali sama-sama dicatat dua pihak.
            </p>
          )}
          {mode === 'TUKAR' && (
            <p className="text-xs text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-500/10 rounded-lg px-3 py-2">
              Penanggapi akan memilih tawaran mereka sendiri sebagai imbalan. Selisih uang boleh disepakati di negosiasi.
            </p>
          )}
          {mode === 'CARI' && (
            <p className="text-xs text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-500/10 rounded-lg px-3 py-2">
              Tawaran terbalik: Anda yang mencari, keluarga yang menanggapi bila punya.
            </p>
          )}

          {needsPrice && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-sm font-medium">{mode === 'SEWA' ? 'Tarif *' : 'Harga *'}</label>
                <input
                  value={price}
                  onChange={(e) => setPrice(e.target.value.replace(/[^0-9]/g, ''))}
                  inputMode="numeric"
                  placeholder="mis. 150000"
                  className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>
              {needsPriceUnit && (
                <div>
                  <label className="text-sm font-medium">Per</label>
                  <select
                    value={priceUnit}
                    onChange={(e) => setPriceUnit(e.target.value)}
                    className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  >
                    <option value="per hari">per hari</option>
                    <option value="per minggu">per minggu</option>
                    <option value="per bulan">per bulan</option>
                  </select>
                </div>
              )}
            </div>
          )}
          {mode === 'SEWA' && (
            <div>
              <label className="text-sm font-medium">Jaminan <span className="text-slate-400 font-normal">(opsional)</span></label>
              <input
                value={deposit}
                onChange={(e) => setDeposit(e.target.value.replace(/[^0-9]/g, ''))}
                inputMode="numeric"
                placeholder="mis. 100000"
                className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </div>
          )}
        </div>
      )}

      {/* ── Langkah 3: Untuk siapa? ── */}
      {step === 2 && (
        <div className="space-y-3">
          {Object.entries(CIRCLE_LABELS_UI).map(([k, label]) => (
            <button
              key={k}
              onClick={() => setCircle(k)}
              className={`w-full p-3 rounded-xl border text-left transition-colors ${
                circle === k
                  ? 'border-teal-600 bg-teal-50 dark:bg-teal-500/10'
                  : 'border-slate-200 dark:border-slate-700 hover:border-slate-300'
              }`}
            >
              <p className="font-medium text-sm">{label}{k === 'BESAR' && <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-teal-100 dark:bg-teal-500/20 text-teal-700 dark:text-teal-300">bawaan</span>}</p>
              <p className="text-[11px] text-slate-400 mt-0.5">{CIRCLE_DESCS[k]}</p>
              {k === 'KERABAT_N' && circle === 'KERABAT_N' && (
                <div className="mt-2 flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                  <span className="text-xs text-slate-500">Sampai</span>
                  <input
                    type="number" min={1} max={10} value={circleDepth}
                    onChange={(e) => setCircleDepth(parseInt(e.target.value) || 3)}
                    className="w-16 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-center"
                  />
                  <span className="text-xs text-slate-500">langkah kerabat</span>
                </div>
              )}
            </button>
          ))}
          <p className="text-[11px] text-slate-400 leading-relaxed">
            Ingat: Market berjalan atas kepercayaan keluarga. Semakin sempit lingkaran,
            semakin dekat hubungan — dan musyawarah keluarga selalu menjadi jalan penyelesaian masalah.
          </p>
        </div>
      )}

      {/* navigasi langkah */}
      <div className="flex justify-between pt-2">
        <button
          onClick={() => setStep((s) => Math.max(0, s - 1))}
          disabled={step === 0}
          className="flex items-center gap-1 px-4 py-2 rounded-lg text-sm text-slate-500 disabled:opacity-30"
        >
          <ChevronLeft className="w-4 h-4" /> Kembali
        </button>
        {step < 2 ? (
          <button
            onClick={() => canNext && setStep((s) => s + 1)}
            disabled={!canNext}
            className="flex items-center gap-1 px-5 py-2 rounded-lg bg-teal-600 text-white text-sm font-medium disabled:opacity-40 hover:bg-teal-700"
          >
            Lanjut <ChevronRight className="w-4 h-4" />
          </button>
        ) : (
          <button
            onClick={submit}
            disabled={busy}
            className="flex items-center gap-1.5 px-5 py-2 rounded-lg bg-teal-600 text-white text-sm font-medium disabled:opacity-40 hover:bg-teal-700"
          >
            {busy && <Loader2 className="w-4 h-4 animate-spin" />}
            Pasang Tawaran
          </button>
        )}
      </div>
    </div>
  );
}
