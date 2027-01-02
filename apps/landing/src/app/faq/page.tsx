import type { Metadata } from 'next';
import { CONTACT } from '../../lib/contact';

export const metadata: Metadata = {
  title: 'Pertanyaan Umum (FAQ) — Digsan',
  description: 'Jawaban atas pertanyaan yang paling sering diajukan tentang Digsan.',
};

const WEB_URL = process.env.NEXT_PUBLIC_WEB_URL || 'https://app.digsan.id';
const API_URL = process.env.NEXT_PUBLIC_API_URL || 'https://api.digsan.id/api';

export const revalidate = 300; // ISR: konten FAQ dikelola admin, tidak perlu menunggu deploy

interface FaqGroup { title: string; items: { question: string; answer: string }[] }

/**
 * TJ-13: konten FAQ digerakkan data — butir dikelola admin lewat
 * /admin/ai/tanya, bukan hardcoded. Bila API tidak terjangkau, halaman tetap
 * tayang dengan pengumuman jujur, bukan konten basi yang disembunyikan.
 */
async function fetchFaq(): Promise<{ groups: FaqGroup[]; offline: boolean }> {
  try {
    const res = await fetch(`${API_URL}/public/faq`, { next: { revalidate: 300 } });
    if (!res.ok) return { groups: [], offline: true };
    const j = await res.json();
    const data = j?.data ?? j;
    return { groups: Array.isArray(data?.groups) ? data.groups : [], offline: false };
  } catch {
    return { groups: [], offline: true };
  }
}

export default async function FaqPage() {
  const { groups, offline } = await fetchFaq();

  return (
    <div className="min-h-screen bg-[#05050f] text-white">
      <div className="max-w-screen-md mx-auto px-6 py-14">
        <a href="/" className="text-sm text-white/40 hover:text-white">&larr; Beranda</a>
        <h1 className="font-display text-3xl md:text-4xl font-semibold tracking-tight mt-4">Pertanyaan Umum</h1>
        <p className="mt-4 text-white/70 leading-relaxed">
          Belum menemukan jawaban? Hubungi kami di{' '}
          <a href={`mailto:${CONTACT.email}`} className="text-blue-400 hover:underline">{CONTACT.email}</a>
          {' '}atau{' '}
          <a href={CONTACT.waLink} target="_blank" rel="noopener noreferrer" className="text-blue-400 hover:underline">
            WhatsApp {CONTACT.waDisplay}
          </a>.
        </p>

        {offline && (
          <div className="mt-10 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-5 text-sm text-amber-200">
            Daftar pertanyaan sedang tidak dapat dimuat. Silakan coba lagi beberapa saat, atau hubungi kami langsung lewat kontak di atas.
          </div>
        )}

        {!offline && !groups.length && (
          <p className="mt-10 text-white/50">Belum ada butir FAQ yang diterbitkan.</p>
        )}

        {groups.map((g) => (
          <section key={g.title} className="mt-10">
            <h2 className="text-lg font-semibold border-b border-white/10 pb-2">{g.title}</h2>
            <div className="mt-4 space-y-6">
              {g.items.map((item) => (
                <div key={item.question}>
                  <h3 className="font-semibold text-white/90">{item.question}</h3>
                  {item.answer.split(/\n\s*\n/).map((p, i) => (
                    <p key={i} className="mt-1.5 text-white/70 leading-relaxed text-[15px]">{p}</p>
                  ))}
                </div>
              ))}
            </div>
          </section>
        ))}

        <div className="mt-10 flex flex-wrap gap-3 text-sm">
          <a href={`${WEB_URL}/register`} className="px-4 py-2 rounded-xl border border-white/15 hover:border-white/30">Daftar Sekarang</a>
          <a href="/kebijakan-refund" className="px-4 py-2 rounded-xl border border-white/15 hover:border-white/30">Kebijakan Refund</a>
          <a href="/kontak" className="px-4 py-2 rounded-xl border border-white/15 hover:border-white/30">Kontak</a>
        </div>
      </div>
    </div>
  );
}
