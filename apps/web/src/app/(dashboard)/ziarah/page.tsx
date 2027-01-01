'use client';

/**
 * PS-18i/j/k — halaman ziarah: peta makam keluarga, mode temukan presisi,
 * dan rencana rute ziarah yang dapat dibagikan ke kerabat.
 */

import { useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import { useApi } from '@/lib/hooks';
import { authedJson } from '@/lib/session';
import { MapPin, Navigation, Plus, Share2, Trash2, Check, GripVertical, Link2, Flower2, Printer } from 'lucide-react';

const ZiarahMap = dynamic(() => import('@/app/components/cemetery/ZiarahMap'), { ssr: false });

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api';

export default function ZiarahPage() {
  const { data, refetch } = useApi<any>('/genealogy/me/family-graves');
  // PS-19 — pesan buku kenangan menunggu moderasi keluarga
  const { data: moderation, refetch: refetchModeration } = useApi<any[]>('/genealogy/memorial-messages');
  const { data: plans, refetch: refetchPlans } = useApi<any[]>('/genealogy/me/pilgrimage-plans');
  const [target, setTarget] = useState<any | null>(null);
  const [picking, setPicking] = useState<any[]>([]);
  // PS-21 — mode cetak massal label QR: terpisah dari pemilihan rute
  const [printMode, setPrintMode] = useState(false);
  const [printing, setPrinting] = useState<any[]>([]);
  const [printSize, setPrintSize] = useState(5);
  const [printBusy, setPrintBusy] = useState(false);
  const [printError, setPrintError] = useState<string | null>(null);
  const [planName, setPlanName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  const areas = useMemo(() => data?.areas ?? [], [data]);
  const unassigned = useMemo(() => data?.unassigned ?? [], [data]);
  const allGraves = useMemo(() => [...unassigned, ...areas.flatMap((a: any) => a.graves.map((g: any) => ({ ...g, areaName: a.name })))], [areas, unassigned]);

  const act = async (fn: () => Promise<any>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      await refetchPlans();
    } catch (e: any) {
      setError(e.message || 'Terjadi kesalahan');
    } finally {
      setBusy(false);
    }
  };

  const togglePick = (g: any) => {
    setPicking((p) => (p.some((x) => x.burialId === g.burialId) ? p.filter((x) => x.burialId !== g.burialId) : [...p, g]));
  };

  const togglePrint = (g: any) => {
    setPrinting((p) => (p.some((x) => x.burialId === g.burialId) ? p.filter((x) => x.burialId !== g.burialId) : [...p, g]));
  };

  const downloadBatch = async () => {
    setPrintBusy(true);
    setPrintError(null);
    try {
      const { authedFetch } = await import('@/lib/session');
      const res = await authedFetch('/genealogy/burials/qr-batch', {
        method: 'POST',
        body: JSON.stringify({ personIds: printing.map((g) => g.personId), sizeCm: printSize }),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => null);
        throw new Error(j?.message ?? `Gagal (${res.status})`);
      }
      const blob = await res.blob();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `label-qr-${printSize}cm-${printing.length}-makam.pdf`;
      a.click();
      URL.revokeObjectURL(a.href);
      setPrinting([]);
      setPrintMode(false);
    } catch (e: any) {
      setPrintError(e.message || 'Gagal mengunduh');
    } finally {
      setPrintBusy(false);
    }
  };

  const decideMessage = (id: string, approve: boolean) =>
    act(async () => {
      await authedJson(`/genealogy/memorial-messages/${id}`, { method: 'PATCH', body: JSON.stringify({ approve }) });
      await refetchModeration();
    });

  const savePlan = () =>
    act(async () => {
      await authedJson('/genealogy/me/pilgrimage-plans', {
        method: 'POST',
        body: JSON.stringify({ name: planName, stops: picking.map((g) => ({ burialId: g.burialId })) }),
      });
      setPicking([]);
      setPlanName('');
    });

  const sharePlan = async (plan: any, enable: boolean) => {
    const r = await act(async () => authedJson(`/genealogy/me/pilgrimage-plans/${plan.id}/share`, { method: 'POST', body: JSON.stringify({ enable }) }));
    return r;
  };

  if (!data) return <p className="text-center text-sm text-[var(--muted-foreground)] py-16">Memuat peta keluarga…</p>;

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      <div>
        <h1 className="text-xl font-bold flex items-center gap-x-2"><Flower2 size={20} className="text-emerald-400" /> Ziarah</h1>
        <p className="text-sm text-[var(--muted-foreground)] mt-1">
          Peta makam keluarga Anda. Makam yang dipetakan kijingnya tampil di posisi sebenarnya pada
          foto blueprint area — bukan sekadar pin perkiraan.
        </p>
      </div>

      {error && <p className="text-sm text-red-400">{error}</p>}

      {/* PS-19 — moderasi buku kenangan: tidak ada pesan yang tampil publik sebelum disetujui di sini */}
      {(moderation ?? []).length > 0 && (
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-5 space-y-3">
          <p className="text-sm font-medium">Doa &amp; kenangan menunggu persetujuan Anda</p>
          <p className="text-xs text-[var(--muted-foreground)]">
            Dikirim peziarah lewat halaman persemayaman. Hanya pesan yang Anda setujui yang tampil publik — penolakan tidak pernah diberitahukan ke pengirim.
          </p>
          {(moderation ?? []).map((msg: any) => (
            <div key={msg.id} className="rounded-xl bg-[var(--background)] px-4 py-3 space-y-2">
              <p className="text-sm leading-relaxed">{msg.body}</p>
              <p className="text-[11px] text-[var(--muted-foreground)]">
                untuk <strong>{msg.burial?.person?.displayName}</strong> · dari {msg.authorName ?? 'anonim'} · {new Date(msg.createdAt).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}
              </p>
              <div className="flex gap-x-2">
                <button
                  onClick={() => decideMessage(msg.id, true)}
                  disabled={busy}
                  className="px-3 py-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white rounded-lg"
                >
                  tampilkan
                </button>
                <button
                  onClick={() => decideMessage(msg.id, false)}
                  disabled={busy}
                  className="px-3 py-1.5 text-xs border border-[var(--border)] hover:border-red-500/40 text-red-300 rounded-lg disabled:opacity-40"
                >
                  tolak
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {allGraves.length === 0 ? (
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-8 text-center text-sm text-[var(--muted-foreground)]">
          Belum ada makam kerabat yang tercatat dalam lingkup keluarga Anda.
        </div>
      ) : (
        <ZiarahMap areas={areas} unassigned={unassigned} target={target} apiBase={API_URL} onSelectGrave={(g) => setTarget(g)} />
      )}

      {/* PS-21 — saklar mode cetak massal */}
      {allGraves.some((g) => g.qrReady) && (
        <div className="flex items-center justify-between gap-x-3 rounded-2xl border border-[var(--border)] bg-[var(--card)] px-5 py-3">
          <p className="text-xs text-[var(--muted-foreground)]">
            Cetak label QR beberapa leluhur sekaligus dalam satu PDF — hanya makam dengan kode QR aktif yang bisa dipilih.
          </p>
          <button
            onClick={() => { setPrintMode((m) => !m); setPrinting([]); setPrintError(null); }}
            className={`flex items-center gap-x-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap ${printMode ? 'bg-emerald-600 text-white' : 'border border-[var(--border)]'}`}
          >
            <Printer size={13} /> {printMode ? 'selesai memilih' : 'cetak massal'}
          </button>
        </div>
      )}
      {printError && <p className="text-sm text-red-400">{printError}</p>}

      {/* daftar per area */}
      {areas.map((a: any) => (
        <div key={a.id} className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 space-y-3">
          <p className="text-sm font-medium flex items-center gap-x-2">
            <MapPin size={15} className="text-emerald-400" /> {a.name}
            {a.blueprint?.rmseMeters != null && (
              <span className="text-[10px] text-[var(--muted-foreground)]">ketelitian blueprint ±{a.blueprint.rmseMeters.toFixed(1)} m</span>
            )}
          </p>
          <div className="space-y-1.5">
            {a.graves.map((g: any) => (
              <GraveRow key={g.burialId} g={g} target={target} picking={picking} printMode={printMode} printing={printing} onPrint={() => togglePrint(g)} onFind={() => setTarget(g)} onPick={() => togglePick(g)} />
            ))}
          </div>
        </div>
      ))}
      {unassigned.length > 0 && (
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 space-y-3">
          <p className="text-sm font-medium text-[var(--muted-foreground)]">Makam lain dalam keluarga (belum terpetakan ke area)</p>
          <div className="space-y-1.5">
            {unassigned.map((g: any) => (
              <GraveRow key={g.burialId} g={g} target={target} picking={picking} printMode={printMode} printing={printing} onPrint={() => togglePrint(g)} onFind={() => setTarget(g)} onPick={() => togglePick(g)} />
            ))}
          </div>
        </div>
      )}

      {/* PS-21 — batang unduhan cetak massal */}
      {printMode && printing.length > 0 && (
        <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-5 space-y-3">
          <p className="text-sm font-medium">{printing.length} label dipilih — disusun rapat dalam satu PDF A4:</p>
          <ol className="text-sm space-y-0.5">
            {printing.map((g) => <li key={g.burialId}>· {g.displayName}</li>)}
          </ol>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-2">
            <select
              value={printSize}
              onChange={(e) => setPrintSize(Number(e.target.value))}
              className="px-3 py-2 rounded-xl bg-[var(--background)] border border-[var(--border)] text-sm"
            >
              <option value={3}>Label 3 cm</option>
              <option value={5}>Label 5 cm</option>
              <option value={7}>Label 7 cm</option>
            </select>
            <button
              onClick={downloadBatch}
              disabled={printBusy}
              className="flex items-center gap-x-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-sm font-semibold rounded-xl"
            >
              <Printer size={15} /> {printBusy ? 'menyiapkan…' : 'unduh PDF'}
            </button>
            <button onClick={() => setPrinting([])} className="px-3 py-2 border border-[var(--border)] rounded-xl text-sm">Kosongkan</button>
          </div>
        </div>
      )}

      {/* susun rute */}
      {picking.length > 0 && (
        <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-5 space-y-3">
          <p className="text-sm font-medium">Rute ziarah baru — {picking.length} perhentian, urutan sesuai pemilihan:</p>
          <ol className="space-y-1">
            {picking.map((g, i) => (
              <li key={g.burialId} className="text-sm flex items-center gap-x-2">
                <GripVertical size={13} className="text-[var(--muted-foreground)]" />
                <span className="text-xs text-[var(--muted-foreground)] w-5">{i + 1}.</span> {g.displayName}
              </li>
            ))}
          </ol>
          <div className="flex gap-x-2">
            <input
              value={planName}
              onChange={(e) => setPlanName(e.target.value)}
              placeholder="Nama rute (mis. Ziarah Ramadan)"
              className="flex-1 px-3 py-2 rounded-xl bg-[var(--background)] border border-[var(--border)] text-sm"
            />
            <button
              onClick={savePlan}
              disabled={busy || !planName.trim()}
              className="flex items-center gap-x-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-sm font-semibold rounded-xl"
            >
              <Check size={15} /> Simpan rute
            </button>
            <button onClick={() => setPicking([])} className="px-3 py-2 border border-[var(--border)] rounded-xl text-sm">Batal</button>
          </div>
        </div>
      )}

      {/* rute tersimpan */}
      {(plans ?? []).length > 0 && (
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 space-y-3">
          <p className="text-sm font-medium">Rute ziarah tersimpan</p>
          {(plans ?? []).map((pl: any) => (
            <div key={pl.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 bg-[var(--background)] rounded-xl px-4 py-3">
              <div className="flex-1 min-w-40">
                <p className="text-sm font-medium">{pl.name}</p>
                <p className="text-xs text-[var(--muted-foreground)]">{pl.stops?.length ?? 0} perhentian</p>
              </div>
              {pl.shareToken ? (
                <>
                  <button
                    onClick={() => {
                      const url = `${window.location.origin}/ziarah/bagi/${pl.shareToken}`;
                      navigator.clipboard.writeText(url);
                      setCopied(pl.id);
                      setTimeout(() => setCopied(null), 2000);
                    }}
                    className="flex items-center gap-x-1 px-3 py-1.5 text-xs border border-[var(--border)] hover:border-emerald-500/40 rounded-lg"
                  >
                    {copied === pl.id ? <Check size={12} className="text-emerald-400" /> : <Link2 size={12} />} {copied === pl.id ? 'tersalin' : 'salin tautan'}
                  </button>
                  <button
                    onClick={() => act(() => authedJson(`/genealogy/me/pilgrimage-plans/${pl.id}/share`, { method: 'POST', body: JSON.stringify({ enable: false }) }))}
                    disabled={busy}
                    className="text-xs text-red-300 disabled:opacity-40"
                  >
                    cabut tautan
                  </button>
                </>
              ) : (
                <button
                  onClick={() => act(() => authedJson(`/genealogy/me/pilgrimage-plans/${pl.id}/share`, { method: 'POST', body: JSON.stringify({ enable: true }) }))}
                  disabled={busy}
                  className="flex items-center gap-x-1 px-3 py-1.5 text-xs bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white font-medium rounded-lg"
                >
                  <Share2 size={12} /> Bagikan ke kerabat
                </button>
              )}
              <button
                onClick={() => act(() => authedJson(`/genealogy/me/pilgrimage-plans/${pl.id}`, { method: 'DELETE' }))}
                disabled={busy}
                className="p-1.5 text-red-300 hover:text-red-200 disabled:opacity-40"
                title="Hapus rute"
              >
                <Trash2 size={14} />
              </button>
            </div>
          ))}
        </div>
      )}

      {picking.length === 0 && allGraves.length > 0 && (
        <p className="text-xs text-center text-[var(--muted-foreground)] flex items-center justify-center gap-x-1.5">
          <Plus size={12} /> Pilih makam dengan tombol «+ rute» untuk menyusun rencana ziarah berurutan — dapat dibagikan ke kerabat.
        </p>
      )}
      <p className="text-xs text-center text-[var(--muted-foreground)]">
        Ingin membawa kartu doa saat berziarah?{' '}
        <a href="/tree" className="text-emerald-400 underline underline-offset-2">Buat kartu Doa Arwah</a> dari pohon keluarga Anda.
      </p>

    </div>
  );
}

function GraveRow({ g, target, picking, printMode, printing, onPrint, onFind, onPick }: { g: any; target: any; picking: any[]; printMode?: boolean; printing?: any[]; onPrint?: () => void; onFind: () => void; onPick: () => void }) {
  const picked = picking.some((x) => x.burialId === g.burialId);
  const pickOrder = picking.findIndex((x) => x.burialId === g.burialId);
  const printPicked = printing?.some((x) => x.burialId === g.burialId) ?? false;
  return (
    <div className={`flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-xl px-4 py-2.5 ${target?.burialId === g.burialId ? 'bg-rose-500/10 border border-rose-500/30' : 'bg-[var(--background)]'}`}>
      {printMode && (
        g.qrReady ? (
          <input type="checkbox" checked={printPicked} onChange={onPrint} className="w-4 h-4 accent-emerald-500 shrink-0" />
        ) : (
          <span className="text-[10px] text-[var(--muted-foreground)] shrink-0 w-16">QR belum aktif</span>
        )
      )}
      <div className="flex-1 min-w-36">
        <p className="text-sm font-medium">{g.displayName}</p>
        <p className="text-[11px] text-[var(--muted-foreground)]">
          {g.plot?.label ? `${g.plot.label} · ` : ''}
          {g.locationHidden ? 'lokasi dijaga keluarga' : g.cemeteryName ?? ''}
          {g.deathDate ? ` · ❀ ${new Date(g.deathDate).getFullYear()}` : ''}
        </p>
      </div>
      {g.latitude != null && (
        <button
          onClick={onFind}
          className={`flex items-center gap-x-1 px-3 py-1.5 text-xs font-semibold rounded-lg ${
            target?.burialId === g.burialId ? 'bg-rose-600 text-white' : 'bg-emerald-600 hover:bg-emerald-500 text-white'
          }`}
        >
          <Navigation size={12} /> {target?.burialId === g.burialId ? 'sedang dilacak' : 'temukan'}
        </button>
      )}
      {!printMode && (
      <button
        onClick={onPick}
        className={`px-3 py-1.5 text-xs rounded-lg border ${picked ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-300 font-semibold' : 'border-[var(--border)]'}`}
      >
        {picked ? `#${pickOrder + 1} dalam rute` : '+ rute'}
      </button>
      )}

    </div>
  );
}
