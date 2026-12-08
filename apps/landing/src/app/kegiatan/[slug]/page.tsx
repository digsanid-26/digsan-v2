import { notFound } from 'next/navigation';
import { getCmsArticle, fileUrl, fmtDate, renderMarkdown } from '@/lib/cms';

export const revalidate = 60;

export default async function KegiatanDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const a = await getCmsArticle(slug);
  if (!a || a.type !== 'EVENT') notFound();
  const past = a.eventStartAt ? new Date(a.eventStartAt).getTime() < Date.now() : false;

  return (
    <div className="min-h-screen bg-[#05050f] text-white">
      <div className="max-w-screen-md mx-auto px-6 py-14">
        <a href="/kegiatan" className="text-sm text-white/40 hover:text-white">&larr; Semua kegiatan</a>
        <div className="mt-6 flex items-center gap-3 text-sm flex-wrap">
          <span className="font-medium text-emerald-400">{fmtDate(a.eventStartAt)}{a.eventEndAt ? ` — ${fmtDate(a.eventEndAt)}` : ''}</span>
          {past && <span className="text-[11px] px-2 py-0.5 rounded-full bg-white/10 text-white/50">telah berlangsung</span>}
        </div>
        <h1 className="font-display text-3xl md:text-4xl font-semibold tracking-tight mt-2">{a.title}</h1>
        {a.eventLocation && <p className="mt-2 text-white/50 text-sm">{a.eventLocation}</p>}
        {a.eventUrl && !past && (
          <a href={a.eventUrl} target="_blank" rel="noopener noreferrer" className="inline-block mt-4 px-6 py-3 bg-white text-[#05050f] font-semibold rounded-2xl hover:bg-white/90 transition-all text-sm">
            Daftar Kegiatan
          </a>
        )}
        {fileUrl(a.coverUrl) && <img src={fileUrl(a.coverUrl)!} alt="" className="w-full rounded-2xl mt-6 border border-white/10" />}
        <article className="mt-8 text-white/75" dangerouslySetInnerHTML={{ __html: renderMarkdown(a.body) }} />
      </div>
    </div>
  );
}
