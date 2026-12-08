import { getCmsEvents, fileUrl, fmtDate } from '@/lib/cms';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export const revalidate = 60;

export default async function KegiatanPage({ searchParams }: { searchParams: Promise<{ when?: string; page?: string }> }) {
  const sp = await searchParams;
  const when = sp.when === 'past' ? 'past' : 'upcoming';
  const page = Math.max(1, Number(sp.page) || 1);
  const data = await getCmsEvents(when, page);
  const items = data?.items ?? [];

  return (
    <div className="min-h-screen bg-[#05050f] text-white">
      <div className="max-w-screen-lg mx-auto px-6 py-14">
        <a href="/" className="text-sm text-white/40 hover:text-white">&larr; Beranda</a>
        <h1 className="font-display text-3xl md:text-4xl font-semibold tracking-tight mt-4">Kegiatan</h1>
        <p className="mt-2 text-white/50">Acara dan kegiatan terbuka untuk umum.</p>
        <div className="mt-6 flex gap-2 text-sm">
          <a href="/kegiatan" className={`px-4 py-2 rounded-xl border transition-colors ${when === 'upcoming' ? 'border-emerald-400/50 text-emerald-400 bg-emerald-500/10' : 'border-white/15 text-white/50 hover:text-white'}`}>Akan datang</a>
          <a href="/kegiatan?when=past" className={`px-4 py-2 rounded-xl border transition-colors ${when === 'past' ? 'border-emerald-400/50 text-emerald-400 bg-emerald-500/10' : 'border-white/15 text-white/50 hover:text-white'}`}>Telah berlangsung</a>
        </div>
        {items.length === 0 && <p className="mt-10 text-white/40">{when === 'upcoming' ? 'Belum ada kegiatan yang dijadwalkan.' : 'Belum ada arsip kegiatan.'}</p>}
        <div className="mt-8 grid grid-cols-1 md:grid-cols-2 gap-6">
          {items.map((a) => (
            <a key={a.id} href={`/kegiatan/${a.slug}`} className="glass rounded-2xl border border-white/10 overflow-hidden hover:border-white/25 transition-colors group">
              {fileUrl(a.coverUrl) && <img src={fileUrl(a.coverUrl)!} alt="" className="w-full h-44 object-cover" />}
              <div className="p-5">
                <p className="text-xs font-medium text-emerald-400">{fmtDate(a.eventStartAt)}{a.eventEndAt ? ` — ${fmtDate(a.eventEndAt)}` : ''}</p>
                <h2 className="mt-1.5 font-semibold group-hover:text-emerald-400 transition-colors">{a.title}</h2>
                {a.eventLocation && <p className="mt-1 text-xs text-white/40">{a.eventLocation}</p>}
                {a.excerpt && <p className="mt-1.5 text-sm text-white/50 line-clamp-2">{a.excerpt}</p>}
              </div>
            </a>
          ))}
        </div>
        {data && data.pages > 1 && (
          <div className="mt-10 flex items-center justify-center gap-3 text-sm">
            {page > 1 && <a href={`/kegiatan?when=${when}&page=${page - 1}`} className="px-4 py-2 rounded-xl border border-white/15 hover:border-white/30 flex items-center gap-1"><ChevronLeft className="w-4 h-4" /> Sebelumnya</a>}
            <span className="text-white/40">{page} / {data.pages}</span>
            {page < data.pages && <a href={`/kegiatan?when=${when}&page=${page + 1}`} className="px-4 py-2 rounded-xl border border-white/15 hover:border-white/30 flex items-center gap-1">Berikutnya <ChevronRight className="w-4 h-4" /></a>}
          </div>
        )}
      </div>
    </div>
  );
}
