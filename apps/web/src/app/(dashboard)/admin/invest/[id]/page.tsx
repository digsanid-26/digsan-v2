'use client';

import { use, useEffect, useState } from 'react';
import Link from 'next/link';
import { useApi, useAuthApi } from '@/lib/hooks';
import { Plus, Trash2, X, ArrowUp, ArrowDown, Eye, EyeOff, Copy } from 'lucide-react';
import { inputCls, labelCls, btnPrimary, btnGhost, btnDanger, cardCls } from '../../cms/lib';
import { InvestSections, type InvestPayload } from '../../../invest/sections';
import AiAssist from '@/app/components/AiAssist';

/* INV-09 — full page editor: sections, variables, access, preview. */

const SECTION_TYPES: [string, string][] = [
  ['hero', 'Hero'], ['narrative', 'Narasi'], ['keyvalue', 'Term sheet'], ['stats', 'Statistik'],
  ['projection', 'Proyeksi'], ['useOfFunds', 'Alokasi dana'], ['calculator', 'Kalkulator'],
  ['risk', 'Risiko'], ['swot', 'SWOT'], ['faq', 'FAQ'], ['contact', 'Kontak'],
];
const TYPE_LABEL = Object.fromEntries(SECTION_TYPES);

const KNOWN_VARS: [string, string, string][] = [
  ['investmentAmount', 'money', 'Besar investasi yang ditawarkan (Rp)'],
  ['preMoneyValuation', 'money', 'Valuasi pre-money (Rp)'],
  ['futureValuationY5', 'money', 'Valuasi target tahun ke-5 — untuk kalkulator (Rp)'],
  ['usersY1', 'number', 'Pengguna tahun ke-1'], ['usersY2', 'number', 'Pengguna tahun ke-2'],
  ['usersY3', 'number', 'Pengguna tahun ke-3'], ['usersY4', 'number', 'Pengguna tahun ke-4'],
  ['usersY5', 'number', 'Pengguna tahun ke-5'],
  ['conversionRate', 'percent', 'Konversi ke premium (%)'],
  ['premiumPrice', 'money', 'Harga premium per bulan (Rp)'],
  ['clanShare', 'percent', 'Porsi premium tipe clan (%)'],
  ['clanPrice', 'money', 'Harga clan per bulan (Rp)'],
  ['adImpressionsPerUser', 'number', 'Impresi iklan per pengguna per bulan'],
  ['cpmRate', 'money', 'CPM iklan (Rp)'],
  ['netMarginY1', 'percent', 'Margin laba bersih tahun 1 (% dari pendapatan; negatif = rugi)'],
  ['netMarginY2', 'percent', 'Margin laba bersih tahun 2 (%)'],
  ['netMarginY3', 'percent', 'Margin laba bersih tahun 3 (%)'],
  ['netMarginY4', 'percent', 'Margin laba bersih tahun 4 (%)'],
  ['netMarginY5', 'percent', 'Margin laba bersih tahun 5 (%)'],
  ['dividendPayout', 'percent', 'Porsi laba bersih yang dibagikan sebagai dividen (%) — hanya setelah rugi awal tertutup'],
  ['useOfFunds.product', 'percent', 'Alokasi produk (%)'],
  ['useOfFunds.marketing', 'percent', 'Alokasi pemasaran (%)'],
  ['useOfFunds.operations', 'percent', 'Alokasi operasional (%)'],
  ['useOfFunds.reserve', 'percent', 'Alokasi cadangan (%)'],
];

const tabCls = (on: boolean) => `px-4 py-2 rounded-xl text-sm font-medium transition-colors ${on ? 'bg-blue-600 text-white' : 'text-slate-500 dark:text-white/50 hover:bg-slate-100 dark:hover:bg-white/5'}`;

export default function AdminInvestEditorPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data: page, loading, refetch } = useApi<any>(`/admin/invest/pages/${id}`);
  const { request } = useAuthApi();
  const [tab, setTab] = useState<'sections' | 'variables' | 'access' | 'preview'>('sections');
  const [msg, setMsg] = useState('');

  if (loading || !page) return <p className="text-sm text-slate-400 p-6">Memuat…</p>;

  const patch = async (body: any) => {
    await request(`/admin/invest/pages/${id}`, { method: 'PATCH', body: JSON.stringify(body) });
    refetch();
  };

  return (
    <div className="max-w-4xl space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div>
          <Link href="/admin/invest" className="text-xs text-slate-400 hover:text-slate-600">&larr; semua halaman</Link>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">{page.title}</h1>
          <p className="text-xs text-slate-400 dark:text-white/40">/invest/{page.slug} · status {page.status}</p>
        </div>
        <div className="flex gap-2">
          {page.status !== 'PUBLISHED'
            ? <button onClick={() => patch({ status: 'PUBLISHED' })} className={btnPrimary}>Terbitkan</button>
            : <button onClick={() => patch({ status: 'DRAFT' })} className={btnGhost}>Tarik ke draft</button>}
          {page.status !== 'ARCHIVED' && <button onClick={() => patch({ status: 'ARCHIVED' })} className={btnGhost}>Arsipkan</button>}
        </div>
      </div>

      <div className="flex gap-1.5 flex-wrap">
        {(['sections', 'variables', 'access', 'preview'] as const).map((t) => (
          <button key={t} onClick={() => setTab(t)} className={tabCls(tab === t)}>
            {t === 'sections' ? 'Section' : t === 'variables' ? 'Variabel' : t === 'access' ? `Akses (${page.access?.length ?? 0})` : 'Pratinjau'}
          </button>
        ))}
      </div>

      {msg && <p className="text-sm text-emerald-600 dark:text-emerald-400">{msg}</p>}

      {tab === 'sections' && <SectionsTab id={id} page={page} refetch={refetch} />}
      {tab === 'variables' && <VariablesTab id={id} page={page} refetch={refetch} />}
      {tab === 'access' && <AccessTab id={id} page={page} refetch={refetch} />}
      {tab === 'preview' && <PreviewTab id={id} />}
    </div>
  );
}

// ─── Sections tab ──────────────────────────────────────────

function SectionsTab({ id, page, refetch }: { id: string; page: any; refetch: () => void }) {
  const { request } = useAuthApi();
  const [sections, setSections] = useState<any[]>(page.sections);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { setSections(page.sections); setDirty(false); }, [page.sections]);

  const upd = (i: number, patch: any) => {
    setSections(sections.map((s, j) => (j === i ? { ...s, ...patch } : s)));
    setDirty(true);
  };
  const updCfg = (i: number, cfgPatch: any) => {
    setSections(sections.map((s, j) => (j === i ? { ...s, config: { ...s.config, ...cfgPatch } } : s)));
    setDirty(true);
  };
  const move = (i: number, dir: -1 | 1) => {
    const arr = [...sections];
    const j = i + dir;
    if (j < 0 || j >= arr.length) return;
    [arr[i], arr[j]] = [arr[j], arr[i]];
    setSections(arr.map((s, k) => ({ ...s, sortOrder: k })));
    setDirty(true);
  };

  const save = async () => {
    setBusy(true); setError('');
    try {
      await request(`/admin/invest/pages/${id}/sections`, {
        method: 'PUT',
        body: JSON.stringify({ sections: sections.map((s, k) => ({ type: s.type, sortOrder: k, hidden: !!s.hidden, config: s.config ?? {} })) }),
      });
      setDirty(false);
      refetch();
    } catch (e: any) { setError(e.message); } finally { setBusy(false); }
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-xs text-slate-400 dark:text-white/40">Susun section — urutan di sini adalah urutan tampil ke investor.</p>
        <div className="flex gap-2 items-center">
          <select className={inputCls + ' !w-auto !py-1.5 text-xs'} value="" onChange={(e) => {
            if (!e.target.value) return;
            setSections([...sections, { type: e.target.value, sortOrder: sections.length, hidden: false, config: {} }]);
            setDirty(true);
          }}>
            <option value="">+ tambah section…</option>
            {SECTION_TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
          <button onClick={save} disabled={!dirty || busy} className={btnPrimary}>{busy ? 'Menyimpan…' : dirty ? 'Simpan susunan' : 'Tersimpan'}</button>
        </div>
      </div>
      {error && <p className="text-sm text-red-500">{error}</p>}

      {sections.map((s, i) => (
        <div key={i} className={cardCls + (s.hidden ? ' opacity-60' : '')}>
          <div className="flex items-center gap-2 mb-3">
            <span className="text-xs font-semibold px-2 py-0.5 rounded bg-blue-100 text-blue-700 dark:bg-blue-500/10 dark:text-blue-400">{TYPE_LABEL[s.type] ?? s.type}</span>
            <div className="flex items-center gap-1 ml-auto">
              <button onClick={() => move(i, -1)} className={btnGhost}><ArrowUp size={13} /></button>
              <button onClick={() => move(i, 1)} className={btnGhost}><ArrowDown size={13} /></button>
              <button onClick={() => upd(i, { hidden: !s.hidden })} className={btnGhost}>{s.hidden ? <EyeOff size={13} /> : <Eye size={13} />}</button>
              <button onClick={() => { setSections(sections.filter((_, j) => j !== i)); setDirty(true); }} className={btnDanger}><Trash2 size={13} /></button>
            </div>
          </div>
          <SectionEditor section={s} onCfg={(p) => updCfg(i, p)} />
        </div>
      ))}
      {sections.length === 0 && <p className="text-sm text-slate-400 dark:text-white/40">Belum ada section — tambahkan lewat menu di atas.</p>}
    </div>
  );
}

function Field({ label, value, onChange, textarea, placeholder }: { label: string; value: string; onChange: (v: string) => void; textarea?: boolean; placeholder?: string }) {
  return (
    <div>
      <label className={labelCls}>{label}</label>
      {textarea
        ? <textarea rows={4} className={inputCls} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
        : <input className={inputCls} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />}
    </div>
  );
}

function LinesEditor({ label, items, onChange, placeholder }: { label: string; items: string[]; onChange: (v: string[]) => void; placeholder?: string }) {
  return (
    <div>
      <label className={labelCls}>{label} — satu per baris</label>
      <textarea rows={3} className={inputCls} value={(items ?? []).join('\n')} placeholder={placeholder}
        onChange={(e) => onChange(e.target.value.split('\n').map((x) => x.trim()).filter(Boolean))} />
    </div>
  );
}

function PairsEditor({ label, items, keys, onChange }: { label: string; items: any[]; keys: [string, string][]; onChange: (v: any[]) => void }) {
  return (
    <div>
      <label className={labelCls}>{label}</label>
      <div className="space-y-2">
        {items.map((it, j) => (
          <div key={j} className="flex gap-2 items-start">
            {keys.map(([k, ph]) => (
              <input key={k} className={inputCls + ' flex-1'} value={it[k] ?? ''} placeholder={ph}
                onChange={(e) => onChange(items.map((x, m) => (m === j ? { ...x, [k]: e.target.value } : x)))} />
            ))}
            <button onClick={() => onChange(items.filter((_, m) => m !== j))} className={btnDanger + ' mt-1'}><X size={13} /></button>
          </div>
        ))}
        <button onClick={() => onChange([...items, {}])} className={btnGhost + ' text-xs flex items-center gap-1'}><Plus size={12} /> tambah baris</button>
      </div>
    </div>
  );
}

function SectionEditor({ section, onCfg }: { section: any; onCfg: (p: any) => void }) {
  const c = section.config ?? {};
  switch (section.type) {
    case 'hero':
      return (
        <div className="space-y-2">
          <Field label="Headline" value={c.headline ?? ''} onChange={(v) => onCfg({ headline: v })} />
          <Field label="Subheadline" value={c.subheadline ?? ''} onChange={(v) => onCfg({ subheadline: v })} />
        </div>
      );
    case 'narrative':
      return (
        <div className="space-y-2">
          <Field label="Judul" value={c.title ?? ''} onChange={(v) => onCfg({ title: v })} />
          <AiAssist actions={[{
            label: 'Draf dengan AI', taskKey: 'invest.section.draft', kind: 'text',
            vars: () => ({ section: c.title || 'narasi', konteks: 'dokumen penawaran investasi Digsan — platform silsilah keluarga' }),
            apply: (t) => onCfg({ body: t }),
          }]} />
          <p className="text-[10px] text-slate-400">AI tidak bisa menulis angka — rujuk angka lewat placeholder variabel, mis. {'{{investment}}'}; sistem yang mengisinya.</p>
          <Field label="Isi — markdown sederhana" value={c.body ?? ''} onChange={(v) => onCfg({ body: v })} textarea placeholder="## Subjudul&#10;Teks **tebal** dan - daftar" />
        </div>
      );
    case 'keyvalue':
      return (
        <div className="space-y-2">
          <Field label="Judul" value={c.title ?? ''} onChange={(v) => onCfg({ title: v })} />
          <PairsEditor label="Baris — isi Value langsung, atau Key variabel (mis. investmentAmount) agar diambil dari tab Variabel" items={c.rows ?? []} keys={[['label', 'Label'], ['value', 'Value'], ['key', 'Key variabel (opsional)']]} onChange={(v) => onCfg({ rows: v })} />
        </div>
      );
    case 'risk':
      return (
        <div className="space-y-2">
          <Field label="Judul" value={c.title ?? ''} onChange={(v) => onCfg({ title: v })} />
          <AiAssist actions={[{
            label: 'Tinjau risiko dengan AI', taskKey: 'invest.risk.review', kind: 'text',
            vars: () => ({ naskah: (c.items ?? []).map((x: any) => `${x.risk ?? ''} — ${x.mitigation ?? ''}`).join('; ') || '(belum ada)', konteks: 'platform silsilah keluarga Indonesia' }),
            apply: (t) => {
              const rows = t.split(String.fromCharCode(10)).map((x) => x.trim()).filter((x) => x.length > 8)
                .map((line) => ({ risk: line.replace(/^[-•*]\s*/, '').slice(0, 200), mitigation: '(lengkapi mitigasi)' }));
              if (rows.length > 0) onCfg({ items: [...(c.items ?? []), ...rows] });
            },
          }]} />
          <PairsEditor label="Risiko & mitigasi" items={c.items ?? []} keys={[['risk', 'Risiko'], ['mitigation', 'Mitigasi']]} onChange={(v) => onCfg({ items: v })} />
        </div>
      );
    case 'swot':
      return (
        <div className="space-y-2">
          <Field label="Judul" value={c.title ?? ''} onChange={(v) => onCfg({ title: v })} />
          <div className="grid sm:grid-cols-2 gap-2">
            <LinesEditor label="Kekuatan" items={c.strengths ?? []} onChange={(v) => onCfg({ strengths: v })} />
            <LinesEditor label="Kelemahan" items={c.weaknesses ?? []} onChange={(v) => onCfg({ weaknesses: v })} />
            <LinesEditor label="Peluang" items={c.opportunities ?? []} onChange={(v) => onCfg({ opportunities: v })} />
            <LinesEditor label="Ancaman" items={c.threats ?? []} onChange={(v) => onCfg({ threats: v })} />
          </div>
        </div>
      );
    case 'faq':
      return (
        <div className="space-y-2">
          <Field label="Judul" value={c.title ?? ''} onChange={(v) => onCfg({ title: v })} />
          <AiAssist actions={[{
            label: 'Usulkan FAQ dengan AI', taskKey: 'invest.faq.suggest', kind: 'text',
            vars: () => ({ konteks: 'penawaran investasi pengembangan platform silsilah keluarga Digsan' }),
            apply: (t) => {
              const items = [];
              let q = '';
              for (const line of t.split(String.fromCharCode(10))) {
                const trim = line.trim();
                if (/^T[:.]/.test(trim)) q = trim.replace(/^T[:.]\s*/, '');
                else if (/^J[:.]/.test(trim) && q) { items.push({ q, a: trim.replace(/^J[:.]\s*/, '') }); q = ''; }
              }
              if (items.length > 0) onCfg({ items: [...(c.items ?? []), ...items] });
            },
          }]} />
          <PairsEditor label="Tanya-jawab" items={c.items ?? []} keys={[['q', 'Pertanyaan'], ['a', 'Jawaban']]} onChange={(v) => onCfg({ items: v })} />
        </div>
      );
    case 'contact':
      return (
        <div className="space-y-2">
          <Field label="Judul" value={c.title ?? ''} onChange={(v) => onCfg({ title: v })} />
          <Field label="Teks" value={c.body ?? ''} onChange={(v) => onCfg({ body: v })} />
          <div className="grid grid-cols-2 gap-2">
            <Field label="Email" value={c.email ?? ''} onChange={(v) => onCfg({ email: v })} />
            <Field label="Label tombol" value={c.buttonLabel ?? ''} onChange={(v) => onCfg({ buttonLabel: v })} placeholder="Hubungi Kami" />
          </div>
        </div>
      );
    default:
      // stats/projection/useOfFunds/calculator — dihitung dari variabel, hanya judul yang bisa diatur
      return (
        <div className="space-y-2">
          <Field label="Judul" value={c.title ?? ''} onChange={(v) => onCfg({ title: v })} />
          <p className="text-xs text-slate-400 dark:text-white/40">Konten section ini dihitung otomatis dari tab Variabel.</p>
        </div>
      );
  }
}

// ─── Variables tab ─────────────────────────────────────────

function VariablesTab({ id, page, refetch }: { id: string; page: any; refetch: () => void }) {
  const { request } = useAuthApi();
  const [vars, setVars] = useState<any[]>(page.variables);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  useEffect(() => { setVars(page.variables); }, [page.variables]);

  const save = async () => {
    setBusy(true); setError(''); setSaved(false);
    try {
      await request(`/admin/invest/pages/${id}/variables`, {
        method: 'PUT',
        body: JSON.stringify({ variables: vars.filter((v) => v.key?.trim()).map((v) => ({ key: v.key.trim(), kind: v.kind, value: String(v.value ?? '') })) }),
      });
      setSaved(true);
      refetch();
    } catch (e: any) { setError(e.message); } finally { setBusy(false); }
  };

  const addKnown = (key: string) => {
    const k = KNOWN_VARS.find(([kk]) => kk === key);
    if (!k || vars.some((v) => v.key === key)) return;
    setVars([...vars, { key: k[0], kind: k[1], value: '' }]);
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <p className="text-xs text-slate-400 dark:text-white/40 max-w-lg">
          Satu sumber angka — statistik, proyeksi, alokasi dana, dan kalkulator semuanya dihitung dari sini. Kosongkan nilai untuk menampilkan “—”.
        </p>
        <div className="flex gap-2 items-center">
          <select className={inputCls + ' !w-auto !py-1.5 text-xs'} value="" onChange={(e) => { addKnown(e.target.value); e.target.value = ''; }}>
            <option value="">+ variabel dikenal…</option>
            {KNOWN_VARS.filter(([k]) => !vars.some((v) => v.key === k)).map(([k, , desc]) => <option key={k} value={k}>{k} — {desc}</option>)}
          </select>
          <button onClick={() => setVars([...vars, { key: '', kind: 'text', value: '' }])} className={btnGhost + ' text-xs'}>+ kustom</button>
          <button onClick={save} disabled={busy} className={btnPrimary}>{busy ? 'Menyimpan…' : 'Simpan variabel'}</button>
        </div>
      </div>
      {error && <p className="text-sm text-red-500">{error}</p>}
      {saved && <p className="text-sm text-emerald-600 dark:text-emerald-400">Tersimpan.</p>}

      <div className={cardCls + ' !p-0 overflow-hidden'}>
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-slate-400 dark:text-white/40 border-b border-slate-100 dark:border-white/10">
              <th className="p-3">Key</th><th className="p-3">Jenis</th><th className="p-3">Nilai</th><th className="p-3 w-10"></th>
            </tr>
          </thead>
          <tbody>
            {vars.map((v, i) => (
              <tr key={i} className="border-b border-slate-50 dark:border-white/5">
                <td className="p-2">
                  <input className={inputCls + ' font-mono text-xs'} value={v.key} onChange={(e) => setVars(vars.map((x, j) => (j === i ? { ...x, key: e.target.value } : x)))} />
                  {KNOWN_VARS.find(([k]) => k === v.key)?.[2] && <p className="text-[10px] text-slate-400 mt-0.5 px-1">{KNOWN_VARS.find(([k]) => k === v.key)![2]}</p>}
                </td>
                <td className="p-2">
                  <select className={inputCls + ' !w-auto'} value={v.kind} onChange={(e) => setVars(vars.map((x, j) => (j === i ? { ...x, kind: e.target.value } : x)))}>
                    {['money', 'percent', 'number', 'text', 'date'].map((k) => <option key={k} value={k}>{k}</option>)}
                  </select>
                </td>
                <td className="p-2"><input className={inputCls} value={v.value ?? ''} onChange={(e) => setVars(vars.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)))} placeholder={v.kind === 'money' ? '2000000000' : ''} /></td>
                <td className="p-2"><button onClick={() => setVars(vars.filter((_, j) => j !== i))} className={btnDanger}><Trash2 size={13} /></button></td>
              </tr>
            ))}
            {vars.length === 0 && <tr><td colSpan={4} className="p-6 text-center text-sm text-slate-400">Belum ada variabel.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ─── Access tab ────────────────────────────────────────────

function AccessTab({ id, page, refetch }: { id: string; page: any; refetch: () => void }) {
  const { request } = useAuthApi();
  const [form, setForm] = useState({ email: '', name: '', password: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [issued, setIssued] = useState<{ email: string; password: string } | null>(null);

  const grant = async () => {
    setBusy(true); setError(''); setIssued(null);
    try {
      const res = await request(`/admin/invest/pages/${id}/access`, { method: 'POST', body: JSON.stringify({ email: form.email, name: form.name || undefined, password: form.password || undefined }) });
      const json = res as any;
      if (json?.initialPassword) setIssued({ email: form.email, password: json.initialPassword });
      setForm({ email: '', name: '', password: '' });
      refetch();
    } catch (e: any) { setError(e.message); } finally { setBusy(false); }
  };

  return (
    <div className="space-y-4 max-w-lg">
      <p className="text-xs text-slate-400 dark:text-white/40">
        Hanya akun tercantum yang bisa membuka halaman ini — orang lain mendapat 404, seolah halaman tidak ada. Bila email belum punya akun, akun investor baru dibuat dan password awalnya tampil <strong>sekali</strong>.
      </p>

      {issued && (
        <div className="rounded-xl border border-amber-300 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10 p-4">
          <p className="text-sm font-medium text-amber-800 dark:text-amber-300">Akun baru dibuat — catat password ini sekarang:</p>
          <div className="flex items-center gap-2 mt-2 font-mono text-sm">
            <span>{issued.email}</span> · <span className="font-bold select-all">{issued.password}</span>
            <button onClick={() => navigator.clipboard.writeText(issued.password)} className={btnGhost}><Copy size={13} /></button>
          </div>
        </div>
      )}

      <div className={cardCls + ' space-y-2'}>
        <Field label="Email investor *" value={form.email} onChange={(v) => setForm({ ...form, email: v })} placeholder="investor@example.com" />
        <div className="grid grid-cols-2 gap-2">
          <Field label="Nama (untuk akun baru)" value={form.name} onChange={(v) => setForm({ ...form, name: v })} />
          <Field label="Password awal (opsional)" value={form.password} onChange={(v) => setForm({ ...form, password: v })} placeholder="otomatis bila kosong" />
        </div>
        {error && <p className="text-sm text-red-500">{error}</p>}
        <div className="flex justify-end">
          <button onClick={grant} disabled={busy || !form.email.trim()} className={btnPrimary}>{busy ? 'Memproses…' : 'Beri akses'}</button>
        </div>
      </div>

      <div className="space-y-2">
        {(page.access ?? []).map((a: any) => (
          <div key={a.id} className={cardCls + ' !py-3 flex items-center gap-3'}>
            <div className="flex-1">
              <p className="text-sm font-medium text-slate-900 dark:text-white">{a.user?.name ?? '—'}</p>
              <p className="text-xs text-slate-400">{a.user?.email}</p>
            </div>
            <button onClick={async () => { if (confirm(`Cabut akses ${a.user?.email}?`)) { await request(`/admin/invest/access/${a.id}`, { method: 'DELETE' }); refetch(); } }} className={btnDanger}>Cabut</button>
          </div>
        ))}
        {(page.access ?? []).length === 0 && <p className="text-sm text-slate-400 dark:text-white/40">Belum ada investor yang tercantum.</p>}
      </div>
    </div>
  );
}

// ─── Preview tab ───────────────────────────────────────────

function PreviewTab({ id }: { id: string }) {
  const { data, loading, error } = useApi<InvestPayload>(`/admin/invest/pages/${id}/render`);
  if (loading) return <p className="text-sm text-slate-400">Memuat pratinjau…</p>;
  if (error || !data) return <p className="text-sm text-red-500">{error ?? 'Gagal memuat'}</p>;
  return (
    <div className="space-y-4">
      <p className="text-xs text-slate-400 dark:text-white/40">Persis seperti yang dilihat investor — termasuk nilai terhitung.</p>
      <InvestSections data={data} />
    </div>
  );
}
