'use client';

/**
 * MK-05 — Beranda Market. Tiga tab: Jelajah (pencarian+filter lingkaran),
 * Tawaran Saya, Kesepakatan. Setiap kartu menampilkan label hubungan
 * kekerabatan ("sepupu dari pihak ayah") — pembeda ruh Market.
 */
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuthApi } from '@/lib/hooks';
import MarketLedgerPanel from '@/components/market-ledger-panel';
import MarketPaymentMethodsPanel from '@/components/market-payment-methods-panel';
import {
  Loader2, Plus, Search, Store, Handshake, Package, MapPin,
} from 'lucide-react';
import {
  MODE_LABELS, DEAL_STATUS_LABELS, DEAL_STATUS_COLORS, priceLabel,
  type ListingCard, type MarketMode,
} from '@/lib/market';

type Deal = {
  id: string; status: string; myRole: 'owner' | 'requester'; serialNo: string | null;
  relationLabel: string | null; agreedPrice: string | null; updatedAt: string;
  listing: { id: string; title: string; mode: MarketMode; photos: Array<{ url: string }> };
};

const MODES: MarketMode[] = ['JUAL', 'CARI', 'TUKAR', 'SEWA', 'PINJAM', 'BERI'];

function ListingCardView({ l, mine }: { l: ListingCard; mine?: boolean }) {
  const photo = l.photos?.[0]?.url;
  return (
    <Link
      href={`/market/tawaran/${l.id}`}
      className="block rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 overflow-hidden hover:shadow-md transition-shadow"
    >
      <div className="aspect-[4/3] bg-slate-100 dark:bg-slate-700 flex items-center justify-center overflow-hidden">
        {photo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={photo} alt={l.title} className="w-full h-full object-cover" />
        ) : (
          <Package className="w-10 h-10 text-slate-300 dark:text-slate-500" />
        )}
      </div>
      <div className="p-3 space-y-1.5">
        <div className="flex items-center gap-2">
          <span className="text-[11px] px-1.5 py-0.5 rounded border bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-500/10 dark:text-teal-300 dark:border-teal-500/20">
            {MODE_LABELS[l.mode]}
          </span>
          {l.category && <span className="text-[11px] text-slate-400">{l.category.name}</span>}
        </div>
        <h3 className="font-medium text-sm leading-snug line-clamp-2">{l.title}</h3>
        <p className="text-sm font-semibold text-teal-700 dark:text-teal-300">{priceLabel(l)}</p>
        <div className="flex items-center justify-between text-[11px] text-slate-400">
          {l.district && (
            <span className="flex items-center gap-0.5"><MapPin className="w-3 h-3" />{l.district}</span>
          )}
          {!mine && l.relationLabel && (
            <span className="text-teal-600 dark:text-teal-400 font-medium">{l.relationLabel}</span>
          )}
          {mine && <span>{l.status}</span>}
        </div>
      </div>
    </Link>
  );
}

export default function MarketPage() {
  const { request } = useAuthApi();
  const [tab, setTab] = useState<'jelajah' | 'milikku' | 'kesepakatan' | 'pinjaman' | 'rekening'>('jelajah');
  const [items, setItems] = useState<ListingCard[]>([]);
  const [mine, setMine] = useState<ListingCard[]>([]);
  const [deals, setDeals] = useState<Deal[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [text, setText] = useState('');
  const [mode, setMode] = useState('');

  const loadExplore = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (text) qs.set('text', text);
      if (mode) qs.set('mode', mode);
      const res = await request<{ items: ListingCard[] }>(`/market/listings?${qs.toString()}`);
      setItems(res.items);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [request, text, mode]);

  const loadMine = useCallback(async () => {
    setLoading(true);
    try {
      setMine(await request<ListingCard[]>('/market/listings/mine'));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [request]);

  const loadDeals = useCallback(async () => {
    setLoading(true);
    try {
      setDeals(await request<Deal[]>('/market/deals'));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [request]);

  useEffect(() => {
    if (tab === 'jelajah') loadExplore();
    if (tab === 'milikku') loadMine();
    if (tab === 'kesepakatan') loadDeals();
  }, [tab, loadExplore, loadMine, loadDeals]);

  return (
    <div className="max-w-5xl mx-auto p-4 md:p-6 space-y-5">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-xl font-bold flex items-center gap-2">
            <Store className="w-5 h-5 text-teal-600" /> Digsan Market
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Berbagi nilai dalam keluarga — jual, cari, tukar, sewa, pinjam, berikan.
          </p>
        </div>
        <Link
          href="/market/pasang"
          className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-teal-600 text-white text-sm font-medium hover:bg-teal-700"
        >
          <Plus className="w-4 h-4" /> Pasang Tawaran
        </Link>
      </div>

      {/* Tab */}
      <div className="flex gap-1 border-b border-slate-200 dark:border-slate-700">
        {([
          ['jelajah', 'Jelajah'],
          ['milikku', 'Tawaran Saya'],
          ['kesepakatan', 'Kesepakatan'],
          ['pinjaman', 'Pinjaman'],
          ['rekening', 'Rekening'],
        ] as const).map(([k, label]) => (
          <button
            key={k}
            onClick={() => setTab(k)}
            className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors ${
              tab === k
                ? 'border-teal-600 text-teal-700 dark:text-teal-300'
                : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {error && <p className="text-sm text-rose-600">{error}</p>}

      {tab === 'jelajah' && (
        <>
          <form
            onSubmit={(e) => { e.preventDefault(); loadExplore(); }}
            className="flex gap-2 flex-wrap"
          >
            <div className="relative flex-1 min-w-[200px]">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="Cari barang, bantuan…"
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </div>
            <select
              value={mode}
              onChange={(e) => { setMode(e.target.value); }}
              className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            >
              <option value="">Semua mode</option>
              {MODES.map((m) => <option key={m} value={m}>{MODE_LABELS[m]}</option>)}
            </select>
            <button type="submit" className="px-4 py-2 rounded-lg bg-slate-800 dark:bg-slate-600 text-white text-sm">
              Cari
            </button>
          </form>

          {loading ? (
            <div className="flex justify-center py-16"><Loader2 className="w-6 h-6 animate-spin text-slate-400" /></div>
          ) : items.length === 0 ? (
            <div className="text-center py-16 text-slate-400 text-sm">
              <Package className="w-10 h-10 mx-auto mb-2 opacity-50" />
              Belum ada tawaran di lingkaran Anda. Jadilah yang pertama berbagi.
            </div>
          ) : (
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
              {items.map((l) => <ListingCardView key={l.id} l={l} />)}
            </div>
          )}
        </>
      )}

      {tab === 'milikku' && (
        loading ? (
          <div className="flex justify-center py-16"><Loader2 className="w-6 h-6 animate-spin text-slate-400" /></div>
        ) : mine.length === 0 ? (
          <div className="text-center py-16 text-slate-400 text-sm">
            Anda belum memasang tawaran.{' '}
            <Link href="/market/pasang" className="text-teal-600 underline">Pasang sekarang</Link>
          </div>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
            {mine.map((l) => <ListingCardView key={l.id} l={l} mine />)}
          </div>
        )
      )}

      {tab === 'kesepakatan' && (
        loading ? (
          <div className="flex justify-center py-16"><Loader2 className="w-6 h-6 animate-spin text-slate-400" /></div>
        ) : deals.length === 0 ? (
          <div className="text-center py-16 text-slate-400 text-sm">
            <Handshake className="w-10 h-10 mx-auto mb-2 opacity-50" />
            Belum ada kesepakatan. Tanggapi tawaran keluarga untuk memulai.
          </div>
        ) : (
          <div className="space-y-2">
            {deals.map((d) => (
              <Link
                key={d.id}
                href={`/market/kesepakatan/${d.id}`}
                className="flex items-center gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:shadow-sm"
              >
                <div className="w-12 h-12 rounded-lg bg-slate-100 dark:bg-slate-700 overflow-hidden flex items-center justify-center shrink-0">
                  {d.listing.photos?.[0]?.url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={d.listing.photos[0].url} alt="" className="w-full h-full object-cover" />
                  ) : (
                    <Package className="w-5 h-5 text-slate-400" />
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium truncate">{d.listing.title}</p>
                  <p className="text-xs text-slate-400">
                    {d.myRole === 'owner' ? 'Anda pemilik tawaran' : 'Anda penawar'}
                    {d.relationLabel ? ` · ${d.relationLabel}` : ''}
                    {d.serialNo ? ` · ${d.serialNo}` : ''}
                  </p>
                </div>
                <span className={`text-[11px] px-2 py-1 rounded border ${DEAL_STATUS_COLORS[d.status] ?? ''}`}>
                  {DEAL_STATUS_LABELS[d.status] ?? d.status}
                </span>
              </Link>
            ))}
          </div>
        )
      )}

      {tab === 'pinjaman' && <MarketLedgerPanel />}
      {tab === 'rekening' && <MarketPaymentMethodsPanel />}
    </div>
  );
}
