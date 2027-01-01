import type { Metadata } from 'next';
import TanyaDemo from './TanyaDemo';

export const metadata: Metadata = {
  title: 'Tanya Digsan — Chatbot Tanya Jawab Bersumber',
  description:
    'Chatbot tanya jawab berbahasa Indonesia yang hanya menjawab dari halaman resmi Digsan: pencarian hibrida BM25 + vektor, penilaian relevansi, kutipan yang diverifikasi mesin, dan jawaban «belum ditemukan» bila tidak ada sumber.',
};

export default function TanyaPage() {
  return <TanyaDemo />;
}
