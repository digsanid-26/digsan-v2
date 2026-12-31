'use client';

import { useMemo, useState } from 'react';
import { AlertTriangle } from 'lucide-react';

/* Shared participation-page renderer — used by /invest/[slug] (participant view) and
   /admin/invest/[id] preview tab. Math mirrors the API's invest-calc.util.ts.
   KP-15: syirkah framing — no equity, no valuation, no share appreciation. */

export interface InvestPayload {
  slug: string; title: string;
  sections: { type: string; sortOrder: number; config: any }[];
  variables: Record<string, number | string>;
  variableKinds?: Record<string, string>;
  stats: {
    kebutuhanModal: number | null; nisbahPenyerta: number | null; bagiHasilPoolTotal: number | null;
    funds: { category: string; percent: number; amount: number }[]; projection: any[];
  };
}

export const idr = (n: number | null | undefined) =>
  n == null ? '—' : new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(n);
export const pct = (n: number | null | undefined) => (n == null ? '—' : `${Number(n.toFixed(2))}%`);
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
/** A variable as investors should read it: Rp for money, % for percent. */
const fmtVar = (v: number | string | undefined, kind: string | undefined) => {
  if (v == null) return '—';
  if (typeof v !== 'number') return v;
  if (kind === 'money') return idr(v);
  if (kind === 'percent') return pct(v);
  return v.toLocaleString('id-ID');
};

const card = 'rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 p-6';
const h2 = 'text-lg font-bold text-slate-900 dark:text-white mb-3';

function renderMd(body: string): string {
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return body.split(/\r?\n/).map((line) => {
    const t = line.trim();
    const inline = (x: string) => esc(x).replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/\*([^*]+)\*/g, '<em>$1</em>')
      .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer" class="text-blue-500 underline">$1</a>');
    if (/^##\s/.test(t)) return `<h3 class="font-semibold mt-4 mb-1">${inline(t.slice(3))}</h3>`;
    if (/^[-*]\s/.test(t)) return `<li class="ml-5 list-disc">${inline(t.slice(2))}</li>`;
    if (!t) return '';
    return `<p class="my-2 leading-relaxed">${inline(t)}</p>`;
  }).join('\n');
}

function Calculator({ vars, projection }: { vars: Record<string, number | string>; projection: any[] }) {
  // KP-15 — kalkulator penyertaan syirkah: tidak ada equity, tidak ada nilai
  // saham yang tumbuh. Pokok kembali utuh di akhir akad; bagi hasil mengikuti
  // nisbah dan porsi penyerta dalam pool.
  const target = num(vars.kebutuhanModal);
  const [value, setValue] = useState<number>(Math.min(target ?? 0, 50_000_000) || 0);
  const max = target ?? 500_000_000;
  const step = Math.max(1, Math.round(max / 200));

  const calc = useMemo(() => {
    if (!target || !value) return null;
    const frac = value / target; // porsi dalam pool penyerta
    // Aturan sama dengan bagiHasilForShare di invest-calc.util.ts:
    // porsi pool × kumpulan bagi hasil tiap tahun.
    const pools = projection.map((y) => num(y.bagiHasilPool)).filter((x): x is number => x != null);
    const bagiHasil = pools.length ? frac * pools.reduce((a, b) => a + b, 0) : null;
    return {
      porsi: frac * 100,
      bagiHasil,
      pokok: value,
      total: bagiHasil != null ? value + bagiHasil : null,
    };
  }, [value, target, projection]);

  return (
    <div className="space-y-4">
      <div>
        <div className="flex justify-between text-sm mb-1">
          <span className="text-slate-500 dark:text-white/50">Jumlah penyertaan Anda</span>
          <span className="font-bold text-slate-900 dark:text-white">{idr(value)}</span>
        </div>
        <input type="range" min={step} max={max} step={step} value={value || step} onChange={(e) => setValue(Number(e.target.value))} className="w-full accent-blue-600" />
      </div>
      <div className={`grid grid-cols-2 gap-3 ${calc?.bagiHasil != null ? 'sm:grid-cols-4' : 'sm:grid-cols-2'}`}>
        {[
          ['Porsi dalam pool penyerta', calc ? pct(calc.porsi) : '—'],
          ['Pokok kembali (akhir akad)', calc ? idr(calc.pokok) : '—'],
          ...(calc?.bagiHasil != null ? [
            ['Proyeksi bagi hasil 5 thn', idr(calc.bagiHasil)],
            ['Total pengembalian', calc.total != null ? idr(calc.total) : '—'],
          ] : []),
        ].map(([l, v]) => (
          <div key={l as string} className="rounded-xl bg-slate-50 dark:bg-white/5 p-3 text-center">
            <p className="text-[11px] text-slate-400 dark:text-white/40">{l}</p>
            <p className="font-bold text-slate-900 dark:text-white mt-0.5">{v}</p>
          </div>
        ))}
      </div>
      <p className="text-[11px] text-slate-400 dark:text-white/40">
        Proyeksi bersifat ilustratif, bukan janji imbal hasil. Dalam syirkah, laba dibagi menurut nisbah
        yang disepakati dan kerugian ditanggung pemilik modal secara proporsional — pokok Anda tidak
        dijamin oleh siapa pun; tidak ada bagi hasil sebelum akumulasi rugi tahun-tahun awal tertutup.
      </p>
    </div>
  );
}

const CATEGORY: Record<string, string> = { product: 'Produk', marketing: 'Pemasaran', operations: 'Operasional', reserve: 'Cadangan' };

export function InvestSections({ data }: { data: InvestPayload }) {
  const { stats, variables: vars } = data;
  return (
    <>
      {data.sections.slice().sort((a, b) => a.sortOrder - b.sortOrder).map((s, i) => {
        const c = s.config ?? {};
        switch (s.type) {
          case 'hero':
            return (
              <div key={i} className={card + ' text-center !py-10'}>
                <h2 className="text-xl font-bold text-slate-900 dark:text-white">{c.headline ?? data.title}</h2>
                {c.subheadline && <p className="mt-2 text-slate-500 dark:text-white/60">{c.subheadline}</p>}
              </div>
            );
          case 'narrative':
            return (
              <div key={i} className={card}>
                {c.title && <h2 className={h2}>{c.title}</h2>}
                <div className="text-sm text-slate-600 dark:text-white/70" dangerouslySetInnerHTML={{ __html: renderMd(c.body ?? '') }} />
              </div>
            );
          case 'keyvalue':
            return (
              <div key={i} className={card}>
                {c.title && <h2 className={h2}>{c.title}</h2>}
                <dl className="divide-y divide-slate-100 dark:divide-white/10 text-sm">
                  {(c.rows ?? []).map((r: any, j: number) => (
                    <div key={j} className="flex justify-between py-2">
                      <dt className="text-slate-500 dark:text-white/50">{r.label}</dt>
                      <dd className="font-medium text-slate-900 dark:text-white">{r.key ? fmtVar(vars[r.key], data.variableKinds?.[r.key]) : r.value}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            );
          case 'stats':
            return (
              <div key={i} className={card}>
                {c.title && <h2 className={h2}>{c.title}</h2>}
                <div className={`grid grid-cols-2 gap-3 ${stats.bagiHasilPoolTotal != null ? 'sm:grid-cols-4' : 'sm:grid-cols-3'}`}>
                  {[
                    ['Kebutuhan modal', idr(stats.kebutuhanModal)],
                    ['Nisbah penyerta', pct(stats.nisbahPenyerta)],
                    ['Sisa untuk usaha', stats.nisbahPenyerta != null ? pct(100 - stats.nisbahPenyerta) : '—'],
                    ...(stats.bagiHasilPoolTotal != null ? [['Proyeksi bagi hasil pool 5 thn', idr(stats.bagiHasilPoolTotal)]] : []),
                  ].map(([l, v]) => (
                    <div key={l as string} className="rounded-xl bg-blue-50 dark:bg-blue-500/10 p-3 text-center">
                      <p className="text-[11px] text-slate-500 dark:text-white/50">{l}</p>
                      <p className="font-bold text-blue-700 dark:text-blue-300 mt-0.5">{v}</p>
                    </div>
                  ))}
                </div>
              </div>
            );
          case 'projection': {
            const withProfit = stats.projection.some((y: any) => y.netProfit != null);
            return (
              <div key={i} className={card}>
                {c.title && <h2 className={h2}>{c.title}</h2>}
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left text-xs text-slate-400 dark:text-white/40 border-b border-slate-100 dark:border-white/10">
                        <th className="py-2 pr-3">Tahun</th><th className="pr-3">Pengguna</th><th className="pr-3">Premium</th><th className="pr-3">Langganan</th><th className="pr-3">Iklan</th><th className={withProfit ? 'pr-3' : ''}>Total</th>
                        {withProfit && <><th className="pr-3">Laba bersih</th><th>Bagi hasil penyerta</th></>}
                      </tr>
                    </thead>
                    <tbody>
                      {stats.projection.map((y: any) => (
                        <tr key={y.year} className="border-b border-slate-50 dark:border-white/5">
                          <td className="py-2 pr-3 font-medium">Y{y.year}</td>
                          <td className="pr-3">{y.users?.toLocaleString('id-ID') ?? '—'}</td>
                          <td className="pr-3">{y.premiumUsers != null ? Math.round(y.premiumUsers).toLocaleString('id-ID') : '—'}</td>
                          <td className="pr-3">{idr(y.subscriptionRevenue)}</td>
                          <td className="pr-3">{idr(y.adRevenue)}</td>
                          <td className={`font-medium ${withProfit ? 'pr-3' : ''}`}>{idr(y.totalRevenue)}</td>
                          {withProfit && (
                            <>
                              <td className={`pr-3 ${y.netProfit != null && y.netProfit < 0 ? 'text-red-500' : ''}`}>{idr(y.netProfit)}</td>
                              <td>{idr(y.bagiHasilPool)}</td>
                            </>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          }
          case 'useOfFunds':
            return (
              <div key={i} className={card}>
                {c.title && <h2 className={h2}>{c.title}</h2>}
                <div className="space-y-3">
                  {stats.funds.map((f) => (
                    <div key={f.category}>
                      <div className="flex justify-between text-sm mb-1">
                        <span className="text-slate-600 dark:text-white/70">{CATEGORY[f.category] ?? f.category}</span>
                        <span className="font-medium text-slate-900 dark:text-white">{pct(f.percent)} · {idr(f.amount)}</span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-100 dark:bg-white/10 overflow-hidden">
                        <div className="h-full bg-blue-500 rounded-full" style={{ width: `${Math.min(100, f.percent)}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          case 'calculator':
            return (
              <div key={i} className={card}>
                <h2 className={h2}>{c.title ?? 'Kalkulator Penyertaan'}</h2>
                <Calculator vars={vars} projection={stats.projection} />
              </div>
            );
          case 'risk':
            return (
              <div key={i} className={card}>
                {c.title && <h2 className={h2}>{c.title}</h2>}
                <ul className="space-y-2 text-sm">
                  {(c.items ?? []).map((r: any, j: number) => (
                    <li key={j} className="flex gap-2">
                      <AlertTriangle size={15} className="text-amber-500 shrink-0 mt-0.5" />
                      <div><span className="font-medium text-slate-900 dark:text-white">{r.risk}</span>{r.mitigation && <span className="text-slate-500 dark:text-white/50"> — mitigasi: {r.mitigation}</span>}</div>
                    </li>
                  ))}
                </ul>
              </div>
            );
          case 'swot':
            return (
              <div key={i} className={card}>
                {c.title && <h2 className={h2}>{c.title}</h2>}
                <div className="grid sm:grid-cols-2 gap-3 text-sm">
                  {([['strengths', 'Kekuatan', 'bg-emerald-50'], ['weaknesses', 'Kelemahan', 'bg-rose-50'], ['opportunities', 'Peluang', 'bg-blue-50'], ['threats', 'Ancaman', 'bg-amber-50']] as const).map(([k, l, bg]) => (
                    <div key={k} className={`rounded-xl ${bg} dark:bg-white/5 p-4`}>
                      <p className="font-semibold text-slate-900 dark:text-white mb-1.5">{l}</p>
                      <ul className="space-y-1 text-slate-600 dark:text-white/60">
                        {(c[k] ?? []).map((it: string, j: number) => <li key={j} className="list-disc ml-4">{it}</li>)}
                      </ul>
                    </div>
                  ))}
                </div>
              </div>
            );
          case 'faq':
            return (
              <div key={i} className={card}>
                {c.title && <h2 className={h2}>{c.title}</h2>}
                <div className="space-y-3 text-sm">
                  {(c.items ?? []).map((f: any, j: number) => (
                    <details key={j} className="group">
                      <summary className="font-medium text-slate-900 dark:text-white cursor-pointer">{f.q}</summary>
                      <p className="mt-1 text-slate-500 dark:text-white/60 pl-1">{f.a}</p>
                    </details>
                  ))}
                </div>
              </div>
            );
          case 'contact':
            return (
              <div key={i} className={card + ' text-center'}>
                {c.title && <h2 className={h2}>{c.title}</h2>}
                {c.body && <p className="text-sm text-slate-500 dark:text-white/60 mb-3">{c.body}</p>}
                {/* KP-15 — href internal (mis. jalur koperasi) didahulukan dari mailto */}
                {c.href ? (
                  <a href={c.href} className="inline-block rounded-xl bg-emerald-600 text-white px-6 py-2.5 text-sm font-medium hover:bg-emerald-700">{c.buttonLabel ?? 'Selengkapnya'}</a>
                ) : c.email && <a href={`mailto:${c.email}`} className="inline-block rounded-xl bg-blue-600 text-white px-6 py-2.5 text-sm font-medium hover:bg-blue-700">{c.buttonLabel ?? 'Hubungi Kami'}</a>}
              </div>
            );
          default:
            return null;
        }
      })}
    </>
  );
}
