import type { Metadata } from 'next';
import { getMemorial, memorialFileUrl, fmtYears, fmtDateId, type MemorialActive } from '@/lib/memorial';
import ReportForm from './report-form';
import Guestbook from './guestbook';
import { getMemorialMessages } from '@/lib/memorial';

export const revalidate = 60;

type Params = { params: Promise<{ kode: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { kode } = await params;
  const m = await getMemorial(kode);
  if (m.status !== 'active') {
    return { title: 'Persemayaman — Digsan', robots: { index: false, follow: false } };
  }
  // noindex bawaan — halaman hanya terindeks bila keluarga dengan sadar menyalakannya.
  const robots = m.allowIndexing ? undefined : { index: false, follow: false };
  const years = fmtYears(m.person);
  return {
    title: `${m.person.displayName} (${years}) — Persemayaman`,
    description: m.burial.epitaph ?? `Halaman persemayaman ${m.person.displayName}.`,
    robots,
    openGraph: {
      title: `${m.person.displayName} (${years})`,
      description: m.burial.epitaph ?? undefined,
      images: memorialFileUrl(m.person.photo) ? [memorialFileUrl(m.person.photo)!] : undefined,
    },
  };
}

const PLACE_KIND: Record<string, string> = {
  PUBLIC_CEMETERY: 'Pemakaman umum',
  FAMILY_GRAVE: 'Makam keluarga',
  WAQF_CEMETERY: 'Pemakaman wakaf',
  HEROES_CEMETERY: 'Taman makam pahlawan',
  COLUMBARIUM: 'Kolumbarium',
  SCATTERED: 'Persebaran abu',
  OTHER: 'Tempat persemayaman',
};

const PRAYER_TEXT: Record<string, { title: string; body: string }> = {
  ISLAM: {
    title: 'Doa untuk almarhum/ah',
    body: 'Mari luangkan sejenak membacakan Al-Fatihah dan doa ziarah. Semoga Allah melapangkan kuburnya, menerangi tempat peristirahatannya, dan mempertemukan kembali keluarga ini di surga-Nya.',
  },
  KRISTEN: {
    title: 'Doa untuk mendiang',
    body: 'Mari berdoa sejenak. Semoga Tuhan memberikan tempat peristirahatan yang layak dan kehidupan kekal baginya, serta penghiburan bagi keluarga yang ditinggalkan.',
  },
  KATOLIK: {
    title: 'Doa untuk mendiang',
    body: 'Mari berdoa sejenak. Tuhan, sambutlah ia dalam pelukan-Mu dan berikanlah rehat abadi dalam cahaya-Mu, serta penghiburan bagi keluarga yang ditinggalkan.',
  },
  HINDU: {
    title: 'Doa untuk mendiang',
    body: 'Om Shanti Shanti Shanti Om. Semoga sang atman menemukan kedamaian dan keluarga diberikan ketabahan.',
  },
  BUDDHA: {
    title: 'Doa untuk mendiang',
    body: 'Semoga mendiang terlahir di alam yang bahagia. Sabbe satta sukhita hontu — semoga semua makhluk berbahagia.',
  },
  KONGHUCU: {
    title: 'Doa untuk mendiang',
    body: 'Mari sejenak mengenang dan mendoakan kebaikan mendiang dengan hormat.',
  },
};

function hijri(iso: string): string | null {
  try {
    return new Intl.DateTimeFormat('id-ID-u-ca-islamic', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' }).format(new Date(iso));
  } catch {
    return null;
  }
}

function ActiveMemorial({ m, kode, entries }: { m: MemorialActive; kode: string; entries: { id: string; authorName: string | null; body: string; createdAt: string }[] }) {
  const photo = memorialFileUrl(m.person.photo) ?? memorialFileUrl(m.photos.find((p) => p.isPrimary)?.url ?? m.photos[0]?.url);
  const years = fmtYears(m.person);
  const deathDate = fmtDateId(m.person.deathDate);
  const hijriDeath = m.burial.showHijri && m.person.deathDate ? hijri(m.person.deathDate) : null;
  const prayer = m.burial.prayerPreset ? PRAYER_TEXT[m.burial.prayerPreset] : null;
  const coords = m.burial.latitude != null && m.burial.longitude != null ? { lat: m.burial.latitude, lng: m.burial.longitude } : null;
  const plot = [m.burial.block && `Blok ${m.burial.block}`, m.burial.plotRow && `baris ${m.burial.plotRow}`, m.burial.plotNumber && `petak ${m.burial.plotNumber}`].filter(Boolean).join(' · ');
  const directionsUrl = coords ? `https://www.google.com/maps/dir/?api=1&destination=${coords.lat},${coords.lng}` : null;
  const bbox = coords ? { l: coords.lng - 0.002, r: coords.lng + 0.002, t: coords.lat + 0.0016, b: coords.lat - 0.0016 } : null;

  return (
    <main className="min-h-screen bg-stone-100 text-stone-900">
      <div className="mx-auto max-w-md px-5 py-10 pb-16">
        {/* foto + identitas */}
        <div className="text-center">
          {photo ? (
            <img src={photo} alt="" className="mx-auto h-32 w-32 rounded-full border-4 border-white object-cover shadow-md" />
          ) : (
            <div className="mx-auto flex h-32 w-32 items-center justify-center rounded-full border-4 border-white bg-stone-300 text-4xl text-stone-500 shadow-md">
              {m.person.displayName.charAt(0)}
            </div>
          )}
          <h1 className="mt-4 text-2xl font-bold leading-tight">{m.person.displayName}</h1>
          {m.nasab && <p className="mt-1 text-sm text-stone-600">{m.nasab}</p>}
          <p className="mt-1 text-base font-medium text-stone-500">{years}</p>
          {deathDate && (
            <p className="mt-1 text-xs text-stone-500">
              Wafat {deathDate}
              {hijriDeath ? ` · ${hijriDeath} H` : ''}
            </p>
          )}
        </div>

        {/* epitaf */}
        {m.burial.epitaph && (
          <blockquote className="mx-auto mt-6 max-w-sm rounded-2xl bg-white p-5 text-center text-sm italic leading-relaxed text-stone-700 shadow-sm">
            “{m.burial.epitaph}”
          </blockquote>
        )}

        {/* lokasi */}
        <section className="mt-6 rounded-2xl bg-white p-5 shadow-sm">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-stone-400">Peristirahatan terakhir</h2>
          <p className="mt-2 text-sm font-medium">{m.burial.cemeteryName ?? PLACE_KIND[m.burial.placeKind] ?? 'Tempat persemayaman'}</p>
          {plot && <p className="mt-0.5 text-sm text-stone-600">{plot}</p>}
          {m.burial.region && <p className="mt-0.5 text-sm text-stone-600">{m.burial.region}</p>}
          {m.burial.locationHidden && (
            <p className="mt-2 text-xs italic text-stone-400">Lokasi persis makam dijaga oleh keluarga — hubungi kerabat untuk menemani ziarah.</p>
          )}
          {coords && directionsUrl && (
            <>
              {bbox && (
                <iframe
                  title="Peta lokasi makam"
                  className="mt-4 h-48 w-full rounded-xl border border-stone-200"
                  src={`https://www.openstreetmap.org/export/embed.html?bbox=${bbox.l},${bbox.b},${bbox.r},${bbox.t}&layer=mapnik&marker=${coords.lat},${coords.lng}`}
                />
              )}
              <a
                href={directionsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-4 block w-full rounded-xl bg-emerald-700 px-4 py-3 text-center text-sm font-semibold text-white shadow hover:bg-emerald-600"
              >
                Arahkan ke makam
              </a>
              {m.burial.directions && <p className="mt-3 text-xs leading-relaxed text-stone-500">{m.burial.directions}</p>}
            </>
          )}
        </section>

        {/* doa */}
        {prayer && (
          <section className="mt-6 rounded-2xl bg-emerald-50 p-5 shadow-sm">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-emerald-700">{prayer.title}</h2>
            <p className="mt-2 text-sm leading-relaxed text-emerald-950">{prayer.body}</p>
          </section>
        )}

        {/* galeri foto makam */}
        {m.photos.length > 0 && (
          <section className="mt-6 rounded-2xl bg-white p-5 shadow-sm">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-stone-400">Makam &amp; nisan</h2>
            <div className="mt-3 grid grid-cols-3 gap-2">
              {m.photos.map((p, i) => {
                const u = memorialFileUrl(p.url);
                return u ? (
                  <img key={i} src={u} alt={p.caption ?? ''} title={p.caption ?? ''} className="aspect-square w-full rounded-lg object-cover" />
                ) : null;
              })}
            </div>
          </section>
        )}

        {/* tautan keluarga */}
        {m.familySlug && (
          <div className="mt-6 text-center">
            <a
              href={`https://app.digsan.id/family/${encodeURIComponent(m.familySlug)}`}
              className="text-sm font-medium text-emerald-800 underline underline-offset-4 hover:text-emerald-600"
            >
              Lihat silsilah keluarga {m.person.displayName}
            </a>
          </div>
        )}

        <div className="mt-8 text-center">
          <a
            href="https://app.digsan.id/login"
            className="text-xs text-stone-500 underline underline-offset-4 hover:text-stone-700"
          >
            Saya keluarga — masuk
          </a>
        </div>

        <p className="mt-10 text-center text-[11px] leading-relaxed text-stone-400">
          Halaman persemayaman ini dikelola keluarga melalui Digsan.
          <br />
          Pindai QR di nisan selalu membawa Anda ke halaman terkini — bukan berkas cetak.
        </p>

        <Guestbook code={kode} entries={entries} />

        <ReportForm code={kode} />
      </div>
    </main>
  );
}

export default async function MemorialPage({ params }: Params) {
  const { kode } = await params;
  const m = await getMemorial(kode);

  if (m.status === 'active') {
    const entries = await getMemorialMessages(kode);
    return <ActiveMemorial m={m} kode={kode} entries={entries} />;
  }

  // Pesan netral: tidak pernah membocorkan nama — bahkan tidak memastikan
  // apakah kode pernah ada. Retired diucapkan apa adanya karena plakat lama
  // memang perlu penjelasan; tanpa menyebut siapa pun.
  return (
    <main className="flex min-h-screen items-center justify-center bg-stone-100 px-6 text-stone-900">
      <div className="max-w-sm text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-stone-200 text-2xl text-stone-400">✿</div>
        {m.status === 'retired' ? (
          <>
            <h1 className="mt-4 text-lg font-semibold">Kode ini sudah diganti</h1>
            <p className="mt-2 text-sm leading-relaxed text-stone-600">
              QR yang Anda pindai pernah aktif, tetapi keluarga telah menggantinya — mungkin karena plakat hilang atau rusak.
              Silakan pindai QR terbaru di lokasi, atau hubungi keluarga.
            </p>
          </>
        ) : (
          <>
            <h1 className="mt-4 text-lg font-semibold">Halaman tidak tersedia</h1>
            <p className="mt-2 text-sm leading-relaxed text-stone-600">
              QR ini belum terhubung ke halaman persemayaman mana pun. Bila Anda keluarga almarhum/ah,
              hubungi kerabat yang mengelola makam.
            </p>
          </>
        )}
        <a href="/" className="mt-6 inline-block text-xs text-stone-400 underline underline-offset-2 hover:text-stone-600">
          digsan.id
        </a>
      </div>
    </main>
  );
}
