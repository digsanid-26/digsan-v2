import { notFound } from 'next/navigation';
import { getCmsArticle, fileUrl, fmtDate, renderMarkdown } from '@/lib/cms';

export const revalidate = 60;

export default async function ArtikelPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const a = await getCmsArticle(slug);
  if (!a || a.type === 'EVENT') notFound();

  return (
    <div className="min-h-screen bg-[#05050f] text-white">
      <div className="max-w-screen-md mx-auto px-6 py-14">
        <a href="/berita" className="text-sm text-white/40 hover:text-white">&larr; Semua berita</a>
        <p className="mt-6 text-xs text-white/40">{fmtDate(a.publishedAt)}{a.author?.name ? ` · ${a.author.name}` : ''}</p>
        <h1 className="font-display text-3xl md:text-4xl font-semibold tracking-tight mt-2">{a.title}</h1>
        {fileUrl(a.coverUrl) && <img src={fileUrl(a.coverUrl)!} alt="" className="w-full rounded-2xl mt-6 border border-white/10" />}
        <article className="mt-8 text-white/75" dangerouslySetInnerHTML={{ __html: renderMarkdown(a.body) }} />
      </div>
    </div>
  );
}
