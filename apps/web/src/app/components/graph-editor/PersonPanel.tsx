'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { X, Pencil, Trash2, Link2Off, Camera, Shield, KeyRound, MailPlus } from 'lucide-react';
import { graphApi, type GraphEditorData, type EditorPerson, type PersonPrivacy } from '@/lib/tree';
import BurialPanel from './BurialPanel';
import { getUser } from '@/lib/auth';

/**
 * F3-08b — side panel for one person in the graph editor: details, profile
 * editing (applied at once with DIRECT authority, otherwise sent as a
 * proposal, F2-02), relation list with retract, delete.
 */

const NAME_KIND_LABEL: Record<string, string> = { BIRTH: 'lahir', MARRIED: 'pernikahan', NICKNAME: 'panggilan', RELIGIOUS: 'religius', TITLE: 'gelar', CLAN: 'marga', ALIAS: 'alias' };
const KIND_LABEL: Record<string, string> = { ADOPTIVE: 'angkat', STEP: 'tiri', FOSTER: 'asuh', GUARDIAN: 'wali', BIOLOGICAL: 'kandung' };
const EVIDENCE_KIND_LABEL: Record<string, string> = { DOCUMENT: 'Dokumen', PHOTO: 'Foto', ORAL: 'Keterangan lisan', DNA_SUMMARY: 'Ringkasan DNA', OTHER: 'Lainnya' };
const EVIDENCE_VIS_LABEL: Record<string, string> = { PRIVATE: 'Privat', FAMILY: 'Keluarga', PUBLIC: 'Publik' };
const UNION_LABEL: Record<string, string> = { DIVORCED: ' (cerai)', WIDOWED: ' (wafat)', SEPARATED: ' (pisah)', ANNULLED: ' (batal)' };
const inputCls = 'w-full rounded-lg bg-white/5 border border-white/15 px-3 py-2 text-sm text-white placeholder-white/30 focus:outline-none focus:border-blue-400/60';
const labelCls = 'block text-xs text-white/50 mb-1';

interface Props {
  data: GraphEditorData;
  personId: string;
  onClose: () => void;
  onAdd: (as: 'parent' | 'child' | 'partner' | 'sibling') => void;
  onMutate: (run: () => Promise<unknown>, fallback: string) => Promise<boolean>;
  flash: (msg: string) => void;
}

const fmtDate = (iso: string | null, precision?: string) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const full = d.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
  const monthYear = d.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
  const year = String(d.getFullYear());
  // F5-08 — the precision says how much of the date is meaningful.
  const core = precision === 'YEAR' ? year : precision === 'MONTH' ? monthYear : full;
  if (precision === 'CIRCA') return `± ${core}`;
  if (precision === 'BEFORE') return `sebelum ${core}`;
  if (precision === 'AFTER') return `sesudah ${core}`;
  return core;
};
const toInputDate = (iso: string | null) => (iso ? iso.slice(0, 10) : '');

export default function PersonPanel({ data, personId, onClose, onAdd, onMutate, flash }: Props) {
  const person = data.persons.find((p) => p.id === personId);
  const [editing, setEditing] = useState(false);
  const [tab, setTab] = useState<'profil' | 'persemayaman'>('profil');
  const [showEarlyAccess, setShowEarlyAccess] = useState(false);
  const [showInvite, setShowInvite] = useState(false);
  const [editUnion, setEditUnion] = useState<string | null>(null);
  const [editCare, setEditCare] = useState<string | null>(null);

  const relations = useMemo(() => {
    const name = (id: string) => data.persons.find((x) => x.id === id)?.displayName ?? 'Belum diketahui';
    const out: { key: string; kind: 'PARENTAGE' | 'UNION'; id: string; label: string; proposed: boolean; mineDirect: boolean; unionStatus?: string; parentageKind?: string; startDate?: string | null; endDate?: string | null; birthOrder?: number | null }[] = [];
    for (const p of data.parentages) {
      if (p.childId === personId) {
        out.push({ key: p.id, kind: 'PARENTAGE', id: p.id, label: `Orang tua: ${name(p.parentId)}${p.kind === 'BIOLOGICAL' ? '' : ` (${KIND_LABEL[p.kind] ?? p.kind.toLowerCase()})`}`, proposed: p.status === 'PROPOSED', mineDirect: p.mine.includes('direct'), parentageKind: p.kind, startDate: p.startDate ?? null, endDate: p.endDate ?? null, birthOrder: p.birthOrder ?? null });
      } else if (p.parentId === personId) {
        out.push({ key: p.id, kind: 'PARENTAGE', id: p.id, label: `Anak: ${name(p.childId)}${p.kind === 'BIOLOGICAL' ? '' : ` (${KIND_LABEL[p.kind] ?? p.kind.toLowerCase()})`}`, proposed: p.status === 'PROPOSED', mineDirect: p.mine.includes('direct'), parentageKind: p.kind, startDate: p.startDate ?? null, endDate: p.endDate ?? null, birthOrder: p.birthOrder ?? null });
      }
    }
    for (const u of data.unions) {
      if (!u.bId) continue;
      if (u.aId === personId || u.bId === personId) {
        out.push({ key: u.id, kind: 'UNION', id: u.id, label: `Pasangan: ${name(u.aId === personId ? u.bId : u.aId)}${UNION_LABEL[u.status] ?? ''}`, proposed: u.confirmStatus === 'PROPOSED', mineDirect: u.mine.includes('direct'), unionStatus: u.status });
      }
    }
    return out;
  }, [data, personId]);

  if (!person) return null;

  const retract = (kind: 'PARENTAGE' | 'UNION', id: string) => {
    if (!window.confirm('Cabut klaim Anda atas hubungan ini? Hubungan hilang bila tidak ada lagi yang mencatatnya.')) return;
    void onMutate(async () => {
      await graphApi.retractRelation(kind, id);
    }, 'Gagal mencabut hubungan').then((ok) => ok && flash('Hubungan dicabut'));
  };

  const remove = () => {
    if (!window.confirm(`Hapus ${person.displayName} dari silsilah? Semua hubungannya ikut dihapus.`)) return;
    void onMutate(async () => {
      await graphApi.deletePerson(person.id);
    }, 'Gagal menghapus orang').then((ok) => {
      if (ok) { flash('Orang dihapus dari silsilah'); onClose(); }
    });
  };

  const born = [person.birthPlace, fmtDate(person.birthDate, person.birthDatePrecision)].filter(Boolean).join(', ');

  return (
    <div className="absolute top-0 right-0 bottom-0 w-full sm:w-[380px] bg-slate-900/95 border-l border-white/10 backdrop-blur-md z-20 flex flex-col">
      <div className="flex items-start gap-3 p-4 border-b border-white/10">
        <Avatar person={person} size={52} />
        <div className="flex-1 min-w-0">
          <h2 className="text-white font-semibold truncate">{person.displayName}</h2>
          <p className="text-xs text-white/50">
            {[person.isMe ? 'Saya' : person.relation?.label, person.hasAccount ? 'Punya akun Digsan' : null].filter(Boolean).join(' · ')}
          </p>
          {person.privacy !== 'PUBLIC' && (
            <p className="text-xs text-white/40 flex items-center gap-1 mt-0.5"><Shield size={11} /> {person.privacy === 'PRIVATE' ? 'Privat' : 'Hanya keluarga'}</p>
          )}
        </div>
        <button type="button" onClick={onClose} aria-label="Tutup" className="rounded-lg p-1.5 text-white/60 hover:bg-white/10"><X size={18} /></button>
      </div>

      {person.vitalStatus === 'DECEASED' && !person.isPlaceholder && (
        <div className="flex border-b border-white/10" role="tablist" aria-label="Panel orang">
          {(['profil', 'persemayaman'] as const).map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={tab === t}
              onClick={() => setTab(t)}
              className={`flex-1 px-3 py-2 text-xs font-medium transition ${tab === t ? 'text-white border-b-2 border-blue-400 bg-white/5' : 'text-white/45 hover:text-white/70'}`}
            >
              {t === 'profil' ? 'Profil' : 'Persemayaman'}
            </button>
          ))}
        </div>
      )}

      {tab === 'persemayaman' && person.vitalStatus === 'DECEASED' && !person.isPlaceholder ? (
        <div className="flex-1 overflow-y-auto">
          <BurialPanel personId={person.id} flash={flash} />
        </div>
      ) : (
      <div className="flex-1 overflow-y-auto p-4 space-y-5">
        {editing ? (
          <EditForm
            person={person}
            onCancel={() => setEditing(false)}
            onSaved={(msg) => { setEditing(false); flash(msg); }}
            onMutate={onMutate}
          />
        ) : (
          <>
            <div className="space-y-1.5 text-sm">
              {born && <Row icon="🎂" text={`Lahir ${born}`} />}
              {person.vitalStatus === 'DECEASED' && <Row icon="❀" text={`Wafat ${fmtDate(person.deathDate, person.deathDatePrecision)}`.trim()} />}
              {person.edit === 'PROPOSAL' && <p className="text-xs text-amber-300/90 bg-amber-500/10 border border-amber-500/20 rounded-lg px-3 py-2">Perubahan profil orang ini dikirim sebagai usulan kepada pengelolanya.</p>}
              {person.edit === 'DENY' && !person.isMe && <p className="text-xs text-white/40">Anda tidak berwenang mengubah profil orang ini.</p>}
            </div>

            {person.edit !== 'DENY' && (
              <button type="button" onClick={() => setEditing(true)} className="flex items-center gap-2 rounded-lg bg-white/10 hover:bg-white/15 border border-white/10 px-3 py-2 text-sm text-white w-full">
                <Pencil size={14} /> Ubah profil{person.edit === 'PROPOSAL' ? ' (usulan)' : ''}
              </button>
            )}

            {(person.names?.length || person.edit === 'DIRECT') && !person.isPlaceholder && (
              <section>
                <h3 className="text-xs font-semibold uppercase tracking-wide text-white/40 mb-2">Nama lain</h3>
                {(person.names ?? []).length > 0 && (
                  <ul className="space-y-1 mb-2">
                    {(person.names ?? []).map((n) => (
                      <li key={n.id} className="flex items-center gap-2 text-sm text-white/80">
                        <span className="flex-1 truncate">{n.value} <span className="text-white/40 text-xs">({NAME_KIND_LABEL[n.kind] ?? n.kind.toLowerCase()})</span></span>
                        {person.edit === 'DIRECT' && (
                          <button
                            type="button"
                            aria-label="Hapus nama"
                            onClick={() => void onMutate(async () => { await graphApi.removeName(person.id, n.id); }, 'Gagal menghapus nama')}
                            className="text-white/30 hover:text-red-300 text-xs px-1"
                          >✕</button>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
                {person.edit === 'DIRECT' && (
                  <form
                    className="flex items-end gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const fd = new FormData(e.currentTarget);
                      const value = ((fd.get('value') as string) ?? '').trim();
                      if (!value) return;
                      void onMutate(async () => {
                        await graphApi.addName(person.id, fd.get('nkind') as string, value);
                      }, 'Gagal menambah nama').then((ok) => ok && flash('Nama lain ditambahkan'));
                      e.currentTarget.reset();
                    }}
                  >
                    <select name="nkind" defaultValue="NICKNAME" className="rounded-lg bg-white/5 border border-white/15 px-2 py-1.5 text-xs text-white">
                      {Object.entries(NAME_KIND_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                    </select>
                    <input name="value" required minLength={2} placeholder="mis. nama panggilan" className="flex-1 rounded-lg bg-white/5 border border-white/15 px-2 py-1.5 text-xs text-white" />
                    <button type="submit" className="rounded-lg bg-blue-500/80 hover:bg-blue-500 px-3 py-1.5 text-xs font-medium text-white">Tambah</button>
                  </form>
                )}
                <p className="text-[11px] text-white/35 mt-1">Nama lain membantu pencarian &amp; deteksi duplikat menemukan orang ini.</p>
              </section>
            )}

            {!person.isPlaceholder && (
              <EvidenceSection person={person} flash={flash} />
            )}

            <section>
              <h3 className="text-xs font-semibold uppercase tracking-wide text-white/40 mb-2">Tambah keluarga</h3>
              <div className="grid grid-cols-2 gap-2">
                {([
                  ['parent', '+ Orang tua'], ['partner', '+ Pasangan'], ['child', '+ Anak'], ['sibling', '+ Saudara'],
                ] as const).map(([as, label]) => (
                  <button key={as} type="button" onClick={() => onAdd(as)} className="rounded-lg bg-blue-500/20 hover:bg-blue-500/30 border border-blue-400/30 px-3 py-2 text-sm text-blue-200">
                    {label}
                  </button>
                ))}
              </div>
            </section>

            {relations.length > 0 && (
              <section>
                <h3 className="text-xs font-semibold uppercase tracking-wide text-white/40 mb-2">Hubungan</h3>
                <ul className="space-y-1.5">
                  {relations.map((r) => (
                    <li key={r.key} className="rounded-lg bg-white/5 border border-white/10 px-3 py-2">
                      <div className="flex items-center gap-2">
                        <div className="flex-1 min-w-0">
                          <p className="text-sm text-white truncate">{r.label}</p>
                          {r.proposed && <p className="text-[11px] text-amber-300">Menunggu konfirmasi</p>}
                        </div>
                        {r.kind === 'UNION' && r.mineDirect && !r.proposed && (
                          <button type="button" title="Ubah status ikatan" onClick={() => setEditUnion(editUnion === r.id ? null : r.id)} className="rounded-md p-1.5 text-white/50 hover:bg-white/10">
                            <Pencil size={14} />
                          </button>
                        )}
                        {r.kind === 'PARENTAGE' && r.mineDirect && !r.proposed && (r.parentageKind === 'FOSTER' || r.parentageKind === 'GUARDIAN') && (
                          <button type="button" title="Ubah rentang waktu" onClick={() => setEditCare(editCare === r.id ? null : r.id)} className="rounded-md p-1.5 text-white/50 hover:bg-white/10">
                            <Pencil size={14} />
                          </button>
                        )}
                        {r.mineDirect && (
                          <button type="button" title="Cabut hubungan" onClick={() => retract(r.kind, r.id)} className="rounded-md p-1.5 text-red-300/80 hover:bg-red-500/15">
                            <Link2Off size={15} />
                          </button>
                        )}
                      </div>
                      {r.kind === 'UNION' && editUnion === r.id && (
                        <div className="mt-2 flex items-center gap-2">
                          <select
                            className="flex-1 rounded-lg bg-white/5 border border-white/15 px-2 py-1.5 text-xs text-white"
                            defaultValue={r.unionStatus ?? 'UNKNOWN'}
                            onChange={(e) => {
                              const status = e.target.value;
                              void onMutate(async () => {
                                await graphApi.updateRelation('UNION', r.id, { status });
                              }, 'Gagal mengubah status ikatan').then((ok) => ok && flash('Status ikatan diperbarui'));
                              setEditUnion(null);
                            }}
                          >
                            <option value="ONGOING">Menikah / berjalan</option>
                            <option value="DIVORCED">Cerai</option>
                            <option value="WIDOWED">Ditinggal wafat</option>
                            <option value="SEPARATED">Pisah</option>
                            <option value="ANNULLED">Batal</option>
                            <option value="UNKNOWN">Tidak diketahui</option>
                          </select>
                        </div>
                      )}
                      {r.kind === 'PARENTAGE' && editCare === r.id && (
                        <form
                          className="mt-2 flex items-end gap-2"
                          onSubmit={(e) => {
                            e.preventDefault();
                            const fd = new FormData(e.currentTarget);
                            const startDate = (fd.get('start') as string) || null;
                            const endDate = (fd.get('end') as string) || null;
                            const boRaw = (fd.get('birthOrder') as string) || '';
                            const birthOrder = boRaw === '' ? null : Number.parseInt(boRaw, 10);
                            void onMutate(async () => {
                              await graphApi.updateRelation('PARENTAGE', r.id, { startDate, endDate, birthOrder });
                            }, 'Gagal menyimpan detail relasi').then((ok) => ok && flash('Detail relasi disimpan'));
                            setEditCare(null);
                          }}
                        >
                          <label className="flex-1">
                            <span className="block text-[11px] text-white/50 mb-0.5">Sejak</span>
                            <input name="start" type="date" defaultValue={(r.startDate ?? '').slice(0, 10)} className="w-full rounded-lg bg-white/5 border border-white/15 px-2 py-1.5 text-xs text-white" />
                          </label>
                          <label className="flex-1">
                            <span className="block text-[11px] text-white/50 mb-0.5">Sampai (kosong = berjalan)</span>
                            <input name="end" type="date" defaultValue={(r.endDate ?? '').slice(0, 10)} className="w-full rounded-lg bg-white/5 border border-white/15 px-2 py-1.5 text-xs text-white" />
                          </label>
                          <label className="w-20">
                            <span className="block text-[11px] text-white/50 mb-0.5">Anak ke-</span>
                            <input name="birthOrder" type="number" min={1} defaultValue={r.birthOrder ?? ''} placeholder="—" className="w-full rounded-lg bg-white/5 border border-white/15 px-2 py-1.5 text-xs text-white" />
                          </label>
                          <button type="submit" className="rounded-lg bg-blue-500/80 hover:bg-blue-500 px-3 py-1.5 text-xs font-medium text-white">Simpan</button>
                        </form>
                      )}
                      {r.kind === 'PARENTAGE' && (r.startDate || r.endDate) && editCare !== r.id && (
                        <p className="mt-1 text-[11px] text-white/40">
                          {(r.startDate ?? '').slice(0, 10) || '…'} — {(r.endDate ?? '').slice(0, 10) || 'sekarang'}
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {!person.isMe && !person.hasAccount && !person.isPlaceholder && person.edit === 'DIRECT' && (
              <section>
                {showInvite ? (
                  <InviteForm
                    person={person}
                    onCancel={() => setShowInvite(false)}
                    onDone={(msg) => { setShowInvite(false); flash(msg); }}
                  />
                ) : (
                  <button type="button" onClick={() => setShowInvite(true)} className="flex items-center gap-2 rounded-lg bg-white/10 hover:bg-white/15 border border-white/10 px-3 py-2 text-sm text-white w-full">
                    <MailPlus size={14} /> Undang pemiliknya ke Digsan
                  </button>
                )}
              </section>
            )}

            {!person.isMe && !person.hasAccount && isSuperUser() && person.manage === 'DIRECT' && (
              <section>
                {showEarlyAccess ? (
                  <EarlyAccessForm
                    person={person}
                    onCancel={() => setShowEarlyAccess(false)}
                    onDone={(msg) => { setShowEarlyAccess(false); flash(msg); }}
                    onMutate={onMutate}
                  />
                ) : (
                  <button type="button" onClick={() => setShowEarlyAccess(true)} className="flex items-center gap-2 rounded-lg bg-white/10 hover:bg-white/15 border border-white/10 px-3 py-2 text-sm text-white w-full">
                    <KeyRound size={14} /> Buatkan akun early access
                  </button>
                )}
              </section>
            )}

            {!person.isMe && !person.hasAccount && (
              <button type="button" onClick={remove} className="flex items-center gap-2 text-sm text-red-300/80 hover:text-red-300">
                <Trash2 size={14} /> Hapus orang ini
              </button>
            )}
          </>
        )}
      </div>
      )}
    </div>
  );
}

function Row({ icon, text }: { icon: string; text: string }) {
  return (
    <p className="flex items-center gap-2 text-white/70">
      <span className="w-4 text-center text-white/40">{icon}</span> {text}
    </p>
  );
}

export function Avatar({ person, size }: { person: EditorPerson; size: number }) {
  const deceased = person.vitalStatus === 'DECEASED';
  const ring = person.sex === 'FEMALE' ? 'border-pink-400/50' : person.sex === 'MALE' ? 'border-blue-400/50' : 'border-white/20';
  return (
    <div className={`rounded-full border-2 ${ring} bg-slate-800 overflow-hidden shrink-0 flex items-center justify-center`} style={{ width: size, height: size }}>
      {person.photo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={person.photo} alt={person.displayName} className={`w-full h-full object-cover ${deceased ? 'grayscale' : ''}`} />
      ) : (
        <span className="text-white/60 font-semibold" style={{ fontSize: size * 0.34 }}>
          {person.displayName.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('') || '?'}
        </span>
      )}
    </div>
  );
}

// ─── Profile edit form ───────────────────────────────────────

function EditForm({ person, onCancel, onSaved, onMutate }: {
  person: EditorPerson;
  onCancel: () => void;
  onSaved: (msg: string) => void;
  onMutate: (run: () => Promise<unknown>, fallback: string) => Promise<boolean>;
}) {
  const [form, setForm] = useState({
    displayName: person.displayName ?? '',
    sex: person.sex === 'MALE' || person.sex === 'FEMALE' ? person.sex : 'UNKNOWN',
    vitalStatus: ['LIVING', 'DECEASED', 'UNKNOWN'].includes(person.vitalStatus) ? person.vitalStatus : 'UNKNOWN',
    birthDate: toInputDate(person.birthDate),
    deathDate: toInputDate(person.deathDate),
    birthDatePrecision: person.birthDatePrecision ?? 'UNKNOWN',
    deathDatePrecision: person.deathDatePrecision ?? 'UNKNOWN',
    birthPlace: person.birthPlace ?? '',
    photo: person.photo ?? null as string | null,
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const onPhoto = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    // Downscale to a small JPEG data URL — raw phone photos are megabytes and
    // the photo is stored in the database, not on object storage.
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const MAX = 256;
        const scale = Math.min(1, MAX / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        canvas.getContext('2d')?.drawImage(img, 0, 0, canvas.width, canvas.height);
        setForm((f) => ({ ...f, photo: canvas.toDataURL('image/jpeg', 0.82) }));
      };
      img.onerror = () => setForm((f) => ({ ...f, photo: reader.result as string }));
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    const changes: Record<string, unknown> = {};
    if (form.displayName.trim() && form.displayName.trim() !== person.displayName) changes.displayName = form.displayName.trim();
    if (form.sex !== person.sex) changes.sex = form.sex;
    if (form.vitalStatus !== person.vitalStatus) changes.vitalStatus = form.vitalStatus;
    if (form.birthDate !== toInputDate(person.birthDate)) changes.birthDate = form.birthDate || null;
    if (form.deathDate !== toInputDate(person.deathDate)) changes.deathDate = form.deathDate || null;
    if (form.birthDatePrecision !== (person.birthDatePrecision ?? 'UNKNOWN')) changes.birthDatePrecision = form.birthDatePrecision;
    if (form.deathDatePrecision !== (person.deathDatePrecision ?? 'UNKNOWN')) changes.deathDatePrecision = form.deathDatePrecision;
    if ((form.birthPlace || null) !== (person.birthPlace ?? null)) changes.birthPlace = form.birthPlace || null;
    if ((form.photo ?? null) !== (person.photo ?? null)) changes.photo = form.photo;
    if (!Object.keys(changes).length) { onCancel(); return; }
    const ok = await onMutate(async () => {
      const res = await graphApi.changePerson(person.id, changes);
      return res;
    }, 'Gagal menyimpan perubahan');
    setSaving(false);
    if (ok) {
      onSaved(person.edit === 'DIRECT' ? 'Profil diperbarui' : 'Usulan perubahan dikirim kepada pengelola');
    } else {
      setError('Gagal menyimpan. Coba lagi.');
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3">
        <div className="relative">
          <Avatar person={{ ...person, photo: form.photo }} size={56} />
          <button type="button" onClick={() => fileRef.current?.click()} className="absolute -bottom-1 -right-1 rounded-full bg-blue-500 p-1.5 text-white hover:bg-blue-600" title="Ganti foto">
            <Camera size={12} />
          </button>
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={onPhoto} />
        </div>
        {form.photo && (
          <button type="button" onClick={() => setForm((f) => ({ ...f, photo: null }))} className="text-xs text-red-300/80 hover:text-red-300">Hapus foto</button>
        )}
      </div>
      <div>
        <label className={labelCls}>Nama lengkap</label>
        <input className={inputCls} value={form.displayName} onChange={(e) => setForm((f) => ({ ...f, displayName: e.target.value }))} />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className={labelCls}>Jenis kelamin</label>
          <select className={inputCls} value={form.sex} onChange={(e) => setForm((f) => ({ ...f, sex: e.target.value as typeof f.sex }))}>
            <option value="MALE">Laki-laki</option>
            <option value="FEMALE">Perempuan</option>
            <option value="UNKNOWN">Tidak diketahui</option>
          </select>
        </div>
        <div>
          <label className={labelCls}>Status</label>
          <select className={inputCls} value={form.vitalStatus} onChange={(e) => setForm((f) => ({ ...f, vitalStatus: e.target.value }))}>
            <option value="LIVING">Hidup</option>
            <option value="DECEASED">Wafat</option>
            <option value="UNKNOWN">Tidak diketahui</option>
          </select>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className={labelCls}>Tanggal lahir</label>
          <input type="date" className={inputCls} value={form.birthDate} onChange={(e) => setForm((f) => ({ ...f, birthDate: e.target.value }))} />
          <select className={`${inputCls} mt-1.5`} value={form.birthDatePrecision} onChange={(e) => setForm((f) => ({ ...f, birthDatePrecision: e.target.value }))}>
            <option value="EXACT">Tanggal persis</option>
            <option value="MONTH">Hanya bulan &amp; tahun</option>
            <option value="YEAR">Hanya tahun</option>
            <option value="CIRCA">Kira-kira (±)</option>
            <option value="BEFORE">Sebelum tanggal ini</option>
            <option value="AFTER">Sesudah tanggal ini</option>
            <option value="UNKNOWN">Tidak diketahui pasti</option>
          </select>
        </div>
        {form.vitalStatus === 'DECEASED' && (
          <div>
            <label className={labelCls}>Tanggal wafat</label>
            <input type="date" className={inputCls} value={form.deathDate} onChange={(e) => setForm((f) => ({ ...f, deathDate: e.target.value }))} />
            <select className={`${inputCls} mt-1.5`} value={form.deathDatePrecision} onChange={(e) => setForm((f) => ({ ...f, deathDatePrecision: e.target.value }))}>
              <option value="EXACT">Tanggal persis</option>
              <option value="MONTH">Hanya bulan &amp; tahun</option>
              <option value="YEAR">Hanya tahun</option>
              <option value="CIRCA">Kira-kira (±)</option>
              <option value="BEFORE">Sebelum tanggal ini</option>
              <option value="AFTER">Sesudah tanggal ini</option>
              <option value="UNKNOWN">Tidak diketahui pasti</option>
            </select>
          </div>
        )}
      </div>
      <div>
        <label className={labelCls}>Tempat lahir</label>
        <input className={inputCls} value={form.birthPlace} onChange={(e) => setForm((f) => ({ ...f, birthPlace: e.target.value }))} />
      </div>
      {error && <p className="text-sm text-red-300">{error}</p>}
      <div className="flex gap-2 pt-1">
        <button type="button" onClick={onCancel} className="flex-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 px-3 py-2 text-sm text-white/70">Batal</button>
        <button type="button" onClick={save} disabled={saving} className="flex-1 rounded-lg bg-blue-500 hover:bg-blue-600 px-3 py-2 text-sm font-medium text-white disabled:opacity-50">
          {saving ? 'Menyimpan…' : person.edit === 'PROPOSAL' ? 'Kirim usulan' : 'Simpan'}
        </button>
      </div>
    </div>
  );
}

function isSuperUser() {
  return getUser()?.roles?.includes('super_user') ?? false;
}

/** Credentials form for a relative without an account (super_user only; server enforces). */

function InviteForm({ person, onCancel, onDone }: { person: EditorPerson; onCancel: () => void; onDone: (msg: string) => void }) {
  const [channel, setChannel] = useState<'email' | 'whatsapp'>('whatsapp');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async () => {
    const target = channel === 'email' ? email.trim() : phone.trim();
    if (!target) { setError(channel === 'email' ? 'Email wajib diisi' : 'Nomor WhatsApp wajib diisi'); return; }
    setBusy(true);
    setError('');
    try {
      await graphApi.invitePerson(person.id, {
        ...(channel === 'email' ? { email: target } : { phone: target }),
        message: message.trim() || undefined,
      });
      const via = channel === 'email' ? 'email' : 'WhatsApp';
      onDone(`Undangan terkirim lewat ${via} ke ${target}. Mereka akan terhubung sebagai "${person.displayName}" setelah menerima.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal mengirim undangan');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2 rounded-lg border border-white/10 bg-white/5 p-3">
      <p className="text-sm text-white/80">Undang pemilik profil ini — mereka mendaftar sendiri dan langsung terhubung sebagai &quot;{person.displayName}&quot;.</p>
      {error && <p className="text-xs text-red-400">{error}</p>}
      <div className="flex rounded-lg border border-white/15 overflow-hidden text-xs">
        {(['whatsapp', 'email'] as const).map((c) => (
          <button key={c} type="button" onClick={() => setChannel(c)}
            className={`flex-1 py-1.5 font-medium transition-colors ${channel === c ? 'bg-blue-600 text-white' : 'bg-white/5 text-white/50 hover:text-white/80'}`}>
            {c === 'whatsapp' ? 'WhatsApp' : 'Email'}
          </button>
        ))}
      </div>
      {channel === 'whatsapp' ? (
        <input
          type="tel"
          placeholder="Nomor WhatsApp mereka (mis. 0812…)"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          className="w-full rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-sm text-white placeholder-white/30 outline-none"
        />
      ) : (
        <input
          type="email"
          placeholder="Email mereka"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="w-full rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-sm text-white placeholder-white/30 outline-none"
        />
      )}
      <input
        type="text"
        placeholder="Pesan (opsional)"
        value={message}
        onChange={(e) => setMessage(e.target.value)}
        className="w-full rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-sm text-white placeholder-white/30 outline-none"
      />
      <div className="flex gap-2">
        <button type="button" onClick={submit} disabled={busy} className="flex-1 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 py-2 text-sm font-medium text-white">
          {busy ? 'Mengirim…' : 'Kirim undangan'}
        </button>
        <button type="button" onClick={onCancel} className="rounded-lg bg-white/10 hover:bg-white/15 px-3 py-2 text-sm text-white/70">Batal</button>
      </div>
    </div>
  );
}

function EarlyAccessForm({ person, onCancel, onDone, onMutate }: {
  person: EditorPerson;
  onCancel: () => void;
  onDone: (msg: string) => void;
  onMutate: (run: () => Promise<unknown>, fallback: string) => Promise<boolean>;
}) {
  const [form, setForm] = useState({ email: '', password: '', phone: '' });
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const ok = await onMutate(async () => {
      const res = await graphApi.createEarlyAccess(person.id, {
        email: form.email.trim(),
        password: form.password,
        ...(form.phone.trim() ? { phone: form.phone.trim() } : {}),
      });
      return res;
    }, 'Gagal membuat early access');
    setBusy(false);
    if (ok) onDone(`Akun early access untuk ${person.displayName} dibuat — bagikan email & kata sandi ini kepada mereka`);
  };

  return (
    <form onSubmit={submit} className="space-y-2 rounded-lg bg-white/5 border border-white/10 p-3">
      <p className="text-xs text-white/50">Akun untuk {person.displayName}. Mereka masuk dengan email & kata sandi ini; Anda tetap menjadi walinya.</p>
      <input type="email" required value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} placeholder="Email" className={inputCls} />
      <input type="text" required minLength={8} value={form.password} onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))} placeholder="Kata sandi (min. 8 karakter)" className={inputCls} autoComplete="off" />
      <input type="tel" value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} placeholder="Telepon (opsional)" className={inputCls} />
      <div className="flex gap-2">
        <button type="submit" disabled={busy} className="flex-1 rounded-lg bg-blue-500/80 hover:bg-blue-500 px-3 py-2 text-sm text-white disabled:opacity-50">
          {busy ? 'Membuat…' : 'Buat akun'}
        </button>
        <button type="button" onClick={onCancel} className="rounded-lg bg-white/10 hover:bg-white/15 px-3 py-2 text-sm text-white">Batal</button>
      </div>
    </form>
  );
}

/** F5-09 — evidence attached to this person: list filtered by the API to what
 * the viewer may see; adding requires DIRECT authority (server-enforced). */
function EvidenceSection({ person, flash }: { person: EditorPerson; flash: (msg: string) => void }) {
  type Ev = { id: string; kind: string; note: string | null; fileUrl: string | null; visibility: string; uploaderName: string; createdAt: string };
  const [items, setItems] = useState<Ev[] | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const reload = () => {
    graphApi.listEvidence('PERSON', person.id).then((d) => setItems((d as unknown as { data?: Ev[] }).data ?? (d as Ev[]))).catch(() => setItems([]));
  };
  useEffect(reload, [person.id]);

  const canEdit = person.edit === 'DIRECT';

  return (
    <section>
      <h3 className="text-xs font-semibold uppercase tracking-wide text-white/40 mb-2">Bukti &amp; sumber</h3>
      {items === null ? (
        <p className="text-xs text-white/35">Memuat…</p>
      ) : items.length === 0 ? (
        <p className="text-xs text-white/35 mb-2">Belum ada bukti yang dapat Anda lihat.</p>
      ) : (
        <ul className="space-y-1.5 mb-2">
          {items.map((ev) => (
            <li key={ev.id} className="rounded-lg bg-white/5 border border-white/10 px-3 py-2">
              <div className="flex items-center gap-2">
                <span className="text-xs font-medium text-white/80">{EVIDENCE_KIND_LABEL[ev.kind] ?? ev.kind}</span>
                <span className="text-[10px] rounded px-1.5 py-0.5 bg-white/10 text-white/50">{EVIDENCE_VIS_LABEL[ev.visibility] ?? ev.visibility}</span>
                <span className="flex-1" />
                {canEdit && (
                  <button
                    type="button"
                    aria-label="Hapus bukti"
                    disabled={busy}
                    onClick={() => {
                      setBusy(true);
                      void graphApi.removeEvidence(ev.id).then(() => { reload(); flash('Bukti dihapus'); }).catch(() => flash('Gagal menghapus bukti')).finally(() => setBusy(false));
                    }}
                    className="text-white/30 hover:text-red-300 text-xs px-1"
                  >✕</button>
                )}
              </div>
              {ev.note && <p className="text-xs text-white/60 mt-1 whitespace-pre-wrap">{ev.note}</p>}
              {ev.fileUrl && (
                <a href={`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api'}`.replace(/\/api$/, '') + ev.fileUrl} target="_blank" rel="noreferrer" className="text-xs text-blue-300 hover:underline mt-1 inline-block">
                  Lihat berkas
                </a>
              )}
              <p className="text-[10px] text-white/30 mt-1">{ev.uploaderName}</p>
            </li>
          ))}
        </ul>
      )}
      {canEdit && (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            const note = ((fd.get('note') as string) ?? '').trim();
            const file = fileRef.current?.files?.[0];
            if (!note && !file) return;
            setBusy(true);
            void (async () => {
              const fileUrl = file ? (await graphApi.uploadEvidence(file)).url : undefined;
              await graphApi.addEvidence({
                targetType: 'PERSON', targetId: person.id,
                kind: fd.get('ekind') as string,
                note: note || undefined, fileUrl,
                visibility: fd.get('evis') as string,
              });
            })().then(() => { reload(); flash('Bukti ditambahkan'); e.currentTarget.reset(); })
              .catch((err) => flash(err instanceof Error ? err.message : 'Gagal menambah bukti'))
              .finally(() => setBusy(false));
          }}
        >
          <div className="flex gap-2">
            <select name="ekind" defaultValue="DOCUMENT" className="rounded-lg bg-white/5 border border-white/15 px-2 py-1.5 text-xs text-white">
              {Object.entries(EVIDENCE_KIND_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
            <select name="evis" defaultValue="PRIVATE" className="rounded-lg bg-white/5 border border-white/15 px-2 py-1.5 text-xs text-white">
              {Object.entries(EVIDENCE_VIS_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </div>
          <input ref={fileRef} type="file" accept="image/*,application/pdf" className="w-full text-xs text-white/50 file:mr-2 file:rounded-lg file:border-0 file:bg-white/10 file:px-2 file:py-1 file:text-xs file:text-white" />
          <textarea name="note" rows={2} placeholder="Catatan sumber (mis. scan akta kelahiran, keterangan pakde)" className={inputCls} />
          <button type="submit" disabled={busy} className="rounded-lg bg-blue-500/80 hover:bg-blue-500 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50">
            {busy ? 'Mengunggah…' : 'Tambah bukti'}
          </button>
        </form>
      )}
      <p className="text-[11px] text-white/35 mt-1">Bukti privat hanya terlihat pengunggah &amp; pengelola — pilih visibilitas sesuai kepekaan isinya.</p>
    </section>
  );
}
