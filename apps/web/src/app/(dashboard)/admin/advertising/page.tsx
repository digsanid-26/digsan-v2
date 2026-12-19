'use client';

import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/components/providers/auth-provider';
import { useRouter } from 'next/navigation';
import { getTokens } from '@/lib/auth';
import { mediaUrl } from '@/lib/media';
import AdPromptBuilder, { EMPTY_BRIEF, type AdBrief, type Compiled } from '@/app/components/AdPromptBuilder';
import {
  Megaphone,
  Plus,
  Trash2,
  Edit,
  Image as ImageIcon,
  Wand2,
  LayoutGrid,
  DollarSign,
  Eye,
  X,
  Check,
  Calendar,
  Link2,
  Loader2,
  Upload,
} from 'lucide-react';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api';

async function apiRequest(endpoint: string, options: RequestInit = {}) {
  const tokens = getTokens();
  const res = await fetch(`${API_URL}${endpoint}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(tokens ? { Authorization: `Bearer ${tokens.accessToken}` } : {}),
      ...options.headers,
    },
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((json as any).message || `HTTP ${res.status}`);
  return (json as any).data ?? json;
}

// ─── Types ──────────────────────────────────────────────────

interface AdSpot {
  id: string;
  key: string;
  label: string;
  description?: string;
  page: string;
  position: string;
  aspectRatio: string;
  maxSlots: number;
  deviceMode: string;
  isActive: boolean;
  assignments?: any[];
}

interface AdBanner {
  id: string;
  title: string;
  imageUrl: string;
  linkUrl?: string;
  aspectRatio: string;
  isAiGenerated: boolean;
  aiPrompt?: string;
  createdBy?: { id: string; name: string };
  createdAt: string;
}

interface AdAssignment {
  id: string;
  spotId: string;
  bannerId: string;
  startDate: string;
  endDate?: string;
  rate?: number;
  discountRole?: string;
  isActive: boolean;
  spot?: AdSpot;
  banner?: AdBanner;
}

interface Stats {
  totals: {
    spots: number;
    banners: number;
    assignments: number;
    activeAssignments: number;
    totalRevenue: number;
  };
  spots: any[];
}

// ─── Main Page ──────────────────────────────────────────────

export default function AdminAdvertisingPage() {
  const { user } = useAuth();
  const router = useRouter();
  const isAdmin = user?.roles?.includes('admin') || user?.roles?.includes('super_admin');
  const [tab, setTab] = useState<'dashboard' | 'builder' | 'manager' | 'presets'>('dashboard');

  useEffect(() => {
    if (user && !isAdmin) router.replace('/dashboard');
  }, [user, isAdmin, router]);

  if (!isAdmin) return null;

  const tabs = [
    { id: 'dashboard' as const, label: 'Dashboard', icon: LayoutGrid },
    { id: 'builder' as const, label: 'Ads Builder', icon: Wand2 },
    { id: 'manager' as const, label: 'Ads Manager', icon: Megaphone },
    { id: 'presets' as const, label: 'Preset Prompt', icon: ImageIcon },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Advertising</h1>
        <p className="text-slate-500 dark:text-white/40 mt-1">Kelola spot iklan, banner, dan assignment</p>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 p-1 rounded-xl bg-slate-100 dark:bg-white/5 w-fit">
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
              tab === t.id
                ? 'bg-white dark:bg-white/10 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-500 dark:text-white/50 hover:text-slate-700 dark:hover:text-white/70'
            }`}
          >
            <t.icon size={16} />
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'dashboard' && <DashboardTab />}
      {tab === 'builder' && <BuilderTab />}
      {tab === 'manager' && <ManagerTab />}
      {tab === 'presets' && <PresetsTab />}
    </div>
  );
}

// ─── Dashboard Tab ──────────────────────────────────────────

function DashboardTab() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(true);
  const [spots, setSpots] = useState<AdSpot[]>([]);
  const [showSpotForm, setShowSpotForm] = useState(false);

  const loadStats = useCallback(async () => {
    try {
      const data = await apiRequest('/admin/ads/stats');
      setStats(data);
    } catch (err) {
      console.error('Failed to load stats:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  const loadSpots = useCallback(async () => {
    try {
      const data = await apiRequest('/admin/ads/spots');
      setSpots(data);
    } catch (err) {
      console.error('Failed to load spots:', err);
    }
  }, []);

  useEffect(() => {
    loadStats();
    loadSpots();
  }, [loadStats, loadSpots]);

  if (loading) return <div className="text-slate-500 dark:text-white/50 text-sm">Loading...</div>;

  const statCards = [
    { label: 'Total Spot', value: stats?.totals.spots ?? 0, icon: LayoutGrid, color: 'text-blue-500' },
    { label: 'Total Banner', value: stats?.totals.banners ?? 0, icon: ImageIcon, color: 'text-emerald-500' },
    { label: 'Active Assignments', value: stats?.totals.activeAssignments ?? 0, icon: Check, color: 'text-amber-500' },
    { label: 'Total Revenue', value: `Rp ${(stats?.totals.totalRevenue ?? 0).toLocaleString('id-ID')}`, icon: DollarSign, color: 'text-rose-500' },
  ];

  return (
    <div className="space-y-6">
      {/* Stat cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {statCards.map((s) => (
          <div key={s.label} className="rounded-xl border p-4 bg-white border-slate-200 dark:bg-white/[0.03] dark:border-white/10">
            <div className="flex items-center gap-2 mb-2">
              <s.icon size={18} className={s.color} />
              <span className="text-xs text-slate-500 dark:text-white/50">{s.label}</span>
            </div>
            <p className="text-xl font-bold text-slate-900 dark:text-white">{s.value}</p>
          </div>
        ))}
      </div>

      {/* Spots list */}
      <div className="rounded-xl border bg-white border-slate-200 dark:bg-white/[0.03] dark:border-white/10">
        <div className="flex items-center justify-between p-4 border-b border-slate-200 dark:border-white/10">
          <h2 className="font-semibold text-slate-900 dark:text-white">Ad Spots</h2>
          <button
            onClick={() => setShowSpotForm(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-blue-600 text-white hover:bg-blue-500"
          >
            <Plus size={14} /> Tambah Spot
          </button>
        </div>
        <div className="divide-y divide-slate-100 dark:divide-white/5">
          {spots.length === 0 ? (
            <p className="p-4 text-sm text-slate-400 dark:text-white/40">Belum ada spot. Buat spot pertama Anda.</p>
          ) : (
            spots.map((spot) => (
              <div key={spot.id} className="flex items-center justify-between p-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-sm font-medium text-slate-900 dark:text-white">{spot.key}</span>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-medium ${spot.isActive ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300' : 'bg-slate-100 text-slate-500 dark:bg-white/5 dark:text-white/40'}`}>
                      {spot.isActive ? 'Active' : 'Inactive'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-white/50 mt-0.5">
                    {spot.label} — {spot.page} / {spot.position} — {spot.aspectRatio} — {spot.deviceMode === 'desktop' ? 'Desktop' : spot.deviceMode === 'mobile' ? 'Mobile' : 'All Device'}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-slate-400 dark:text-white/40">{spot.assignments?.length || 0} banner</span>
                  <button
                    onClick={() => { if (confirm('Hapus spot ini?')) { apiRequest(`/admin/ads/spots/${spot.id}`, { method: 'DELETE' }).then(() => loadSpots()); } }}
                    className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/10"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {showSpotForm && (
        <SpotFormModal
          onClose={() => setShowSpotForm(false)}
          onSaved={() => { setShowSpotForm(false); loadSpots(); }}
        />
      )}
    </div>
  );
}

// ─── Spot Form Modal ────────────────────────────────────────

function SpotFormModal({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState({ key: '', label: '', description: '', page: 'dashboard', position: 'default', aspectRatio: '1:1', maxSlots: 1, deviceMode: 'all' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const inputCls = 'w-full px-3 py-2 rounded-lg text-sm outline-none border bg-white border-slate-200 text-slate-900 focus:border-blue-400 dark:bg-[#0a0e1a] dark:border-white/15 dark:text-white';

  const handleSave = async () => {
    setSaving(true);
    setError('');
    try {
      await apiRequest('/admin/ads/spots', {
        method: 'POST',
        body: JSON.stringify(form),
      });
      onSaved();
    } catch (err: any) {
      setError(err.message || 'Gagal menyimpan');
    }
    setSaving(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#0a0e1a] border border-slate-200 dark:border-white/10 p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="font-semibold text-slate-900 dark:text-white">Tambah Ad Spot</h3>
          <button onClick={onClose} className="p-1 rounded-full text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10"><X size={18} /></button>
        </div>
        <div className="space-y-3">
          <div>
            <label className="block text-xs text-slate-500 dark:text-white/50 mb-1">Key (unique)</label>
            <input value={form.key} onChange={(e) => setForm({ ...form, key: e.target.value })} placeholder="mis. dash-in" className={inputCls} />
          </div>
          <div>
            <label className="block text-xs text-slate-500 dark:text-white/50 mb-1">Label</label>
            <input value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} placeholder="mis. Dashboard Info Banner" className={inputCls} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-500 dark:text-white/50 mb-1">Page</label>
              <select value={form.page} onChange={(e) => setForm({ ...form, page: e.target.value })} className={inputCls}>
                <option value="dashboard">dashboard</option>
                <option value="tree">tree</option>
                <option value="family">family</option>
                <option value="profile">profile</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-500 dark:text-white/50 mb-1">Position</label>
              <select value={form.position} onChange={(e) => setForm({ ...form, position: e.target.value })} className={inputCls}>
                <option value="default">default</option>
                <option value="sidebar-left">sidebar-left</option>
                <option value="top-left">top-left</option>
                <option value="footer">footer</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-500 dark:text-white/50 mb-1">Aspect Ratio</label>
              <select value={form.aspectRatio} onChange={(e) => setForm({ ...form, aspectRatio: e.target.value })} className={inputCls}>
                <option value="1:1">1:1</option>
                <option value="3:1">3:1</option>
                <option value="1:2">1:2</option>
                <option value="1:3">1:3</option>
                <option value="16:9">16:9</option>
                <option value="9:16">9:16</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-500 dark:text-white/50 mb-1">Max Slots</label>
              <input type="number" min={1} value={form.maxSlots} onChange={(e) => setForm({ ...form, maxSlots: parseInt(e.target.value) || 1 })} className={inputCls} />
            </div>
          </div>
          <div>
            <label className="block text-xs text-slate-500 dark:text-white/50 mb-1">Device Mode</label>
            <select value={form.deviceMode} onChange={(e) => setForm({ ...form, deviceMode: e.target.value })} className={inputCls}>
              <option value="all">All Device</option>
              <option value="desktop">Desktop Only</option>
              <option value="mobile">Mobile Only (Tablet & Smartphone)</option>
            </select>
          </div>
          {error && <p className="text-xs text-rose-500">{error}</p>}
        </div>
        <div className="flex gap-2 justify-end">
          <button onClick={onClose} className="px-4 py-2 rounded-lg text-sm font-medium border border-slate-200 dark:border-white/15 text-slate-600 dark:text-white/60 hover:bg-slate-50 dark:hover:bg-white/5">Batal</button>
          <button onClick={handleSave} disabled={saving} className="px-4 py-2 rounded-lg text-sm font-medium bg-blue-600 text-white hover:bg-blue-500 disabled:opacity-50">
            {saving ? 'Menyimpan...' : 'Simpan'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Ads Builder Tab ────────────────────────────────────────

function BuilderTab() {
  const [prompt, setPrompt] = useState('');
  const [includeText, setIncludeText] = useState(false);
  const [textContent, setTextContent] = useState('');
  const [fontFamily, setFontFamily] = useState('');
  const [colorScheme, setColorScheme] = useState('');
  const [aspectRatio, setAspectRatio] = useState('1:1');
  const [style, setStyle] = useState('');
  const [model, setModel] = useState('google/gemini-2.5-flash-image');
  const [attachments, setAttachments] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [result, setResult] = useState<{ imageUrl: string; baseImageUrl?: string; prompt: string; generationId?: string } | null>(null);
  // AI-27: mode berpanduan (default) atau prompt bebas (lama)
  const [builderMode, setBuilderMode] = useState<'guided' | 'free'>('guided');
  const [brief, setBrief] = useState<AdBrief>(EMPTY_BRIEF);
  const [spotId, setSpotId] = useState('');
  const [compiled, setCompiled] = useState<Compiled | null>(null);
  const [reOverlaying, setReOverlaying] = useState(false);
  // AI-30: ide singkat -> brief, perintah perbaikan, dan variasi sekali klik
  const [idea, setIdea] = useState('');
  const [enhancing, setEnhancing] = useState(false);
  const [refineCmd, setRefineCmd] = useState('');
  const [refining, setRefining] = useState(false);
  const [variations, setVariations] = useState<{ imageUrl: string; baseImageUrl: string; knob: string }[] | null>(null);
  // AI-32: resep, feedback jempol, galeri
  const [recipes, setRecipes] = useState<{ id: string; label: string; briefPatch: any; exampleUrl?: string | null }[]>([]);
  const [recipeName, setRecipeName] = useState('');
  const [savingRecipe, setSavingRecipe] = useState(false);
  const [feedback, setFeedback] = useState<0 | 1 | -1>(0);
  const [gallery, setGallery] = useState<{ id: string; url: string; prompt?: string | null; createdAt: string }[]>([]);
  const [showGallery, setShowGallery] = useState(false);
  const [generatingVars, setGeneratingVars] = useState(false);
  const blocked = (compiled?.issues ?? []).some((i) => i.level === 'block');
  const canGenerate = builderMode === 'guided' ? !!brief.subject.trim() && !blocked : !!prompt.trim();
  const [error, setError] = useState('');
  const [bannerTitle, setBannerTitle] = useState('');
  const [bannerLink, setBannerLink] = useState('');
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');

  const inputCls = 'w-full px-3 py-2 rounded-lg text-sm outline-none border bg-white border-slate-200 text-slate-900 focus:border-blue-400 dark:bg-[#0a0e1a] dark:border-white/15 dark:text-white';

  const aiModelsFallback = [
    { value: 'google/gemini-2.5-flash-image', label: 'Google Gemini 2.5 Flash Image (Nano Banana)' },
    { value: 'google/gemini-3.1-flash-image', label: 'Google Gemini 3.1 Flash Image (Nano Banana 2)' },
    { value: 'google/gemini-3.1-flash-image-preview', label: 'Google Gemini 3.1 Flash Image Preview' },
    { value: 'google/gemini-3.1-flash-lite-image', label: 'Google Gemini 3.1 Flash Lite Image' },
    { value: 'google/gemini-3-pro-image', label: 'Google Gemini 3 Pro Image (Nano Banana Pro)' },
    { value: 'google/gemini-3-pro-image-preview', label: 'Google Gemini 3 Pro Image Preview' },
    { value: 'openai/gpt-image-1', label: 'OpenAI GPT Image 1' },
    { value: 'openai/gpt-image-1-mini', label: 'OpenAI GPT Image 1 Mini' },
    { value: 'openai/gpt-image-2', label: 'OpenAI GPT Image 2' },
    { value: 'openai/gpt-5-image', label: 'OpenAI GPT-5 Image' },
    { value: 'openai/gpt-5-image-mini', label: 'OpenAI GPT-5 Image Mini' },
    { value: 'black-forest-labs/flux.2-pro', label: 'FLUX.2 Pro' },
    { value: 'black-forest-labs/flux.2-flex', label: 'FLUX.2 Flex' },
    { value: 'black-forest-labs/flux.2-max', label: 'FLUX.2 Max' },
    { value: 'black-forest-labs/flux.2-klein-4b', label: 'FLUX.2 Klein 4B' },
    { value: 'qwen/qwen-image-3-pro', label: 'Qwen Image 3 Pro' },
    { value: 'qwen/qwen-image-3', label: 'Qwen Image 3' },
    { value: 'bytedance-seed/seedream-4.5', label: 'ByteDance Seedream 4.5' },
    { value: 'recraft/recraft-v4.1-pro', label: 'Recraft V4.1 Pro' },
    { value: 'recraft/recraft-v4.1', label: 'Recraft V4.1' },
    { value: 'microsoft/mai-image-2.5-pro', label: 'Microsoft MAI Image 2.5 Pro' },
    { value: 'microsoft/mai-image-2.5', label: 'Microsoft MAI Image 2.5' },
    { value: 'krea/krea-2-large', label: 'Krea 2 Large' },
    { value: 'krea/krea-2-medium', label: 'Krea 2 Medium' },
    { value: 'krea/krea-2-medium-turbo', label: 'Krea 2 Medium Turbo' },
    { value: 'sourceful/riverflow-v2.5-pro', label: 'Sourceful Riverflow V2.5 Pro' },
    { value: 'sourceful/riverflow-v2.5-fast', label: 'Sourceful Riverflow V2.5 Fast' },
    { value: 'x-ai/grok-imagine-image-quality', label: 'Grok Imagine Image Quality' },
  ];

  // Model dropdown comes from the enabled catalog (AI-07); the hardcoded
  // list is only a fallback while the catalog has not been synced.
  const [catalogModels, setCatalogModels] = useState<{ value: string; label: string }[]>([]);
  useEffect(() => {
    apiRequest('/admin/ads/ai-recipes').then((rows: any) => setRecipes(Array.isArray(rows) ? rows : [])).catch(() => {});
  }, []);

  useEffect(() => {
    apiRequest('/admin/ai/models?outputKind=image&enabledOnly=true')
      .then((rows: any) => {
        const list = (Array.isArray(rows) ? rows : []).map((m: any) => ({ value: m.slug, label: m.name }));
        if (list.length > 0) setCatalogModels(list);
      })
      .catch(() => {});
  }, []);
  const aiModels = catalogModels.length > 0 ? catalogModels : aiModelsFallback;

  const handleUploadAttachments = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploading(true);
    setError('');
    try {
      const formData = new FormData();
      for (let i = 0; i < Math.min(files.length, 3); i++) {
        formData.append('files', files[i]);
      }
      const tokens = getTokens();
      const res = await fetch(`${API_URL}/admin/ads/upload-attachments`, {
        method: 'POST',
        headers: { ...(tokens ? { Authorization: `Bearer ${tokens.accessToken}` } : {}) },
        body: formData,
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((json as any).message || `HTTP ${res.status}`);
      const data = (json as any).data ?? json;
      const urls: string[] = data.urls || [];
      // Build full URLs from relative paths
      const fullUrls = urls.map((u: string) => u.startsWith('http') ? u : `${API_URL.replace(/\/api$/, '')}${u}`);
      setAttachments((prev) => [...prev, ...fullUrls].slice(0, 3));
    } catch (err: any) {
      setError(err.message || 'Gagal upload lampiran');
    }
    setUploading(false);
  };

  // AI-30: ide singkat diubah AI menjadi isian form — admin tetap meninjau
  const handleEnhance = async () => {
    if (!idea.trim()) return;
    setEnhancing(true);
    setError('');
    try {
      const data = await apiRequest('/admin/ads/ai-builder/enhance', {
        method: 'POST',
        body: JSON.stringify({ idea: idea.trim(), currentBrief: brief.subject.trim() ? brief : undefined }),
      });
      setBrief({ ...EMPTY_BRIEF, ...brief, ...data.brief, overlay: { ...(brief.overlay ?? {}), ...(data.brief?.overlay ?? {}) } });
      setIdea('');
    } catch (err: any) {
      setError(err.message || 'Gagal menyempurnakan brief');
    }
    setEnhancing(false);
  };

  // AI-30: perbaikan iteratif dengan perintah singkat ("buat lebih hangat")
  const handleRefine = async () => {
    if (!refineCmd.trim()) return;
    setRefining(true);
    setError('');
    try {
      const data = await apiRequest('/admin/ads/ai-builder/enhance', {
        method: 'POST',
        body: JSON.stringify({ idea: refineCmd.trim(), currentBrief: brief }),
      });
      setBrief({ ...brief, ...data.brief, overlay: { ...(brief.overlay ?? {}), ...(data.brief?.overlay ?? {}) } });
      setRefineCmd('');
    } catch (err: any) {
      setError(err.message || 'Gagal memperbaiki brief');
    }
    setRefining(false);
  };

  // AI-30: 3 variasi sekali klik — tiap gambar tetap memotong biaya AI
  const handleVariations = async () => {
    if (!canGenerate) return;
    setGeneratingVars(true);
    setError('');
    setVariations(null);
    setResult(null);
    try {
      const data = await apiRequest('/admin/ads/ai-generate-variations', {
        method: 'POST',
        body: JSON.stringify({ brief, spotId: spotId || undefined, model, attachments: attachments.filter(Boolean), count: 3 }),
      });
      setVariations(data.variations);
      if (data.variations?.length) setResult({ imageUrl: data.variations[0].imageUrl, baseImageUrl: data.variations[0].baseImageUrl, prompt: data.variations[0].prompt });
      if (data.failures?.length) setError(`${data.failures.length} variasi gagal: ${data.failures[0]}`);
    } catch (err: any) {
      setError(err.message || 'Gagal generate variasi');
    }
    setGeneratingVars(false);
  };

  // AI-32: simpan brief + hasil sebagai resep untuk dipakai ulang
  const handleSaveRecipe = async () => {
    if (!result || !recipeName.trim()) return;
    setSavingRecipe(true);
    setError('');
    try {
      await apiRequest('/admin/ads/ai-recipes', {
        method: 'POST',
        body: JSON.stringify({ name: recipeName.trim(), brief, imageUrl: result.imageUrl, model }),
      });
      setRecipeName('');
      const rows = await apiRequest('/admin/ads/ai-recipes');
      setRecipes(Array.isArray(rows) ? rows : []);
      setSavedMsg('Resep tersimpan!');
    } catch (err: any) {
      setError(err.message || 'Gagal menyimpan resep');
    }
    setSavingRecipe(false);
  };

  const applyRecipe = (r: { briefPatch: any }) => {
    const patch = { ...(r.briefPatch ?? {}) };
    delete patch.savedModel;
    setBuilderMode('guided');
    setBrief({ ...EMPTY_BRIEF, ...patch, overlay: { ...(patch.overlay ?? {}) } });
    if (r.briefPatch?.savedModel) setModel(r.briefPatch.savedModel);
  };

  // AI-32: feedback jempol pada generasi terakhir
  const handleFeedback = async (v: 1 | -1) => {
    if (!result?.generationId) return;
    const next = feedback === v ? 0 : v;
    setFeedback(next as 0 | 1 | -1);
    try {
      await apiRequest(`/admin/ads/ai-generations/${result.generationId}/feedback`, { method: 'POST', body: JSON.stringify({ feedback: next }) });
    } catch { /* feedback bukan alur kritis */ }
  };

  const loadGallery = async () => {
    try {
      const rows = await apiRequest('/admin/ads/ai-gallery');
      setGallery(Array.isArray(rows) ? rows : []);
      setShowGallery(true);
    } catch (err: any) {
      setError(err.message || 'Gagal memuat galeri');
    }
  };

  const handleGenerate = async () => {
    if (!canGenerate) return;
    setGenerating(true);
    setError('');
    setResult(null);
    setVariations(null);
    setSavedMsg('');
    try {
      const data = await apiRequest('/admin/ads/ai-generate', {
        method: 'POST',
        body: JSON.stringify(builderMode === 'guided'
          ? { brief, spotId: spotId || undefined, model, attachments: attachments.filter(Boolean) }
          : { prompt, includeText, textContent, fontFamily, colorScheme, aspectRatio, style, model, attachments: attachments.filter(Boolean) }),
      });
      setResult(data);
      setFeedback(0);
      // the file is already registered in the media library by the AI gateway
    } catch (err: any) {
      setError(err.message || 'Gagal generate gambar');
    }
    setGenerating(false);
  };

  // AI-31: sunting teks di atas gambar dasar yang sama — tanpa biaya AI
  const handleReOverlay = async () => {
    if (!result?.baseImageUrl) return;
    setReOverlaying(true);
    setError('');
    try {
      const data = await apiRequest('/admin/ads/ai-overlay', {
        method: 'POST',
        body: JSON.stringify({ baseImageUrl: result.baseImageUrl, textSpace: brief.textSpace, overlay: brief.overlay, palette: brief.palette }),
      });
      setResult({ ...result, imageUrl: data.imageUrl });
    } catch (err: any) {
      setError(err.message || 'Gagal menempel teks');
    }
    setReOverlaying(false);
  };

  const handleSaveBanner = async () => {
    if (!result) return;
    setSaving(true);
    setSavedMsg('');
    try {
      await apiRequest('/admin/ads/banners', {
        method: 'POST',
        body: JSON.stringify({
          title: bannerTitle || 'AI Generated Banner',
          imageUrl: result.imageUrl,
          linkUrl: bannerLink || undefined,
          aspectRatio: builderMode === 'guided' ? (brief.aspectRatio || '1:1') : aspectRatio,
          isAiGenerated: true,
          aiPrompt: result.prompt,
        }),
      });
      setSavedMsg('Banner berhasil disimpan!');
      setBannerTitle('');
      setBannerLink('');
    } catch (err: any) {
      setError(err.message || 'Gagal menyimpan banner');
    }
    setSaving(false);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      {/* Left — Controls */}
      <div className="space-y-4">
        <div className="rounded-xl border bg-white border-slate-200 dark:bg-white/[0.03] dark:border-white/10 p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Wand2 size={18} className="text-purple-500" />
            <h2 className="font-semibold text-slate-900 dark:text-white">AI Image Generator</h2>
          </div>

          <div className="flex gap-1 p-1 rounded-lg bg-slate-100 dark:bg-white/5 w-fit">
            {([['guided', 'Berpanduan'], ['free', 'Prompt bebas']] as const).map(([m, label]) => (
              <button
                key={m}
                onClick={() => setBuilderMode(m)}
                className={`px-3 py-1 rounded-md text-xs font-medium ${builderMode === m ? 'bg-white dark:bg-white/10 text-slate-900 dark:text-white shadow-sm' : 'text-slate-500 dark:text-white/50'}`}
              >
                {label}
              </button>
            ))}
          </div>

          {builderMode === 'guided' ? (
            <>
              {/* AI-30: ide singkat -> brief terstruktur */}
              <div className="rounded-lg border border-purple-200 bg-purple-50/50 dark:border-purple-500/20 dark:bg-purple-500/5 p-3 space-y-2">
                <label className="block text-xs font-medium text-purple-700 dark:text-purple-300">Punya ide singkat? Biarkan AI mengisi form</label>
                <div className="flex gap-2">
                  <input
                    value={idea}
                    onChange={(e) => setIdea(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleEnhance(); } }}
                    placeholder={'mis. "banner reuni keluarga di Jogja, santai"'}
                    className={inputCls}
                  />
                  <button
                    type="button"
                    onClick={handleEnhance}
                    disabled={enhancing || !idea.trim()}
                    className="shrink-0 px-3 py-2 rounded-lg text-xs font-medium bg-purple-600 text-white hover:bg-purple-500 disabled:opacity-50 flex items-center gap-1.5"
                  >
                    {enhancing ? <Loader2 size={12} className="animate-spin" /> : <Wand2 size={12} />} Isi otomatis
                  </button>
                </div>
              </div>

              {/* AI-32: resep tersimpan — klik untuk mengisi form */}
              {recipes.length > 0 && (
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-white/60 mb-1">Resep tersimpan</label>
                  <div className="flex flex-wrap gap-1.5">
                    {recipes.map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => applyRecipe(r)}
                        title={r.label}
                        className="flex items-center gap-1.5 px-2 py-1 rounded-full text-[11px] border border-emerald-300 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-500/30 dark:text-emerald-300 dark:hover:bg-emerald-500/10"
                      >
                        {r.exampleUrl && <img src={mediaUrl(r.exampleUrl)} alt="" className="w-4 h-4 rounded object-cover" />}
                        {r.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <AdPromptBuilder value={brief} onChange={setBrief} spotId={spotId} onSpotChange={setSpotId} onCompiled={setCompiled} />

              {/* AI-30: perbaikan iteratif perintah singkat */}
              {brief.subject.trim() && (
                <div className="flex gap-2">
                  <input
                    value={refineCmd}
                    onChange={(e) => setRefineCmd(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleRefine(); } }}
                    placeholder={'Perbaiki: mis. "buat lebih hangat" / "suasananya malam"'}
                    className={inputCls}
                  />
                  <button
                    type="button"
                    onClick={handleRefine}
                    disabled={refining || !refineCmd.trim()}
                    className="shrink-0 px-3 py-2 rounded-lg text-xs font-medium border border-purple-300 text-purple-700 hover:bg-purple-50 dark:border-purple-500/30 dark:text-purple-300 dark:hover:bg-purple-500/10 disabled:opacity-50 flex items-center gap-1.5"
                  >
                    {refining ? <Loader2 size={12} className="animate-spin" /> : <Wand2 size={12} />} Terapkan
                  </button>
                </div>
              )}
            </>
          ) : (
            <>
            <div>
              <label className="block text-xs text-slate-500 dark:text-white/50 mb-1">Prompt Deskripsi</label>
              <textarea
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="mis. Banner promosi reuni keluarga dengan latar hijau tropis"
                rows={3}
                className={inputCls}
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-500 dark:text-white/50 mb-1">Aspect Ratio</label>
                <select value={aspectRatio} onChange={(e) => setAspectRatio(e.target.value)} className={inputCls}>
                  <option value="1:1">1:1 (Square)</option>
                  <option value="3:1">3:1 (Wide Banner)</option>
                  <option value="1:2">1:2 (Tall)</option>
                  <option value="1:3">1:3 (Very Tall)</option>
                  <option value="16:9">16:9 (Landscape)</option>
                  <option value="9:16">9:16 (Portrait)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-500 dark:text-white/50 mb-1">Style</label>
                <input value={style} onChange={(e) => setStyle(e.target.value)} placeholder="mis. minimalis, flat" className={inputCls} />
              </div>
            </div>
            </>
          )}

          <div>
            <label className="block text-xs text-slate-500 dark:text-white/50 mb-1">AI Model</label>
            <select value={model} onChange={(e) => setModel(e.target.value)} className={inputCls}>
              {aiModels.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
            </select>
          </div>

          <div>
            <label className="block text-xs text-slate-500 dark:text-white/50 mb-1">Lampiran (gambar referensi untuk AI)</label>
            <div className="space-y-2">
              {attachments.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {attachments.map((url, idx) => (
                    <div key={idx} className="relative group w-16 h-16 rounded-lg overflow-hidden border border-slate-200 dark:border-white/10">
                      <img src={url} alt={`Lampiran ${idx + 1}`} className="w-full h-full object-cover" />
                      <button
                        onClick={() => setAttachments(attachments.filter((_, i) => i !== idx))}
                        className="absolute top-0.5 right-0.5 p-0.5 rounded bg-black/60 text-white opacity-0 group-hover:opacity-100 transition-opacity"
                      >
                        <X size={10} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
              {attachments.length < 3 && (
                <label className="flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium border border-dashed border-slate-300 dark:border-white/20 text-slate-500 dark:text-white/50 hover:border-blue-400 dark:hover:border-blue-400 cursor-pointer">
                  {uploading ? <><Loader2 size={14} className="animate-spin" /> Uploading...</> : <><Upload size={14} /> Upload Gambar</>}
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    className="hidden"
                    onChange={(e) => handleUploadAttachments(e.target.files)}
                    disabled={uploading}
                  />
                </label>
              )}
            </div>
            <p className="text-[10px] text-slate-400 dark:text-white/40 mt-1">Maksimal 3 gambar. Lampiran akan disertakan sebagai referensi gambar untuk AI.</p>
          </div>

          {builderMode === 'free' && <div className="flex items-center gap-2">
            <button
              onClick={() => setIncludeText(!includeText)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium ${includeText ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600 dark:bg-white/5 dark:text-white/60'}`}
            >
              {includeText ? <Check size={14} /> : <Plus size={14} />}
              Sertakan Teks
            </button>
          </div>}

          {builderMode === 'free' && includeText && (
            <div className="space-y-3 pl-3 border-l-2 border-blue-200 dark:border-blue-500/30">
              <div>
                <label className="block text-xs text-slate-500 dark:text-white/50 mb-1">Teks pada Banner</label>
                <input value={textContent} onChange={(e) => setTextContent(e.target.value)} placeholder="mis. Reuni Keluarga Besar 2026" className={inputCls} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-500 dark:text-white/50 mb-1">Font</label>
                  <select value={fontFamily} onChange={(e) => setFontFamily(e.target.value)} className={inputCls}>
                    <option value="">Default</option>
                    <option value="sans-serif">Sans Serif</option>
                    <option value="serif">Serif</option>
                    <option value="monospace">Monospace</option>
                    <option value="handwriting">Handwriting</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-slate-500 dark:text-white/50 mb-1">Color Scheme</label>
                  <input value={colorScheme} onChange={(e) => setColorScheme(e.target.value)} placeholder="mis. green & gold" className={inputCls} />
                </div>
              </div>
            </div>
          )}

          <div className="flex gap-2">
            <button
              onClick={handleGenerate}
              disabled={generating || generatingVars || !canGenerate}
              className="flex-1 py-2.5 rounded-xl text-sm font-semibold bg-purple-600 text-white hover:bg-purple-500 disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {generating ? <><Loader2 size={16} className="animate-spin" /> Generating...</> : <><Wand2 size={16} /> Generate Image</>}
            </button>
            {builderMode === 'guided' && (
              <button
                onClick={handleVariations}
                disabled={generating || generatingVars || !canGenerate}
                title="3 variasi sekaligus — tiap variasi memotong biaya AI"
                className="shrink-0 px-3 py-2.5 rounded-xl text-sm font-medium border border-purple-300 text-purple-700 hover:bg-purple-50 dark:border-purple-500/30 dark:text-purple-300 dark:hover:bg-purple-500/10 disabled:opacity-50 flex items-center gap-1.5"
              >
                {generatingVars ? <Loader2 size={14} className="animate-spin" /> : <LayoutGrid size={14} />} 3 Variasi
              </button>
            )}
          </div>

          {error && <p className="text-xs text-rose-500">{error}</p>}
        </div>

        {/* Save as banner */}
        {result && (
          <div className="rounded-xl border bg-white border-slate-200 dark:bg-white/[0.03] dark:border-white/10 p-5 space-y-3">
            <h3 className="font-semibold text-slate-900 dark:text-white text-sm">Simpan sebagai Banner</h3>
            <div>
              <label className="block text-xs text-slate-500 dark:text-white/50 mb-1">Judul Banner</label>
              <input value={bannerTitle} onChange={(e) => setBannerTitle(e.target.value)} placeholder="mis. Banner Reuni 2026" className={inputCls} />
            </div>
            <div>
              <label className="block text-xs text-slate-500 dark:text-white/50 mb-1">Link URL (opsional)</label>
              <input value={bannerLink} onChange={(e) => setBannerLink(e.target.value)} placeholder="https://..." className={inputCls} />
            </div>
            <button
              onClick={handleSaveBanner}
              disabled={saving}
              className="w-full py-2 rounded-lg text-sm font-medium bg-emerald-600 text-white hover:bg-emerald-500 disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {saving ? 'Menyimpan...' : <><Check size={14} /> Simpan Banner</>}
            </button>
            {savedMsg && <p className="text-xs text-emerald-600 dark:text-emerald-400">{savedMsg}</p>}
          </div>
        )}
      </div>

      {/* Right — Preview */}
      <div className="rounded-xl border bg-white border-slate-200 dark:bg-white/[0.03] dark:border-white/10 p-5">
        <h2 className="font-semibold text-slate-900 dark:text-white mb-4">Preview</h2>
        {generatingVars && (
          <div className="flex flex-col items-center justify-center py-16 text-slate-400 dark:text-white/40">
            <Loader2 size={28} className="animate-spin mb-3" />
            <p className="text-sm">Membuat 3 variasi — bisa memakan waktu beberapa menit...</p>
          </div>
        )}
        {!generatingVars && variations && variations.length > 0 && (
          <div className="mb-4">
            <p className="text-xs font-medium text-slate-500 dark:text-white/50 mb-2">Klik variasi untuk memilihnya:</p>
            <div className="grid grid-cols-3 gap-2">
              {variations.map((v, n) => (
                <button
                  key={n}
                  onClick={() => setResult({ imageUrl: v.imageUrl, baseImageUrl: v.baseImageUrl, prompt: result?.prompt ?? '' })}
                  className={`rounded-lg overflow-hidden border-2 transition-colors ${result?.imageUrl === v.imageUrl ? 'border-purple-500' : 'border-transparent hover:border-purple-300'}`}
                >
                  <img src={mediaUrl(v.imageUrl)} alt={`Variasi ${n + 1}`} className="w-full" />
                  <span className="block text-[10px] px-1 py-0.5 text-slate-400 dark:text-white/40 truncate">{v.knob || `variasi ${n + 1}`}</span>
                </button>
              ))}
            </div>
          </div>
        )}
        {!result && !generatingVars && (
          <div className="mb-3 flex justify-end">
            <button onClick={loadGallery} className="text-xs text-purple-600 dark:text-purple-300 underline">
              {showGallery ? 'Muat ulang galeri' : 'Lihat galeri hasil sebelumnya'}
            </button>
          </div>
        )}
        {showGallery && gallery.length > 0 && !result && (
          <div className="mb-4 grid grid-cols-3 gap-2">
            {gallery.slice(0, 12).map((g) => (
              <div key={g.id} className="rounded-lg overflow-hidden border border-slate-200 dark:border-white/10">
                <img src={mediaUrl(g.url)} alt="" className="w-full object-cover aspect-square" />
              </div>
            ))}
          </div>
        )}
        {result ? (
          <div className="space-y-3">
            <div className="rounded-lg overflow-hidden border border-slate-200 dark:border-white/10">
              <img src={mediaUrl(result.imageUrl)} alt="Generated banner" className="w-full" />
            </div>
            {result.baseImageUrl && result.baseImageUrl !== result.imageUrl && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={handleReOverlay}
                  disabled={reOverlaying}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium border border-purple-300 text-purple-700 dark:border-purple-500/30 dark:text-purple-300 hover:bg-purple-50 dark:hover:bg-purple-500/10 disabled:opacity-50 flex items-center gap-1.5"
                >
                  {reOverlaying ? <Loader2 size={12} className="animate-spin" /> : <Edit size={12} />} Terapkan ulang teks (tanpa biaya AI)
                </button>
                <a href={mediaUrl(result.baseImageUrl)} target="_blank" rel="noreferrer" className="text-xs text-slate-500 dark:text-white/50 underline">Gambar dasar tanpa teks</a>
              </div>
            )}
            {/* AI-32: feedback + simpan resep */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-slate-400 dark:text-white/40">Hasilnya bagus?</span>
              <button
                onClick={() => handleFeedback(1)}
                disabled={!result.generationId}
                className={`px-2 py-1 rounded-lg border text-xs ${feedback === 1 ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600' : 'border-slate-200 dark:border-white/15 text-slate-500 dark:text-white/50'}`}
              >
                👍
              </button>
              <button
                onClick={() => handleFeedback(-1)}
                disabled={!result.generationId}
                className={`px-2 py-1 rounded-lg border text-xs ${feedback === -1 ? 'border-rose-500 bg-rose-50 dark:bg-rose-500/10 text-rose-600' : 'border-slate-200 dark:border-white/15 text-slate-500 dark:text-white/50'}`}
              >
                👎
              </button>
              <span className="flex-1" />
              <input
                value={recipeName}
                onChange={(e) => setRecipeName(e.target.value)}
                placeholder="Nama resep..."
                className="w-36 px-2 py-1 rounded-lg text-xs border bg-white border-slate-200 dark:bg-white/5 dark:border-white/10 dark:text-white"
              />
              <button
                onClick={handleSaveRecipe}
                disabled={savingRecipe || !recipeName.trim()}
                className="px-2.5 py-1 rounded-lg text-xs font-medium border border-emerald-300 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-500/30 dark:text-emerald-300 disabled:opacity-50"
              >
                {savingRecipe ? '...' : 'Simpan resep'}
              </button>
            </div>
            <p className="text-xs text-slate-400 dark:text-white/40">Prompt: {result.prompt}</p>
          </div>
        ) : (
          <div className="flex items-center justify-center h-64 text-slate-300 dark:text-white/20">
            <ImageIcon size={48} />
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Ads Manager Tab ────────────────────────────────────────

function ManagerTab() {
  const [banners, setBanners] = useState<AdBanner[]>([]);
  const [spots, setSpots] = useState<AdSpot[]>([]);
  const [assignments, setAssignments] = useState<AdAssignment[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAssignForm, setShowAssignForm] = useState(false);
  const [showBannerForm, setShowBannerForm] = useState(false);

  const loadAll = useCallback(async () => {
    try {
      const [b, s, a] = await Promise.all([
        apiRequest('/admin/ads/banners'),
        apiRequest('/admin/ads/spots'),
        apiRequest('/admin/ads/assignments'),
      ]);
      setBanners(b);
      setSpots(s);
      setAssignments(a);
    } catch (err) {
      console.error('Failed to load:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadAll(); }, [loadAll]);

  if (loading) return <div className="text-slate-500 dark:text-white/50 text-sm">Loading...</div>;

  return (
    <div className="space-y-6">
      {/* Banners section */}
      <div className="rounded-xl border bg-white border-slate-200 dark:bg-white/[0.03] dark:border-white/10">
        <div className="flex items-center justify-between p-4 border-b border-slate-200 dark:border-white/10">
          <h2 className="font-semibold text-slate-900 dark:text-white">Banner Library</h2>
          <button onClick={() => setShowBannerForm(true)} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-blue-600 text-white hover:bg-blue-500">
            <Plus size={14} /> Tambah Banner
          </button>
        </div>
        <div className="p-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
          {banners.length === 0 ? (
            <p className="col-span-full text-sm text-slate-400 dark:text-white/40">Belum ada banner.</p>
          ) : (
            banners.map((b) => (
              <div key={b.id} className="rounded-lg border border-slate-200 dark:border-white/10 overflow-hidden group relative">
                <img src={mediaUrl(b.imageUrl)} alt={b.title} className="w-full h-32 object-cover" />
                <div className="p-2">
                  <p className="text-xs font-medium text-slate-900 dark:text-white truncate">{b.title}</p>
                  <p className="text-[10px] text-slate-400 dark:text-white/40">{b.aspectRatio} {b.isAiGenerated && '· AI'}</p>
                </div>
                <button
                  onClick={() => { if (confirm('Hapus banner?')) { apiRequest(`/admin/ads/banners/${b.id}`, { method: 'DELETE' }).then(() => loadAll()); } }}
                  className="absolute top-1 right-1 p-1 rounded bg-black/50 text-white opacity-0 group-hover:opacity-100 transition-opacity"
                >
                  <Trash2 size={12} />
                </button>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Assignments section */}
      <div className="rounded-xl border bg-white border-slate-200 dark:bg-white/[0.03] dark:border-white/10">
        <div className="flex items-center justify-between p-4 border-b border-slate-200 dark:border-white/10">
          <h2 className="font-semibold text-slate-900 dark:text-white">Spot Assignments</h2>
          <button onClick={() => setShowAssignForm(true)} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-blue-600 text-white hover:bg-blue-500" disabled={banners.length === 0 || spots.length === 0}>
            <Plus size={14} /> Assign Banner
          </button>
        </div>
        <div className="divide-y divide-slate-100 dark:divide-white/5">
          {assignments.length === 0 ? (
            <p className="p-4 text-sm text-slate-400 dark:text-white/40">Belum ada assignment.</p>
          ) : (
            assignments.map((a) => (
              <div key={a.id} className="flex items-center justify-between p-4">
                <div className="flex items-center gap-3">
                  {a.banner && <img src={mediaUrl(a.banner.imageUrl)} alt="" className="w-12 h-12 rounded-lg object-cover" />}
                  <div>
                    <p className="text-sm font-medium text-slate-900 dark:text-white">{a.banner?.title || 'Unknown'}</p>
                    <p className="text-xs text-slate-500 dark:text-white/50">
                      {a.spot?.label || a.spotId} — {a.spot?.key}
                    </p>
                    <div className="flex items-center gap-2 mt-1">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-medium ${a.isActive ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300' : 'bg-slate-100 text-slate-500 dark:bg-white/5 dark:text-white/40'}`}>
                        {a.isActive ? 'Active' : 'Inactive'}
                      </span>
                      {a.endDate && (
                        <span className="text-[10px] text-slate-400 dark:text-white/40 flex items-center gap-0.5">
                          <Calendar size={10} /> until {new Date(a.endDate).toLocaleDateString('id-ID')}
                        </span>
                      )}
                      {a.rate && (
                        <span className="text-[10px] text-slate-400 dark:text-white/40 flex items-center gap-0.5">
                          <DollarSign size={10} /> Rp {Number(a.rate).toLocaleString('id-ID')}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => { apiRequest(`/admin/ads/assignments/${a.id}`, { method: 'PUT', body: JSON.stringify({ isActive: !a.isActive }) }).then(() => loadAll()); }}
                    className={`px-2 py-1 rounded-lg text-xs font-medium ${a.isActive ? 'bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300' : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300'}`}
                  >
                    {a.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                  </button>
                  <button
                    onClick={() => { if (confirm('Hapus assignment?')) { apiRequest(`/admin/ads/assignments/${a.id}`, { method: 'DELETE' }).then(() => loadAll()); } }}
                    className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/10"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {showAssignForm && (
        <AssignFormModal
          spots={spots}
          banners={banners}
          onClose={() => setShowAssignForm(false)}
          onSaved={() => { setShowAssignForm(false); loadAll(); }}
        />
      )}

      {showBannerForm && (
        <BannerFormModal
          onClose={() => setShowBannerForm(false)}
          onSaved={() => { setShowBannerForm(false); loadAll(); }}
        />
      )}
    </div>
  );
}

// ─── Assign Form Modal ──────────────────────────────────────

function AssignFormModal({ spots, banners, onClose, onSaved }: { spots: AdSpot[]; banners: AdBanner[]; onClose: () => void; onSaved: () => void }) {
  const [spotId, setSpotId] = useState(spots[0]?.id || '');
  const [bannerId, setBannerId] = useState(banners[0]?.id || '');
  const [endDate, setEndDate] = useState('');
  const [rate, setRate] = useState('');
  const [discountRole, setDiscountRole] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const inputCls = 'w-full px-3 py-2 rounded-lg text-sm outline-none border bg-white border-slate-200 text-slate-900 focus:border-blue-400 dark:bg-[#0a0e1a] dark:border-white/15 dark:text-white';

  const handleSave = async () => {
    setSaving(true);
    setError('');
    try {
      await apiRequest('/admin/ads/assignments', {
        method: 'POST',
        body: JSON.stringify({
          spotId,
          bannerId,
          endDate: endDate || undefined,
          rate: rate ? parseFloat(rate) : undefined,
          discountRole: discountRole || undefined,
        }),
      });
      onSaved();
    } catch (err: any) {
      setError(err.message || 'Gagal menyimpan');
    }
    setSaving(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#0a0e1a] border border-slate-200 dark:border-white/10 p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="font-semibold text-slate-900 dark:text-white">Assign Banner ke Spot</h3>
          <button onClick={onClose} className="p-1 rounded-full text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10"><X size={18} /></button>
        </div>
        <div className="space-y-3">
          <div>
            <label className="block text-xs text-slate-500 dark:text-white/50 mb-1">Spot</label>
            <select value={spotId} onChange={(e) => setSpotId(e.target.value)} className={inputCls}>
              {spots.map((s) => <option key={s.id} value={s.id}>{s.label} ({s.key})</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs text-slate-500 dark:text-white/50 mb-1">Banner</label>
            <select value={bannerId} onChange={(e) => setBannerId(e.target.value)} className={inputCls}>
              {banners.map((b) => <option key={b.id} value={b.id}>{b.title}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-500 dark:text-white/50 mb-1">End Date (opsional)</label>
              <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className="block text-xs text-slate-500 dark:text-white/50 mb-1">Rate (Rp)</label>
              <input type="number" value={rate} onChange={(e) => setRate(e.target.value)} placeholder="0" className={inputCls} />
            </div>
          </div>
          <div>
            <label className="block text-xs text-slate-500 dark:text-white/50 mb-1">Discount Role (opsional)</label>
            <input value={discountRole} onChange={(e) => setDiscountRole(e.target.value)} placeholder="mis. member" className={inputCls} />
          </div>
          {error && <p className="text-xs text-rose-500">{error}</p>}
        </div>
        <div className="flex gap-2 justify-end">
          <button onClick={onClose} className="px-4 py-2 rounded-lg text-sm font-medium border border-slate-200 dark:border-white/15 text-slate-600 dark:text-white/60 hover:bg-slate-50 dark:hover:bg-white/5">Batal</button>
          <button onClick={handleSave} disabled={saving} className="px-4 py-2 rounded-lg text-sm font-medium bg-blue-600 text-white hover:bg-blue-500 disabled:opacity-50">
            {saving ? 'Menyimpan...' : 'Simpan'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Banner Form Modal (manual upload) ──────────────────────

function BannerFormModal({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const [title, setTitle] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [aspectRatio, setAspectRatio] = useState('1:1');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const inputCls = 'w-full px-3 py-2 rounded-lg text-sm outline-none border bg-white border-slate-200 text-slate-900 focus:border-blue-400 dark:bg-[#0a0e1a] dark:border-white/15 dark:text-white';

  const handleSave = async () => {
    if (!title || !imageUrl) { setError('Judul dan URL gambar wajib diisi'); return; }
    setSaving(true);
    setError('');
    try {
      await apiRequest('/admin/ads/banners', {
        method: 'POST',
        body: JSON.stringify({ title, imageUrl, linkUrl: linkUrl || undefined, aspectRatio }),
      });
      onSaved();
    } catch (err: any) {
      setError(err.message || 'Gagal menyimpan');
    }
    setSaving(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#0a0e1a] border border-slate-200 dark:border-white/10 p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="font-semibold text-slate-900 dark:text-white">Tambah Banner (Manual)</h3>
          <button onClick={onClose} className="p-1 rounded-full text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10"><X size={18} /></button>
        </div>
        <div className="space-y-3">
          <div>
            <label className="block text-xs text-slate-500 dark:text-white/50 mb-1">Judul</label>
            <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="mis. Banner Promosi" className={inputCls} />
          </div>
          <div>
            <label className="block text-xs text-slate-500 dark:text-white/50 mb-1">Image URL</label>
            <input value={imageUrl} onChange={(e) => setImageUrl(e.target.value)} placeholder="https://..." className={inputCls} />
          </div>
          <div>
            <label className="block text-xs text-slate-500 dark:text-white/50 mb-1">Link URL (opsional)</label>
            <input value={linkUrl} onChange={(e) => setLinkUrl(e.target.value)} placeholder="https://..." className={inputCls} />
          </div>
          <div>
            <label className="block text-xs text-slate-500 dark:text-white/50 mb-1">Aspect Ratio</label>
            <select value={aspectRatio} onChange={(e) => setAspectRatio(e.target.value)} className={inputCls}>
              <option value="1:1">1:1</option>
              <option value="3:1">3:1</option>
              <option value="1:2">1:2</option>
              <option value="1:3">1:3</option>
              <option value="16:9">16:9</option>
              <option value="9:16">9:16</option>
            </select>
          </div>
          {error && <p className="text-xs text-rose-500">{error}</p>}
        </div>
        <div className="flex gap-2 justify-end">
          <button onClick={onClose} className="px-4 py-2 rounded-lg text-sm font-medium border border-slate-200 dark:border-white/15 text-slate-600 dark:text-white/60 hover:bg-slate-50 dark:hover:bg-white/5">Batal</button>
          <button onClick={handleSave} disabled={saving} className="px-4 py-2 rounded-lg text-sm font-medium bg-blue-600 text-white hover:bg-blue-500 disabled:opacity-50">
            {saving ? 'Menyimpan...' : 'Simpan'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Presets Tab (AI-28) ────────────────────────────────────

interface Preset {
  id: string;
  key: string;
  category: string;
  label: string;
  fragment: string;
  briefPatch?: Record<string, unknown> | null;
  sortOrder: number;
  isActive: boolean;
}

const CATEGORY_LABELS: Record<string, string> = {
  style: 'Gaya visual', mood: 'Suasana', lighting: 'Pencahayaan', composition: 'Komposisi', occasion: 'Templat kesempatan',
};

function PresetsTab() {
  const [presets, setPresets] = useState<Preset[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<Partial<Preset> | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setPresets(await apiRequest('/admin/ads/ai-presets'));
    } catch (err: any) {
      setError(err.message);
    }
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const save = async () => {
    if (!editing?.label?.trim() || !editing.category) return;
    setSaving(true);
    setError('');
    try {
      const body: any = {
        id: editing.id,
        category: editing.category,
        label: editing.label.trim(),
        fragment: editing.fragment ?? '',
        sortOrder: editing.sortOrder ?? 0,
        isActive: editing.isActive ?? true,
      };
      if (editing.category === 'occasion' && editing.briefPatch) body.briefPatch = editing.briefPatch;
      await apiRequest('/admin/ads/ai-presets', { method: 'POST', body: JSON.stringify(body) });
      setEditing(null);
      await load();
    } catch (err: any) {
      setError(err.message);
    }
    setSaving(false);
  };

  const remove = async (id: string) => {
    if (!confirm('Hapus preset ini?')) return;
    try {
      await apiRequest(`/admin/ads/ai-presets/${id}`, { method: 'DELETE' });
      await load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const toggle = async (preset: Preset) => {
    try {
      await apiRequest('/admin/ads/ai-presets', {
        method: 'POST',
        body: JSON.stringify({ id: preset.id, category: preset.category, label: preset.label, isActive: !preset.isActive }),
      });
      await load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const grouped = presets.reduce<Record<string, Preset[]>>((acc, preset) => {
    (acc[preset.category] = acc[preset.category] ?? []).push(preset);
    return acc;
  }, {});

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-semibold text-slate-900 dark:text-white">Pustaka Preset Prompt Builder</h2>
          <p className="text-xs text-slate-500 dark:text-white/40 mt-0.5">
            Pilihan gaya/suasana/cahaya dan templat kesempatan yang tampil di Ads Builder. Nonaktifkan untuk menyembunyikan tanpa menghapus.
          </p>
        </div>
        <button
          onClick={() => setEditing({ category: 'style', label: '', fragment: '', sortOrder: 0, isActive: true })}
          className="px-3 py-2 rounded-lg text-sm font-medium bg-purple-600 text-white hover:bg-purple-500 flex items-center gap-1.5"
        >
          <Plus size={14} /> Tambah
        </button>
      </div>

      {error && <p className="text-sm text-rose-500">{error}</p>}
      {loading && <p className="text-sm text-slate-400">Memuat...</p>}

      {Object.entries(grouped).map(([cat, items]) => (
        <div key={cat} className="rounded-xl border border-slate-200 dark:border-white/10 overflow-hidden">
          <div className="px-4 py-2 bg-slate-50 dark:bg-white/5 text-xs font-semibold text-slate-600 dark:text-white/60 uppercase tracking-wide">
            {CATEGORY_LABELS[cat] ?? cat} ({items.length})
          </div>
          <div className="divide-y divide-slate-100 dark:divide-white/5">
            {items.map((preset) => (
              <div key={preset.id} className="px-4 py-2.5 flex items-center gap-3">
                <div className="flex-1 min-w-0">
                  <p className={`text-sm font-medium ${preset.isActive ? 'text-slate-800 dark:text-white/80' : 'text-slate-400 dark:text-white/30 line-through'}`}>{preset.label}</p>
                  {preset.category === 'occasion'
                    ? <p className="text-[11px] text-slate-400 dark:text-white/40 truncate">mengisi brief: {(preset.briefPatch?.subject as string) ?? '—'}</p>
                    : preset.fragment && <p className="text-[11px] text-slate-400 dark:text-white/40">{preset.fragment}</p>}
                </div>
                <button onClick={() => toggle(preset)} className={`text-[11px] px-2 py-1 rounded-full border ${preset.isActive ? 'border-emerald-300 text-emerald-600 dark:border-emerald-500/30 dark:text-emerald-400' : 'border-slate-200 text-slate-400 dark:border-white/15 dark:text-white/40'}`}>
                  {preset.isActive ? 'aktif' : 'nonaktif'}
                </button>
                <button onClick={() => setEditing(preset)} className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-white/70"><Edit size={14} /></button>
                <button onClick={() => remove(preset.id)} className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500"><Trash2 size={14} /></button>
              </div>
            ))}
          </div>
        </div>
      ))}

      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setEditing(null)}>
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-white/10 p-5 w-full max-w-lg space-y-3 max-h-[85vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-semibold text-slate-900 dark:text-white">{editing.id ? 'Ubah preset' : 'Preset baru'}</h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-500 dark:text-white/50 mb-1">Kategori</label>
                <select
                  value={editing.category}
                  disabled={!!editing.id}
                  onChange={(e) => setEditing({ ...editing, category: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg text-sm border bg-white border-slate-200 dark:bg-white/5 dark:border-white/10 dark:text-white"
                >
                  {Object.entries(CATEGORY_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-500 dark:text-white/50 mb-1">Urutan</label>
                <input
                  type="number"
                  value={editing.sortOrder ?? 0}
                  onChange={(e) => setEditing({ ...editing, sortOrder: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-lg text-sm border bg-white border-slate-200 dark:bg-white/5 dark:border-white/10 dark:text-white"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs text-slate-500 dark:text-white/50 mb-1">Label *</label>
              <input
                value={editing.label ?? ''}
                onChange={(e) => setEditing({ ...editing, label: e.target.value })}
                placeholder="mis. siluet senja"
                className="w-full px-3 py-2 rounded-lg text-sm border bg-white border-slate-200 dark:bg-white/5 dark:border-white/10 dark:text-white"
              />
            </div>
            {editing.category !== 'occasion' && (
              <div>
                <label className="block text-xs text-slate-500 dark:text-white/50 mb-1">Teks yang masuk ke kolom (fragment)</label>
                <input
                  value={editing.fragment ?? ''}
                  onChange={(e) => setEditing({ ...editing, fragment: e.target.value })}
                  placeholder="kosong = sama dengan label"
                  className="w-full px-3 py-2 rounded-lg text-sm border bg-white border-slate-200 dark:bg-white/5 dark:border-white/10 dark:text-white"
                />
              </div>
            )}
            {editing.category === 'occasion' && (
              <div>
                <label className="block text-xs text-slate-500 dark:text-white/50 mb-1">Patch brief (JSON)</label>
                <textarea
                  rows={8}
                  defaultValue={JSON.stringify(editing.briefPatch ?? { purpose: 'greeting', subject: '', setting: '', mood: '', style: '', overlay: { headline: '', subline: '' } }, null, 2)}
                  onBlur={(e) => {
                    try {
                      setEditing({ ...editing, briefPatch: JSON.parse(e.target.value) });
                      setError('');
                    } catch {
                      setError('JSON patch tidak valid');
                    }
                  }}
                  className="w-full px-3 py-2 rounded-lg text-xs font-mono border bg-white border-slate-200 dark:bg-white/5 dark:border-white/10 dark:text-white"
                />
                <p className="text-[10px] text-slate-400">Kunci yang dikenal: purpose, subject, action, setting, mood, style, lighting, textSpace, overlay.headline/subline/cta.</p>
              </div>
            )}
            <div className="flex gap-2 justify-end pt-1">
              <button onClick={() => setEditing(null)} className="px-4 py-2 rounded-lg text-sm font-medium border border-slate-200 dark:border-white/15 text-slate-600 dark:text-white/60">Batal</button>
              <button
                onClick={save}
                disabled={saving || !editing.label?.trim()}
                className="px-4 py-2 rounded-lg text-sm font-medium bg-purple-600 text-white hover:bg-purple-500 disabled:opacity-50"
              >
                {saving ? 'Menyimpan...' : 'Simpan'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

