import { getCmsArticles, fileUrl, fmtDate } from '@/lib/cms';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export const revalidate = 60;

export default async function BeritaPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page) || 1);
  const data = await getCmsArticles(undefined, page);
  const items = data?.items ?? [];

  return (
    <div className="min-h-screen bg-[#05050f] text-white">
      <div className="max-w-screen-lg mx-auto px-6 py-14">
        <a href="/" className="text-sm text-white/40 hover:text-white">&larr; Beranda</a>
        <h1 className="font-display text-3xl md:text-4xl font-semibold tracking-tight mt-4">Berita &amp; Informasi</h1>
        <p className="mt-2 text-white/50">Kabar, informasi, dan pengumuman resmi Digsan.</p>
        {items.length === 0 && <p className="mt-10 text-white/40">Belum ada artikel yang diterbitkan.</p>}
        <div className="mt-8 grid grid-cols-1 md:grid-cols-2 gap-6">
          {items.map((a) => (
            <a key={a.id} href={`/berita/${a.slug}`} className="glass rounded-2xl border border-white/10 overflow-hidden hover:border-white/25 transition-colors group">
              {fileUrl(a.coverUrl) && <img src={fileUrl(a.coverUrl)!} alt="" className="w-full h-44 object-cover" />}
              <div className="p-5">
                <p className="text-xs text-white/40">{fmtDate(a.publishedAt)}</p>
                <h2 className="mt-1.5 font-semibold group-hover:text-blue-400 transition-colors">{a.title}</h2>
                {a.excerpt && <p className="mt-1.5 text-sm text-white/50 line-clamp-2">{a.excerpt}</p>}
              </div>
            </a>
          ))}
        </div>
        {data && data.pages > 1 && (
          <div className="mt-10 flex items-center justify-center gap-3 text-sm">
            {page > 1 && <a href={`/berita?page=${page - 1}`} className="px-4 py-2 rounded-xl border border-white/15 hover:border-white/30 flex items-center gap-1"><ChevronLeft className="w-4 h-4" /> Sebelumnya</a>}
            <span className="text-white/40">{page} / {data.pages}</span>
            {page < data.pages && <a href={`/berita?page=${page + 1}`} className="px-4 py-2 rounded-xl border border-white/15 hover:border-white/30 flex items-center gap-1">Berikutnya <ChevronRight className="w-4 h-4" /></a>}
          </div>
        )}
      </div>
    </div>
  );
}
