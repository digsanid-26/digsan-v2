import Image from 'next/image';
import Link from 'next/link';
import { TreePine, MessageCircle, Briefcase, Store, LayoutDashboard } from 'lucide-react';
import HeaderNav from './components/HeaderNav';

const apps = [
  {
    href: '/tree',
    icon: TreePine,
    name: 'Aplikasi Tree',
    description: 'Silsilah keluarga interaktif lintas generasi',
  },
  {
    href: '/chat',
    icon: MessageCircle,
    name: 'Aplikasi Chat',
    description: 'Chat real-time dengan kerabat dan keluarga',
  },
  {
    href: '/kerja',
    icon: Briefcase,
    name: 'Aplikasi Kerja',
    description: 'Marketplace jasa & pekerja untuk keluarga',
  },
  {
    href: '/market',
    icon: Store,
    name: 'Aplikasi Market',
    description: 'Pasar kekeluargaan — berbagi, menjual, dan bertukar antar kerabat',
  },
];

export default function Home() {
  return (
    <div
      className="min-h-screen flex flex-col"
      style={{ background: '#05050f' }}
    >
      {/* Header */}
      <header className="flex items-center justify-between px-6 py-4 border-b border-white/[0.06]">
        <Image src="/logo-white.svg" alt="Digsan" width={110} height={28} priority className="h-7 w-auto" />
        <HeaderNav />
      </header>

      {/* Hero */}
      <main className="flex-1 flex flex-col items-center justify-center px-4 py-8">
        <div className="text-center mb-8 max-w-lg">
          <h1
            className="text-3xl sm:text-4xl font-bold text-white mb-3 tracking-tight"
            style={{ fontFamily: 'var(--font-space-grotesk, Space Grotesk, sans-serif)' }}
          >
            Silsilah Keluarga{' '}
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-blue-400 to-blue-200">
              Indonesia
            </span>
          </h1>
          <p className="text-white/50 text-sm sm:text-base leading-relaxed">
            Petakan hubungan keluarga, simpan kenangan, dan jaga ikatan lintas generasi.
          </p>
        </div>

        {/* App grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full max-w-2xl">
          {apps.map((app) => (
            <Link
              key={app.href}
              href={app.href}
              className="rounded-xl border border-white/10 bg-white/[0.03] hover:bg-white/[0.07] hover:border-white/20 p-4 flex items-start gap-3 transition-colors"
            >
              <div className="w-10 h-10 rounded-lg bg-blue-600 flex items-center justify-center shrink-0">
                <app.icon size={20} className="text-white" />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-white">{app.name}</h2>
                <p className="text-xs text-white/45 mt-1 leading-relaxed">{app.description}</p>
              </div>
            </Link>
          ))}
        </div>

        <Link
          href="/dashboard"
          className="mt-6 inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold transition-colors"
        >
          <LayoutDashboard size={17} />
          Akses Dashboard
        </Link>
      </main>

      {/* Footer */}
      <footer className="text-center pb-5 text-white/25 text-xs">
        © {new Date().getFullYear()} Digsan — Platform Keluarga Indonesia
      </footer>
    </div>
  );
}
