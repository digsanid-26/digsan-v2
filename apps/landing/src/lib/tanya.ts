/** Tanya Digsan (TJ-08/09) — klien endpoint publik, dipakai widget dan halaman demo. */
import { CONTACT } from './contact';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'https://api.digsan.id/api';

export type TanyaStatus = 'dijawab' | 'belum_ditemukan' | 'perjelas' | 'dialihkan';

export interface TanyaSource { chunkId: string; docTitle: string; title: string; url: string | null; quote: string }

export interface TanyaTraceStep {
  step: string;
  status: 'ran' | 'skipped' | 'rule' | 'failed';
  note?: string;
  ms?: number;
  data?: Record<string, unknown>;
}

export interface TanyaAnswer {
  id: string;
  status: TanyaStatus;
  answer: string;
  sources: TanyaSource[];
  config: string;
  citationVerified: boolean;
  latencyMs: number;
  rewrittenQuery?: string | null;
  costUsd?: number;
  trace?: TanyaTraceStep[];
}

export interface TanyaTurn { role: 'user' | 'assistant'; content: string }

export interface TanyaConfig { key: string; label: string; steps: Record<string, boolean> }

export async function askTanya(
  question: string,
  history: TanyaTurn[],
  opts: { demo?: boolean; config?: string } = {},
): Promise<TanyaAnswer> {
  const res = await fetch(`${API_URL}/public/tanya${opts.demo ? '/demo' : ''}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ question, history: history.slice(-4), config: opts.config }),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const msg = Array.isArray(body?.message) ? body.message.join(', ') : body?.message;
    throw new Error(msg || 'Tanya Digsan sedang tidak dapat dijangkau. Silakan coba lagi nanti.');
  }
  // Respons sukses API dibungkus `{ data }` oleh interseptor global.
  return (body?.data ?? body) as TanyaAnswer;
}

export async function tanyaInfo(): Promise<{ configs: TanyaConfig[]; sources: { path: string; docTitle: string }[] }> {
  const res = await fetch(`${API_URL}/public/tanya/info`);
  if (!res.ok) throw new Error('gagal memuat');
  const j = await res.json();
  return j?.data ?? j;
}

/**
 * TJ-12: tinggalkan pertanyaan untuk tim (eskalasi). Kontak bersifat pilihan;
 * bila diisi, persetujuan wajib — server menolak kontak tanpa persetujuan.
 */
export async function sendTicket(input: { question: string; qaLogId?: string | null; contact?: string; consent?: boolean }): Promise<void> {
  const res = await fetch(`${API_URL}/public/tanya/ticket`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    const msg = Array.isArray(body?.message) ? body.message.join(', ') : body?.message;
    throw new Error(msg || 'Gagal mengirim — silakan coba lagi, atau hubungi tim lewat WhatsApp/email di bawah.');
  }
}

/** Tautan eskalasi ke manusia dengan pertanyaan terisi. */
export function escalationLinks(question: string) {
  const text = `Halo tim Digsan, saya punya pertanyaan yang belum terjawab di situs:\n\n${question}`;
  return {
    wa: `${CONTACT.waLink}?text=${encodeURIComponent(text)}`,
    email: `mailto:${CONTACT.email}?subject=${encodeURIComponent('Pertanyaan dari Tanya Digsan')}&body=${encodeURIComponent(text)}`,
  };
}

/** Sumber pendek yang mudah dibaca: «FAQ — Akun › Bagaimana cara mendaftar?». */
export function sourceLabel(s: TanyaSource) {
  return `${s.docTitle} — ${s.title}`;
}
