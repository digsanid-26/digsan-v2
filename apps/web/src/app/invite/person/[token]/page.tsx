'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import { getTokens } from '@/lib/auth';
import { graphApi } from '@/lib/tree';

function PersonInviteInner({ token }: { token: string }) {
  const router = useRouter();
  const [status, setStatus] = useState<'loading' | 'ready' | 'accepting' | 'success' | 'error'>('loading');
  const [error, setError] = useState('');
  const [info, setInfo] = useState<{ personName: string; inviterName: string | null; message: string | null; alreadyClaimed: boolean } | null>(null);
  const [doneMessage, setDoneMessage] = useState('');

  useEffect(() => {
    if (!getTokens()?.accessToken) {
      const back = `/invite/person/${token}`;
      router.replace(`/login?redirect=${encodeURIComponent(back)}`);
      return;
    }
    graphApi
      .peekInvite(token)
      .then((res) => {
        setInfo(res);
        setStatus(res.alreadyClaimed ? 'error' : 'ready');
        if (res.alreadyClaimed) setError('Profil ini sudah terhubung dengan sebuah akun.');
      })
      .catch((e) => {
        setError(e instanceof Error ? e.message : 'Undangan tidak ditemukan atau sudah kedaluwarsa');
        setStatus('error');
      });
  }, [token, router]);

  const accept = async () => {
    setStatus('accepting');
    try {
      const res = await graphApi.acceptInvite(token);
      setDoneMessage(res.message);
      setStatus('success');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal menerima undangan');
      setStatus('error');
    }
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-4" style={{ background: '#05050f' }}>
      <Link href="/" className="mb-8">
        <Image src="/logo-white.svg" alt="Digsan" width={110} height={28} priority className="h-7 w-auto" />
      </Link>
      <div className="w-full max-w-md rounded-2xl border border-white/10 bg-white/5 p-6 text-center backdrop-blur">
        {status === 'loading' && <p className="text-white/50 text-sm">Memuat undangan…</p>}
        {status === 'error' && (
          <>
            <h1 className="text-white font-semibold text-lg mb-2">Undangan tidak berlaku</h1>
            <p className="text-white/50 text-sm mb-5">{error}</p>
            <Link href="/" className="text-blue-400 hover:underline text-sm">Kembali ke beranda</Link>
          </>
        )}
        {(status === 'ready' || status === 'accepting') && info && (
          <>
            <h1 className="text-white font-semibold text-lg mb-2">Undangan silsilah keluarga</h1>
            <p className="text-white/60 text-sm mb-1">
              {info.inviterName || 'Seseorang'} mengundang Anda untuk terhubung sebagai
            </p>
            <p className="text-blue-400 font-semibold text-xl mb-3">&quot;{info.personName}&quot;</p>
            {info.message && <blockquote className="text-white/50 text-sm italic border-l-2 border-blue-500/50 pl-3 text-left mb-4">{info.message}</blockquote>}
            <p className="text-white/40 text-xs mb-5">
              Dengan menerima, akun Anda akan terhubung dengan profil ini di silsilah keluarga mereka.
            </p>
            <button
              type="button"
              onClick={accept}
              disabled={status === 'accepting'}
              className="w-full rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 py-2.5 text-sm font-medium text-white"
            >
              {status === 'accepting' ? 'Memproses…' : 'Terima undangan'}
            </button>
          </>
        )}
        {status === 'success' && (
          <>
            <h1 className="text-white font-semibold text-lg mb-2">Terhubung</h1>
            <p className="text-white/60 text-sm mb-5">{doneMessage}</p>
            <Link href="/tree" className="inline-block rounded-lg bg-blue-600 hover:bg-blue-500 px-5 py-2.5 text-sm font-medium text-white">
              Buka silsilah saya
            </Link>
          </>
        )}
      </div>
    </div>
  );
}

export default function PersonInvitePage({ params }: { params: Promise<{ token: string }> }) {
  return (
    <Suspense fallback={<div className="min-h-screen" style={{ background: '#05050f' }} />}>
      <ResolvedParams params={params} />
    </Suspense>
  );
}

function ResolvedParams({ params }: { params: Promise<{ token: string }> }) {
  const [token, setToken] = useState<string | null>(null);
  useEffect(() => {
    params.then((p) => setToken(p.token));
  }, [params]);
  if (!token) return <div className="min-h-screen" style={{ background: '#05050f' }} />;
  return <PersonInviteInner token={token} />;
}
