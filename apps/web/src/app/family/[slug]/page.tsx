'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Image from 'next/image';
import Link from 'next/link';
import { Users, ArrowRight, Loader2, X, KeyRound, BadgeCheck, LogIn, PanelLeft } from 'lucide-react';
import { publicTreeApi, treeApi, savePendingClaim, graphApi } from '@/lib/tree';
import type { PublicFamily, UnitView, UnitViewPerson } from '@/lib/tree';
import { auth, getTokens, getUser, saveTokens, saveUser } from '@/lib/auth';
import type { TreeConfig, Members } from '@/app/components/treeTypes';
import GraphFamilyCanvas from '@/app/components/GraphFamilyCanvas';
import GraphLegend from '@/app/components/GraphLegend';
import AppHeader from '@/app/components/AppHeader';
import { AdSpotBanner } from '@/app/components/AdSpotBanner';
import { ThemeProvider } from '@/app/components/ThemeProvider';
import { AuthProvider } from '@/components/providers/auth-provider';

export default function PublicFamilyPage() {
  const params = useParams<{ slug: string }>();
  const router = useRouter();
  const slug = params?.slug as string;

  const [data, setData] = useState<PublicFamily<Partial<TreeConfig>, Members> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  // Person whose member card is open (from a click on the graph).
  const [selected, setSelected] = useState<UnitViewPerson | null>(null);
  // Invitation deep link /family/{slug}?m={nodeId} opens that member's card.
  const [focusNodeId, setFocusNodeId] = useState<string | null>(null);
  const [invited, setInvited] = useState(false);
  const [claiming, setClaiming] = useState(false);
  const [claimError, setClaimError] = useState<string | null>(null);
  const [linkToken, setLinkToken] = useState<string | null>(null);
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [graphView, setGraphView] = useState<UnitView | null>(null);
  const [mode, setMode] = useState<'nasab' | 'hukum' | 'sosial' | 'khi'>('hukum');
  const [graphFailed, setGraphFailed] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);

  // Super user early access form
  const [isSuperUser, setIsSuperUser] = useState(false);
  const [eaOpen, setEaOpen] = useState(false);
  const [eaEmail, setEaEmail] = useState('');
  const [eaPassword, setEaPassword] = useState('');
  const [eaPhone, setEaPhone] = useState('');
  const [eaLoading, setEaLoading] = useState(false);
  const [eaError, setEaError] = useState('');
  const [eaSuccess, setEaSuccess] = useState('');
  const [eaLoginLoading, setEaLoginLoading] = useState(false);
  const [eaLoginError, setEaLoginError] = useState('');

  // Deep link from an invitation: /family/{slug}?m={nodeId} focuses that member.
  // Also read public link token from ?t= query param.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const m = params.get('m');
    if (m) { setFocusNodeId(m); setInvited(true); }
    const t = params.get('t');
    if (t) setLinkToken(t);
    const u = getUser();
    setIsLoggedIn(!!u);
    setIsSuperUser(u?.roles?.includes('super_user') ?? false);
  }, []);

  useEffect(() => {
    if (!slug) return;
    let cancelled = false;
    setLoading(true);
    const tokens = getTokens();
    publicTreeApi
      .getFamily<Partial<TreeConfig>, Members>(slug, linkToken ?? undefined, tokens?.accessToken)
      .then((res) => {
        if (cancelled) return;
        setData(res);
        // F3-01 — an old slug (e.g. a partner's former page) redirects to the family's page.
        if (res.redirectTo && res.redirectTo !== slug) router.replace(`/family/${encodeURIComponent(res.redirectTo)}${window.location.search}`);
      })
      .catch((e: Error) => { if (!cancelled) setError(e.message || 'Gagal memuat keluarga'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    publicTreeApi
      .getFamilyView(slug, linkToken ?? undefined, tokens?.accessToken, mode)
      .then((v) => { if (cancelled) return; setGraphView(v.persons.length ? v : null); setGraphFailed(!v.persons.length); })
      .catch(() => { if (!cancelled) { setGraphView(null); setGraphFailed(true); } });
    return () => { cancelled = true; };
  }, [slug, linkToken, router, mode]);

  const members: Members = useMemo(() => data?.members ?? {}, [data?.members]);

  const openPerson = useCallback((p: UnitViewPerson) => {
    setSelected(p);
    setClaimError(null);
    setEaError('');
    setEaSuccess('');
    setEaOpen(false);
  }, []);

  useEffect(() => {
    if (!focusNodeId || !graphView) return;
    const p = graphView.persons.find((x) => x.nodeId === focusNodeId);
    if (p) openPerson(p);
    setFocusNodeId(null);
  }, [focusNodeId, graphView, openPerson]);

  const closeModal = () => { setSelected(null); setClaimError(null); setEaError(''); setEaSuccess(''); setEaOpen(false); setEaLoginError(''); };

  const confirmClaim = async () => {
    if (!selectedNodeId || !selected) return;
    if (!getTokens()?.accessToken) {
      savePendingClaim({ slug, nodeId: selectedNodeId!, personId: selected.id });
      router.push(`/register?tree=${encodeURIComponent(slug)}&node=${encodeURIComponent(selectedNodeId!)}`);
      return;
    }
    setClaiming(true);
    setClaimError(null);
    try {
      // Graph-native claim (F3-08): a merge proposal the person's stewards approve.
      const res = await graphApi.claimPerson(selected.id);
      setClaimError(null);
      closeModal();
      alert(
        res.status === 'MERGED'
          ? 'Akun Anda sudah terhubung dengan profil ini.'
          : `Klaim Anda telah dikirim. Pengelola profil ini akan meninjau dan menyetujui klaim Anda${res.waitingFor ? ` (${res.waitingFor} persetujuan lagi)` : ''}.`,
      );
    } catch (e: any) {
      setClaimError(e.message || 'Gagal mengklaim bagian ini');
    } finally {
      setClaiming(false);
    }
  };

  const handleEarlyAccess = async () => {
    if (!selectedNodeId) return;
    setEaError('');
    setEaSuccess('');
    if (!eaEmail || !eaPassword) { setEaError('Email dan password wajib diisi'); return; }
    if (eaPassword.length < 6) { setEaError('Password minimal 6 karakter'); return; }
    setEaLoading(true);
    try {
      const res = await graphApi.createEarlyAccess(selected!.id, { email: eaEmail, password: eaPassword, phone: eaPhone || undefined });
      setEaSuccess(`Early access berhasil dibuat untuk ${res.user.email}`);
      const refreshed = await publicTreeApi.getFamily<Partial<TreeConfig>, Members>(slug, linkToken ?? undefined, getTokens()?.accessToken);
      setData(refreshed);
      setTimeout(() => closeModal(), 3000);
    } catch (e: any) {
      setEaError(e.message || 'Gagal membuat early access');
    } finally {
      setEaLoading(false);
    }
  };

  /**
   * Sign in as this node's early-access account. The super_user's own session
   * is replaced, so confirm first and send them straight to the profile form
   * they came to fill in.
   */
  const handleLoginEarlyAccess = async () => {
    if (!selectedNodeId) return;
    const tokens = getTokens();
    if (!tokens?.accessToken) { setEaLoginError('Sesi Anda berakhir, silakan masuk lagi'); return; }
    if (!confirm('Anda akan keluar dari akun Anda dan masuk sebagai anggota ini untuk melengkapi profilnya. Lanjutkan?')) return;
    setEaLoginError('');
    setEaLoginLoading(true);
    try {
      const res = await auth.loginAsEarlyAccessPerson(tokens.accessToken, selected!.id);
      saveTokens({ accessToken: res.accessToken, refreshToken: res.refreshToken });
      saveUser(res.user);
      router.push('/profile');
    } catch (e: any) {
      setEaLoginError(e.message || 'Gagal login early access');
    } finally {
      setEaLoginLoading(false);
    }
  };

  // Member card data: the graph person, plus this tree's circle (contacts, claim state) when drawn here.
  const selectedNodeId = selected?.nodeId ?? null;
  const selectedMember = selectedNodeId ? members[selectedNodeId] : null;
  const selectedResolved = selected
    ? {
        name: selected.displayName,
        photo: selected.photo,
        alive: selected.vitalStatus !== 'DECEASED',
        gender: selected.sex === 'MALE' ? 'L' : selected.sex === 'FEMALE' ? 'P' : '',
        statusLabel: selected.relation?.label ?? null,
      }
    : null;
  const isSelfNode = selectedNodeId === 'self';
  const isVerifiedNode = !!selected && !isSelfNode && (selected.hasAccount || !!selectedMember?.verified);
  // A node the super_user issued temporary credentials for — they may sign in
  // as this person to complete their profile.
  const isEarlyAccessNode = !!(selected?.earlyAccess || (selectedMember?.earlyAccess && selectedMember?.hasAccount));
  // A relative with a family page of their own (only for logged-in viewers).
  const selectedPage = selected?.unitSlug && selected.unitSlug !== graphView?.unit.slug ? selected.unitSlug : null;

  return (
    <div className="min-h-screen flex flex-col" style={{ background: '#05050f' }}>
      {isLoggedIn ? (
        <ThemeProvider>
          <AuthProvider>
            <AppHeader />
          </AuthProvider>
        </ThemeProvider>
      ) : (
        <header className="flex items-center justify-between px-6 py-4 border-b border-white/[0.06]">
          <Link href="/">
            <Image src="/logo-white.svg" alt="Digsan" width={110} height={28} priority className="h-7 w-auto" />
          </Link>
          <Link href="/login" className="text-sm text-white/60 hover:text-white transition-colors">Masuk</Link>
        </header>
      )}

      {loading ? (
        <div className="flex-1 flex items-center justify-center text-white/50">
          <Loader2 className="animate-spin mr-2" size={20} /> Memuat silsilah…
        </div>
      ) : error ? (
        <div className="flex-1 flex flex-col items-center justify-center text-center px-4">
          <Users size={40} className="text-white/25 mb-3" />
          <h1 className="text-white text-lg font-semibold mb-1">Akses terbatas</h1>
          <p className="text-white/40 text-sm mb-5 max-w-sm">{error}</p>
          <div className="flex gap-3">
            <Link href="/login" className="text-blue-400 hover:underline text-sm">Masuk</Link>
            <Link href="/" className="text-white/40 hover:text-white text-sm">Kembali ke beranda</Link>
          </div>
        </div>
      ) : data ? (
        <main className="flex-1 flex flex-col lg:flex-row relative">
          {/* Toggle button */}
          <button
            onClick={() => setSidebarOpen((v) => !v)}
            className="fixed top-20 left-2 z-30 p-2 rounded-lg border border-white/10 bg-[#0a0a16]/90 backdrop-blur text-white/60 hover:text-white hover:bg-white/10 transition-colors"
            aria-label={sidebarOpen ? 'Sembunyikan info' : 'Tampilkan info'}
          >
            <PanelLeft size={18} />
          </button>

          {/* Left sidebar — cover + family info */}
          <aside
            className={`${
              sidebarOpen ? 'w-full lg:w-80 xl:w-96' : 'w-0'
            } shrink-0 overflow-hidden transition-all duration-300 border-r border-white/[0.06] bg-[#070712]`}
          >
            <div className="w-80 xl:w-96 h-full overflow-y-auto">
              {/* Cover image — 2:1 aspect ratio */}
              {data.coverImage ? (
                <div className="relative w-full overflow-hidden" style={{ aspectRatio: '2 / 1' }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={data.coverImage} alt="Cover" className="w-full h-full object-cover" />
                  <div className="absolute inset-0 bg-gradient-to-b from-black/20 via-transparent to-[#070712]" />
                </div>
              ) : (
                <div className="w-full bg-gradient-to-b from-white/[0.03] to-transparent" style={{ aspectRatio: '2 / 1' }} />
              )}

              {/* Family info — left aligned, no family image */}
              <div className="px-5 py-4 text-left space-y-3">
                <p className="text-blue-400/80 text-[10px] font-medium uppercase tracking-wider">Silsilah Keluarga</p>
                <h1
                  className="text-2xl font-bold text-white tracking-tight leading-tight"
                  style={{ fontFamily: 'var(--font-space-grotesk, Space Grotesk, sans-serif)' }}
                >
                  {data.name}
                </h1>

                {data.headName && (
                  <p className="text-white/50 text-sm">
                    Kepala Keluarga: <span className="text-white/70 font-medium">{data.headName}</span>
                  </p>
                )}

                {data.familyBio && (
                  <p className="text-white/45 text-sm leading-relaxed">{data.familyBio}</p>
                )}

                {data.description && !data.familyBio && (
                  <p className="text-white/45 text-sm leading-relaxed">{data.description}</p>
                )}

                {/* Marriage info */}
                {data.marriageStatus && data.marriageStatus !== 'NONE' && (
                  <div className="flex flex-wrap items-center gap-2 text-xs text-white/40">
                    {data.marriageDate && (
                      <span>
                        Pernikahan: {new Date(data.marriageDate).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}
                      </span>
                    )}
                    <span className="px-2 py-0.5 rounded-full bg-white/10 text-white/60">
                      {data.marriageStatus === 'ONGOING' ? 'Berlangsung' :
                       data.marriageStatus === 'DIVORCED' ? 'Cerai Hidup' :
                       data.marriageStatus === 'WIDOWED' ? 'Cerai Mati' : data.marriageStatus}
                    </span>
                  </div>
                )}

                {data.owner && (
                  <div className="flex items-center gap-2 text-white/60 text-sm pt-2 border-t border-white/[0.06]">
                    {data.owner.avatar ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={data.owner.avatar} alt={data.owner.name} referrerPolicy="no-referrer" className="w-6 h-6 rounded-full object-cover" />
                    ) : null}
                    <span>Dikelola oleh {data.owner.name}</span>
                    {data.owner.username && (
                      <Link href={`/id/${data.owner.username}`} className="inline-flex items-center gap-1 text-blue-400 hover:underline ml-auto">
                        Profil <ArrowRight size={12} />
                      </Link>
                    )}
                  </div>
                )}
              </div>

              {/* Ad banner 3:1 */}
              <div className="px-5 pb-3">
                <AdSpotBanner spotKey="family-sidebar-3-1" placeholder placeholderText="Slot Iklan 3:1" className="rounded-xl overflow-hidden" />
              </div>

              {/* CTA — Bagian dari keluarga ini? */}
              <div className="px-5 pb-5 pt-2">
                <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4 text-left">
                  <h2 className="text-white font-semibold text-sm mb-1">{data.demo ? 'Ingin silsilah seperti ini?' : 'Bagian dari keluarga ini?'}</h2>
                  <p className="text-white/45 text-xs mb-3 leading-relaxed">
                    {data.demo
                      ? 'Bangun silsilah keluarga Anda sendiri — gratis. Anda yang mengatur siapa saja yang boleh melihatnya.'
                      : 'Gabung untuk melengkapi profil Anda dan menjaga silsilah tetap hidup.'}
                  </p>
                  <Link
                    href="/register"
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-medium bg-blue-600 hover:bg-blue-500 text-white transition-colors"
                  >
                    {data.demo ? 'Buat silsilah keluarga saya' : 'Bergabung di digsan.id'} <ArrowRight size={13} />
                  </Link>
                </div>
              </div>
            </div>
          </aside>

          {/* Right — tree + CTA */}
          <div className="flex-1 flex flex-col min-w-0">
            {/* Keluarga demo — data fiktif, dinyatakan terang-terangan */}
            {data.demo && (
              <div className="px-6 pt-3 mb-1">
                <div className="max-w-2xl mx-auto rounded-lg border border-amber-400/40 bg-amber-400/10 px-4 py-2.5 text-center">
                  <p className="text-amber-200 text-sm font-medium">Keluarga demo — semua nama, tanggal, dan tempat di sini fiktif.</p>
                  <p className="text-amber-200/70 text-xs mt-0.5">
                    Dua cucu tampil sebagai «dirahasiakan» karena masih di bawah umur — persis seperti aturan privasi pada keluarga sungguhan.
                  </p>
                </div>
              </div>
            )}

            {/* Invited-member banner */}
            {invited && (
              <div className="px-6 pt-3 mb-1">
                <div className="max-w-md rounded-lg border border-amber-400/40 bg-amber-400/10 px-4 py-2.5 text-center">
                  <p className="text-amber-200 text-sm">Anda diundang — kartu Anda dibuka di silsilah di bawah.</p>
                </div>
              </div>
            )}

            {/* Tree */}
            <section className="px-2 sm:px-4 pb-8 flex-1">
              {graphView && (
                <div className="flex flex-col items-center gap-1 mb-2">
                  <div className="inline-flex rounded-lg border border-white/10 bg-white/[0.03] p-0.5 text-xs">
                    {([['nasab', 'Nasab'], ['hukum', 'Hukum'], ['sosial', 'Sosial'], ['khi', 'KHI']] as const).map(([v, label]) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => setMode(v)}
                        className={`rounded-md px-3 py-1.5 transition-colors ${mode === v ? 'bg-blue-500 text-white' : 'text-white/50 hover:text-white/80'}`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <p className="text-[10px] text-white/30 max-w-md text-center">
                    {mode === 'nasab'
                      ? 'Mode nasab hanya menampilkan garis keturunan biologis. Ini pandangan tampilan, bukan nasihat hukum/agama.'
                      : mode === 'khi'
                        ? 'Mode KHI: garis biologis; anak tanpa catatan perkawinan orang tuanya dinasabkan ke ibu (KHI Ps. 100), anak angkat tidak dinasabkan (Ps. 171h). Pandangan tampilan, bukan nasihat hukum/agama.'
                        : mode === 'hukum'
                          ? 'Mode hukum menampilkan keturunan biologis dan anak angkat.'
                          : 'Mode sosial menampilkan seluruh keluarga, termasuk hubungan tiri, asuh, dan perwalian.'}
                  </p>
                </div>
              )}
              {graphView ? (
                <div className="relative">
                  <GraphFamilyCanvas
                    view={graphView}
                    onPersonClick={openPerson}
                    className="w-full h-[85vh] min-h-[480px] rounded-2xl border border-white/[0.06] bg-white/[0.01]"
                  />
                  <GraphLegend />
                </div>
              ) : (
                <div className="h-[480px] flex items-center justify-center text-white/40 text-sm text-center px-6">
                  {graphFailed ? 'Silsilah keluarga ini belum tersedia.' : <><Loader2 className="animate-spin mr-2" size={16} /> Memuat silsilah…</>}
                </div>
              )}
              {graphView && (
                <p className="text-center text-white/25 text-xs mt-2">
                  Klik gelembung biru (↑ orang tua, ↔ saudara, ↓ anak, + pasangan lain) untuk membuka cabang; klik lingkaran untuk kartu anggota.
                </p>
              )}
            </section>
          </div>
        </main>
      ) : null}

      <footer className="text-center pb-5 text-white/25 text-xs">
        © {new Date().getFullYear()} Digsan — Platform Keluarga Indonesia
      </footer>

      {/* Unified node modal — membercard for verified, claim+early access for unclaimed */}
      {selected && selectedResolved && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm px-4"
          onClick={closeModal}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-white/10 bg-[#0a0a16] p-6 text-center relative"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={closeModal}
              aria-label="Tutup"
              className="absolute top-3 right-3 text-white/40 hover:text-white/80 transition-colors"
            >
              <X size={18} />
            </button>

            {/* Photo / avatar */}
            {selectedResolved.photo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={selectedResolved.photo} alt={selectedResolved.name} referrerPolicy="no-referrer" className="w-20 h-20 rounded-full object-cover mx-auto mb-3 border-2 border-white/10" />
            ) : (
              <div className="w-20 h-20 rounded-full bg-white/5 flex items-center justify-center mx-auto mb-3 border-2 border-white/10">
                <Users size={28} className="text-white/30" />
              </div>
            )}

            {/* View 1: Membercard for verified/active nodes */}
            {(isVerifiedNode || isSelfNode) && (
              <>
                {isVerifiedNode && (
                  <div className="inline-flex items-center gap-1 text-emerald-400 text-xs mb-1">
                    <BadgeCheck size={14} /> Terverifikasi
                  </div>
                )}
                <h3 className="text-white font-semibold text-lg mb-1">{selectedResolved.name}</h3>
                <p className="text-white/40 text-xs mb-3">{selectedResolved.statusLabel}</p>
                <div className="grid grid-cols-2 gap-2 text-left mb-4">
                  <div className="rounded-lg bg-white/5 px-3 py-2">
                    <p className="text-white/30 text-[10px] uppercase">Jenis Kelamin</p>
                    <p className="text-white/70 text-sm">{selectedResolved.gender === 'L' ? 'Laki-laki' : selectedResolved.gender === 'P' ? 'Perempuan' : '—'}</p>
                  </div>
                  <div className="rounded-lg bg-white/5 px-3 py-2">
                    <p className="text-white/30 text-[10px] uppercase">Status</p>
                    <p className="text-white/70 text-sm">{selectedResolved.alive ? 'Hidup' : 'Meninggal'}</p>
                  </div>
                  {selectedMember?.email && (
                    <div className="rounded-lg bg-white/5 px-3 py-2 col-span-2">
                      <p className="text-white/30 text-[10px] uppercase">Email</p>
                      <p className="text-white/70 text-sm truncate">{selectedMember.email}</p>
                    </div>
                  )}
                  {selectedMember?.phone && (
                    <div className="rounded-lg bg-white/5 px-3 py-2 col-span-2">
                      <p className="text-white/30 text-[10px] uppercase">No. HP</p>
                      <p className="text-white/70 text-sm">{selectedMember.phone}</p>
                    </div>
                  )}
                </div>
                {isSelfNode && data?.owner?.username && (
                  <button
                    onClick={() => data?.owner?.username && router.push(`/id/${data.owner.username}`)}
                    className="w-full py-2.5 rounded-lg text-sm font-medium bg-blue-600 hover:bg-blue-500 text-white transition-colors"
                  >
                    Lihat Profil Lengkap
                  </button>
                )}

                {selectedPage && (
                  <button
                    onClick={() => router.push(`/family/${encodeURIComponent(selectedPage)}`)}
                    className="w-full mb-2 py-2.5 rounded-lg text-sm font-medium bg-emerald-600 hover:bg-emerald-500 text-white transition-colors"
                  >
                    Buka Halaman Keluarganya
                  </button>
                )}

                {/* Early-access members get their own public profile page */}
                {!isSelfNode && (selectedMember?.username || selected.username) && (
                  <button
                    onClick={() => router.push(`/id/${selectedMember?.username || selected.username}`)}
                    className="w-full py-2.5 rounded-lg text-sm font-medium bg-blue-600 hover:bg-blue-500 text-white transition-colors"
                  >
                    Lihat Profil Publik
                  </button>
                )}

                {/* Sign in as this member to complete their profile — super_user only */}
                {isSuperUser && isEarlyAccessNode && (
                  <div className="mt-3 pt-3 border-t border-white/10">
                    {eaLoginError && <p className="text-xs text-red-400 mb-2">{eaLoginError}</p>}
                    <button
                      onClick={handleLoginEarlyAccess}
                      disabled={eaLoginLoading}
                      className="w-full flex items-center justify-center gap-2 py-2.5 rounded-lg text-sm font-medium bg-amber-500 hover:bg-amber-400 disabled:bg-amber-500/50 text-black transition-colors"
                    >
                      <LogIn size={15} />
                      {eaLoginLoading ? 'Masuk…' : 'Login Early Access'}
                    </button>
                    <p className="text-white/35 text-[11px] mt-2 leading-relaxed">
                      Anda akan masuk sebagai anggota ini untuk melengkapi profilnya. Sesi Anda saat ini akan digantikan.
                    </p>
                  </div>
                )}
              </>
            )}

            {/* View 2b: a relative drawn in another tree — nothing to claim here */}
            {!isVerifiedNode && !isSelfNode && !selectedNodeId && (
              <>
                <h3 className="text-white font-semibold text-lg mb-1">{selectedResolved.name}</h3>
                <p className="text-white/40 text-xs mb-4">{selectedResolved.statusLabel}</p>
                {selectedPage && (
                  <button
                    onClick={() => router.push(`/family/${encodeURIComponent(selectedPage)}`)}
                    className="w-full py-2.5 rounded-lg text-sm font-medium bg-emerald-600 hover:bg-emerald-500 text-white transition-colors"
                  >
                    Buka Halaman Keluarganya
                  </button>
                )}
              </>
            )}

            {/* View 2: Claim + Early Access for unclaimed nodes */}
            {!isVerifiedNode && !isSelfNode && selectedNodeId && (
              <>
                <h3 className="text-white font-semibold text-lg mb-1">
                  Apakah ini <span className="text-blue-400">{selectedResolved.name}</span>?
                </h3>
                <p className="text-white/50 text-sm mb-5">
                  Jika ini Anda, hubungkan akun untuk melengkapi profil dan mengedit bagian silsilah ini.
                </p>
                {claimError && (
                  <p className="text-red-400 text-sm mb-3">{claimError}</p>
                )}
                <div className="flex flex-col gap-2">
                  <button
                    onClick={confirmClaim}
                    disabled={claiming}
                    className="w-full py-2.5 rounded-lg text-sm font-medium bg-blue-600 hover:bg-blue-500 disabled:bg-blue-600/50 text-white transition-colors"
                  >
                    {claiming ? 'Memproses…' : 'Ya, ini saya'}
                  </button>
                  <button
                    onClick={closeModal}
                    className="w-full py-2.5 rounded-lg text-sm font-medium bg-white/5 hover:bg-white/10 text-white/70 transition-colors"
                  >
                    Bukan saya
                  </button>
                </div>

                {/* Early Access — super_user only */}
                {isSuperUser && (
                  <div className="mt-4 pt-4 border-t border-white/10 text-left">
                    <button
                      type="button"
                      onClick={() => setEaOpen((v) => !v)}
                      className="w-full flex items-center justify-between text-left"
                    >
                      <div className="flex items-center gap-2">
                        <KeyRound size={16} className="text-amber-400" />
                        <span className="text-sm font-medium text-amber-400">Buat Early Access</span>
                      </div>
                      <span className="text-amber-400 text-xs">{eaOpen ? '▲' : '▼'}</span>
                    </button>
                    {eaOpen && (
                      <div className="mt-3 space-y-2">
                        {eaError && <p className="text-xs text-red-400">{eaError}</p>}
                        {eaSuccess && <p className="text-xs text-emerald-400">{eaSuccess}</p>}
                        <input
                          type="email"
                          placeholder="Email"
                          value={eaEmail}
                          onChange={(e) => setEaEmail(e.target.value)}
                          className="w-full px-3 py-2 rounded-lg text-sm outline-none border bg-white/5 border-white/15 text-white placeholder-white/30"
                        />
                        <input
                          type="password"
                          placeholder="Password (min. 6 karakter)"
                          value={eaPassword}
                          onChange={(e) => setEaPassword(e.target.value)}
                          className="w-full px-3 py-2 rounded-lg text-sm outline-none border bg-white/5 border-white/15 text-white placeholder-white/30"
                        />
                        <input
                          type="tel"
                          placeholder="No. HP (opsional)"
                          value={eaPhone}
                          onChange={(e) => setEaPhone(e.target.value)}
                          className="w-full px-3 py-2 rounded-lg text-sm outline-none border bg-white/5 border-white/15 text-white placeholder-white/30"
                        />
                        <button
                          type="button"
                          onClick={handleEarlyAccess}
                          disabled={eaLoading}
                          className="w-full py-2 rounded-lg text-sm font-medium bg-amber-600 hover:bg-amber-500 text-white transition-colors disabled:opacity-50"
                        >
                          {eaLoading ? 'Membuat…' : 'Buat Early Access'}
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
