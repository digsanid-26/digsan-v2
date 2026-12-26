/**
 * CMS-13/15 — server-side access to the public CMS API with a hard rule:
 * the landing page must NEVER go empty — every reader falls back to the
 * static content hardcoded before the CMS existed. Rendering is safe:
 * article bodies use a small markdown subset, never raw HTML.
 */

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'https://api.digsan.id/api';

export interface CmsSlide { id: string; imageUrl: string; title: string | null; subtitle: string | null; ctaLabel: string | null; ctaUrl: string | null; focusX?: number | null; focusY?: number | null }
export interface CmsCounter { label: string; display: string; sortOrder: number }
export interface CmsTestimonial { id: string; name: string; role: string | null; text: string; rating: number; photoUrl: string | null }
export interface CmsArticleCard { id: string; type: string; title: string; slug: string; excerpt: string | null; coverUrl: string | null; publishedAt: string | null; eventStartAt?: string | null; eventEndAt?: string | null; eventLocation?: string | null; eventUrl?: string | null }
export interface CmsHome { slides: CmsSlide[]; counters: CmsCounter[]; testimonials: CmsTestimonial[]; news: CmsArticleCard[]; events: CmsArticleCard[] }

const unwrap = (j: any) => j?.data ?? j;

async function fetchCms<T>(path: string): Promise<T | null> {
  try {
    const res = await fetch(`${API_URL}/public/cms${path}`, { next: { revalidate: 60 } });
    if (!res.ok) return null;
    return unwrap(await res.json()) as T;
  } catch {
    return null; // API down/slow — caller falls back to static content
  }
}

export const getCmsHome = () => fetchCms<CmsHome>('/home');
export const getCmsArticles = (type: string | undefined, page: number) =>
  fetchCms<{ items: CmsArticleCard[]; total: number; page: number; pages: number }>(`/articles?${type ? `type=${type}&` : ''}page=${page}`);
export const getCmsEvents = (when: string | undefined, page: number) =>
  fetchCms<{ items: CmsArticleCard[]; total: number; page: number; pages: number }>(`/events?${when ? `when=${when}&` : ''}page=${page}`);
export const getCmsArticle = (slug: string) =>
  fetchCms<CmsArticleCard & { body: string; author?: { name: string } | null }>(`/articles/${encodeURIComponent(slug)}`);

export const fileUrl = (url: string | null | undefined) => {
  if (!url) return null;
  if (url.startsWith('http')) return url;
  return `${API_URL.replace(/\/api$/, '')}${url}`;
};

// ─── Safe markdown-subset renderer (CMS-15) ─────────────────
// Supported: headings ##/###, **bold**, *italic*, - lists, [text](http-url),
// paragraphs, line breaks. Everything else renders as plain escaped text —
// raw HTML never reaches the DOM.

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function inline(src: string): string {
  let out = esc(src);
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  out = out.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  out = out.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer" class="text-blue-400 hover:underline">$1</a>');
  return out;
}

export function renderMarkdown(body: string): string {
  const lines = body.split(/\r?\n/);
  const html: string[] = [];
  let list: string[] = [];
  const flushList = () => {
    if (list.length) { html.push(`<ul class="list-disc pl-5 space-y-1 my-3">${list.join('')}</ul>`); list = []; }
  };
  let para: string[] = [];
  const flushPara = () => {
    if (para.length) { html.push(`<p class="my-3 leading-relaxed">${para.join('<br/>')}</p>`); para = []; }
  };
  for (const line of lines) {
    const t = line.trim();
    if (/^###\s/.test(t)) { flushPara(); flushList(); html.push(`<h3 class="text-lg font-semibold mt-6 mb-2">${inline(t.slice(4))}</h3>`); continue; }
    if (/^##\s/.test(t)) { flushPara(); flushList(); html.push(`<h2 class="text-xl font-semibold mt-8 mb-2">${inline(t.slice(3))}</h2>`); continue; }
    if (/^[-*]\s/.test(t)) { flushPara(); list.push(`<li>${inline(t.slice(2))}</li>`); continue; }
    if (!t) { flushPara(); flushList(); continue; }
    flushList();
    para.push(inline(t));
  }
  flushPara(); flushList();
  return html.join('\n');
}

export const fmtDate = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
