'use client';

import { useEffect, useState } from 'react';
import { X, Check } from 'lucide-react';
import { treeApi, type PendingRelation } from '@/lib/tree';

/** F2-03 — relations others drew that involve me, waiting for my confirmation. */
export default function PendingRelationsModal({ onClose, onDecided }: { onClose: () => void; onDecided: () => void }) {
  const [items, setItems] = useState<PendingRelation[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = async () => {
    try {
      setItems(await treeApi.getPendingRelations());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal memuat');
      setItems([]);
    }
  };

  useEffect(() => { load(); }, []);

  const decide = async (r: PendingRelation, approve: boolean) => {
    setBusyId(r.id);
    try {
      await treeApi.decideRelation(r.kind, r.id, approve);
      await load();
      onDecided();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal menyimpan keputusan');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-40 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm p-0 sm:p-4" onClick={onClose}>
      <div className="w-full sm:max-w-md max-h-[85vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl bg-slate-900 border border-white/10 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between p-4 border-b border-white/10">
          <h2 className="text-white font-semibold">Menunggu konfirmasi Anda</h2>
          <button type="button" onClick={onClose} aria-label="Tutup" className="rounded-lg p-1.5 text-white/60 hover:bg-white/10"><X size={18} /></button>
        </div>
        <div className="p-4 space-y-3">
          {error && <p className="text-sm text-red-300">{error}</p>}
          {items === null && <p className="text-sm text-white/50">Memuat…</p>}
          {items?.length === 0 && <p className="text-sm text-white/50">Tidak ada hubungan yang menunggu konfirmasi Anda.</p>}
          {items?.map((r) => (
            <div key={r.id} className="rounded-lg bg-white/5 border border-white/10 p-3">
              <p className="text-sm text-white">{r.description}</p>
              {r.proposedBy && <p className="mt-0.5 text-xs text-white/40">Dicatat oleh {r.proposedBy}</p>}
              <div className="mt-2 flex justify-end gap-2">
                <button
                  type="button"
                  disabled={busyId === r.id}
                  onClick={() => decide(r, false)}
                  className="rounded-lg border border-red-400/30 px-3 py-1.5 text-xs text-red-300 hover:bg-red-500/10 disabled:opacity-50"
                >
                  Tolak
                </button>
                <button
                  type="button"
                  disabled={busyId === r.id}
                  onClick={() => decide(r, true)}
                  className="flex items-center gap-1 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-600 disabled:opacity-50"
                >
                  <Check size={13} /> Benar
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
