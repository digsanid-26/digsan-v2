'use client';

import { FormEvent, useEffect, useRef, useState } from 'react';
import { ExternalLink, Loader2, Mail, MessageCircle, Send } from 'lucide-react';
import { askTanya, escalationLinks, sourceLabel, TanyaAnswer, TanyaTurn } from '../../lib/tanya';

export interface ChatEntry { question: string; result?: TanyaAnswer; error?: string }

const SUGGESTIONS = ['Apakah Digsan gratis?', 'Bagaimana cara daftar pakai WhatsApp?', 'Berapa lama proses refund?'];

/**
 * Percakapan Tanya Digsan — dipakai widget mengambang dan halaman demo.
 * Halaman demo memberi `demo` + `config` dan menerima jejak lewat `onResult`.
 */
export default function TanyaChat({
  demo = false,
  config,
  onResult,
  compact = false,
}: {
  demo?: boolean;
  config?: string;
  onResult?: (entry: ChatEntry) => void;
  compact?: boolean;
}) {
  const [entries, setEntries] = useState<ChatEntry[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [entries, busy]);

  const history = (): TanyaTurn[] =>
    entries.flatMap((e) => (e.result ? [{ role: 'user' as const, content: e.question }, { role: 'assistant' as const, content: e.result.answer }] : []));

  const send = async (q: string) => {
    const question = q.trim();
    if (!question || busy) return;
    setInput('');
    setBusy(true);
    let entry: ChatEntry;
    try {
      entry = { question, result: await askTanya(question, history(), { demo, config }) };
    } catch (err) {
      entry = { question, error: (err as Error).message };
    }
    setEntries((xs) => [...xs, entry]);
    onResult?.(entry);
    setBusy(false);
  };

  const onSubmit = (e: FormEvent) => { e.preventDefault(); send(input); };

  return (
    <div className="flex flex-col h-full min-h-0">
      <div className={`flex-1 min-h-0 overflow-y-auto space-y-4 ${compact ? 'p-4' : 'p-5'}`}>
        {!entries.length && (
          <div className="text-sm text-white/60 space-y-3">
            <p>Halo! Tanyakan apa pun tentang Digsan. Jawaban disusun AI <strong className="text-white/80">hanya</strong> dari halaman resmi Digsan, lengkap dengan sumbernya — bila tidak ada di sana, saya akan bilang jujur dan menghubungkan Anda ke tim.</p>
            <div className="flex flex-wrap gap-2">
              {SUGGESTIONS.map((s) => (
                <button key={s} onClick={() => send(s)} className="px-3 py-1.5 rounded-full border border-white/15 hover:border-white/40 text-white/80 text-xs">{s}</button>
              ))}
            </div>
          </div>
        )}
        {entries.map((e, i) => (
          <div key={i} className="space-y-2">
            <div className="flex justify-end">
              <div className="max-w-[85%] rounded-2xl rounded-br-md bg-blue-600 px-3.5 py-2 text-sm text-white">{e.question}</div>
            </div>
            <Reply entry={e} />
          </div>
        ))}
        {busy && (
          <div className="flex items-center gap-2 text-sm text-white/50"><Loader2 className="w-4 h-4 animate-spin" /> Mencari di halaman resmi…</div>
        )}
        <div ref={endRef} />
      </div>
      <form onSubmit={onSubmit} className="border-t border-white/10 p-3 flex gap-2">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          maxLength={500}
          placeholder="Tulis pertanyaan…"
          aria-label="Pertanyaan"
          className="flex-1 min-w-0 rounded-xl bg-white/5 border border-white/10 focus:border-blue-400 outline-none px-3 py-2 text-sm text-white placeholder:text-white/30"
        />
        <button type="submit" disabled={busy || !input.trim()} aria-label="Kirim" className="rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-40 px-3 text-white">
          <Send className="w-4 h-4" />
        </button>
      </form>
    </div>
  );
}

function Reply({ entry }: { entry: ChatEntry }) {
  if (entry.error) {
    const links = escalationLinks(entry.question);
    return (
      <div className="rounded-2xl rounded-bl-md bg-white/5 border border-amber-400/30 px-3.5 py-2.5 text-sm text-amber-100/90 space-y-2">
        <p>{entry.error}</p>
        <Escalate links={links} />
      </div>
    );
  }
  const r = entry.result!;
  return (
    <div className="rounded-2xl rounded-bl-md bg-white/5 border border-white/10 px-3.5 py-2.5 text-sm text-white/85 space-y-2">
      <p className="whitespace-pre-line leading-relaxed">{r.answer}</p>
      {r.status === 'belum_ditemukan' && <Escalate links={escalationLinks(entry.question)} />}
      {r.sources.length > 0 && (
        <div className="pt-1 space-y-1.5">
          <p className="text-[11px] uppercase tracking-wider text-white/40">Sumber</p>
          {r.sources.map((s, i) => (
            <a key={i} href={s.url ?? '#'} target="_blank" rel="noopener noreferrer" className="block rounded-lg border border-white/10 hover:border-white/30 px-2.5 py-1.5">
              <span className="flex items-center gap-1 text-xs text-blue-300">{sourceLabel(s)} <ExternalLink className="w-3 h-3 shrink-0" /></span>
              <span className="block text-xs text-white/55 italic mt-0.5">«{s.quote}»</span>
            </a>
          ))}
        </div>
      )}
    </div>
  );
}

function Escalate({ links }: { links: { wa: string; email: string } }) {
  return (
    <div className="flex flex-wrap gap-2">
      <a href={links.wa} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-full bg-green-600 hover:bg-green-500 px-3 py-1 text-xs text-white">
        <MessageCircle className="w-3.5 h-3.5" /> Tanya tim via WhatsApp
      </a>
      <a href={links.email} className="inline-flex items-center gap-1.5 rounded-full border border-white/20 hover:border-white/40 px-3 py-1 text-xs text-white/80">
        <Mail className="w-3.5 h-3.5" /> Email
      </a>
    </div>
  );
}
