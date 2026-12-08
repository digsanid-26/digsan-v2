'use client';

import Link from 'next/link';
import { useApi } from '@/lib/hooks';
import { Images, BarChart3, MessageSquareQuote, Newspaper } from 'lucide-react';
import { cardCls } from './lib';

const sections = [
  { href: '/admin/cms/hero', label: 'Hero Slides', desc: 'Banner carousel di bagian atas homepage', icon: Images },
  { href: '/admin/cms/counters', label: 'Grow Counter', desc: 'Statistik angka — statis atau dinamis dari database', icon: BarChart3 },
  { href: '/admin/cms/testimonials', label: 'Testimoni', desc: 'Kutipan pengguna yang tampil di homepage', icon: MessageSquareQuote },
  { href: '/admin/cms/articles', label: 'Berita & Kegiatan', desc: 'Artikel news/info/pengumuman dan event publik', icon: Newspaper },
];

export default function AdminCmsPage() {
  const { data: slides } = useApi<any[]>('/admin/cms/hero-slides');
  const { data: counters } = useApi<any[]>('/admin/cms/counters');
  const { data: testimonials } = useApi<any[]>('/admin/cms/testimonials');
  const { data: articles } = useApi<any[]>('/admin/cms/articles');
  const counts = [slides, counters, testimonials, articles];

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">CMS Homepage</h1>
        <p className="text-sm text-slate-500 dark:text-white/50 mt-1">
          Kelola konten dinamis halaman depan: banner hero, statistik, testimoni, berita, dan kegiatan.
        </p>
      </div>
      <div className="grid sm:grid-cols-2 gap-4">
        {sections.map((s, i) => (
          <Link key={s.href} href={s.href} className={`${cardCls} hover:border-blue-400/50 transition-colors group`}>
            <div className="flex items-center gap-3 mb-2">
              <s.icon size={20} className="text-blue-600 dark:text-blue-400" />
              <h2 className="font-semibold text-slate-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">{s.label}</h2>
              <span className="ml-auto text-xs text-slate-400 dark:text-white/40">
                {counts[i] ? `${counts[i]!.length} butir` : '…'}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-white/50">{s.desc}</p>
          </Link>
        ))}
      </div>
    </div>
  );
}
