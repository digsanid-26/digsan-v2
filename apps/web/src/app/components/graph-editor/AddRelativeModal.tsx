'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { X, UserPlus, Search, AtSign, Users } from 'lucide-react';
import { graphApi, treeApi, type AddRelativePayload, type GraphEditorData, type EditorPerson, type PersonSuggestion } from '@/lib/tree';

/**
 * F3-08b — add a relative through the graph write API: a new person, someone
 * already in the family, or an account by username (stays PROPOSED until they
 * confirm). "Search before create" (F2-05): while typing a new name, existing
 * persons in the family graph are suggested to prevent duplicates.
 */

type Source = 'create' | 'existing' | 'account';
type Kind = 'parent' | 'child' | 'partner' | 'sibling';

const KIND_TITLE: Record<Kind, string> = { parent: 'Orang tua', child: 'Anak', partner: 'Pasangan', sibling: 'Saudara' };
const inputCls = 'w-full rounded-lg bg-white/5 border border-white/15 px-3 py-2 text-sm text-white placeholder-white/30 focus:outline-none focus:border-blue-400/60';
const labelCls = 'block text-xs text-white/50 mb-1';

interface Props {
  data: GraphEditorData;
  of: EditorPerson;
  as: Kind;
  onClose: () => void;
  onDone: (warnings: string[]) => void | Promise<void>;
  onError: (msg: string) => void;
}

export default function AddRelativeModal({ data, of, as, onClose, onDone, onError }: Props) {
  const [source, setSource] = useState<Source>('create');
  const [name, setName] = useState('');
  const [sex, setSex] = useState<'MALE' | 'FEMALE'>('MALE');
  const [deceased, setDeceased] = useState(false);
  const [birthDate, setBirthDate] = useState('');
  const [birthPlace, setBirthPlace] = useState('');
  const [username, setUsername] = useState('');
  const [existingId, setExistingId] = useState('');
  const [otherParentId, setOtherParentId] = useState<string>('');
  const [unionStatus, setUnionStatus] = useState<'ONGOING' | 'DIVORCED' | 'WIDOWED' | 'UNKNOWN'>('ONGOING');
  const [parentageKind, setParentageKind] = useState<'BIOLOGICAL' | 'ADOPTIVE' | 'STEP' | 'FOSTER' | 'GUARDIAN'>('BIOLOGICAL');
  const [sibType, setSibType] = useState<'kandung' | 'seayah' | 'seibu' | 'tiri' | 'angkat'>('kandung');
  const [sharedParentPick, setSharedParentPick] = useState('');
  const [stepParentId, setStepParentId] = useState('');
  const [suggestions, setSuggestions] = useState<PersonSuggestion[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const partners = useMemo(() => {
    const out: EditorPerson[] = [];
    for (const u of data.unions) {
      if (!u.bId) continue;
      if (u.aId === of.id || u.bId === of.id) {
        const other = data.persons.find((p) => p.id === (u.aId === of.id ? u.bId : u.aId));
        if (other) out.push(other);
      }
    }
    return out;
  }, [data, of.id]);

  const parents = useMemo(() => {
    const ids = data.parentages.filter((p) => p.childId === of.id && ['BIOLOGICAL', 'ADOPTIVE'].includes(p.kind)).map((p) => p.parentId);
    return ids.map((id) => data.persons.find((p) => p.id === id)).filter((p): p is EditorPerson => !!p);
  }, [data, of.id]);

  // Step-parent candidates (F5-03): partners of my parents who are not themselves my parents.
  const stepParents = useMemo(() => {
    const parentIds = new Set(parents.map((p) => p.id));
    const out = new Map<string, EditorPerson>();
    for (const u of data.unions) {
      if (!u.bId) continue;
      for (const pid of parentIds) {
        if (u.aId !== pid && u.bId !== pid) continue;
        const otherId = u.aId === pid ? u.bId : u.aId;
        if (!otherId || parentIds.has(otherId) || otherId === of.id) continue;
        const person = data.persons.find((p) => p.id === otherId);
        if (person && !person.isPlaceholder) out.set(otherId, person);
      }
    }
    return [...out.values()];
  }, [data.unions, data.persons, parents, of.id]);

  const candidates = useMemo(
    () => data.persons.filter((p) => p.id !== of.id && !p.isPlaceholder).sort((a, b) => a.displayName.localeCompare(b.displayName)),
    [data.persons, of.id],
  );

  // Default: a child comes from the ongoing union when there is exactly one.
  useEffect(() => {
    const ongoing = data.unions.find((u) => u.bId && u.status === 'ONGOING' && (u.aId === of.id || u.bId === of.id));
    if (as === 'child' && ongoing) setOtherParentId(ongoing.aId === of.id ? ongoing.bId! : ongoing.aId);
  }, [as, data.unions, of.id]);

  // Search before create: while typing a new name, show persons already in the graph.
  useEffect(() => {
    if (source !== 'create' || name.trim().length < 2) { setSuggestions([]); return; }
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(async () => {
      try {
        setSuggestions(await treeApi.suggestPersons({ q: name.trim() }));
      } catch {
        setSuggestions([]);
      }
    }, 300);
    return () => { if (debounceRef.current) clearTimeout(debounceRef.current); };
  }, [name, source]);

  const submit = async () => {
    setError(null);
    const payload: AddRelativePayload = { as, of: of.id };
    if (source === 'create') {
      if (!name.trim()) return setError('Nama wajib diisi');
      payload.person = {
        displayName: name.trim(),
        sex,
        vitalStatus: deceased ? 'DECEASED' : 'LIVING',
        ...(birthDate && { birthDate }),
        ...(birthPlace.trim() && { birthPlace: birthPlace.trim() }),
      };
    } else if (source === 'existing') {
      if (!existingId) return setError('Pilih orangnya');
      payload.personId = existingId;
    } else {
      const u = username.trim().replace(/^@/, '');
      if (!u) return setError('Username wajib diisi');
      payload.username = u;
    }
    if (as === 'child' && otherParentId && otherParentId !== payload.personId) payload.otherParentId = otherParentId;
    if (as === 'partner') payload.unionStatus = unionStatus;
    if ((as === 'child' || as === 'parent') && parentageKind !== 'BIOLOGICAL') payload.kind = parentageKind;
    if (as === 'sibling') {
      if (sibType === 'tiri') {
        // A step-sibling is the child of a step-parent — record them as that person's child.
        if (!stepParentId) return setError('Pilih orang tua tiri (pasangan orang tua Anda)');
        payload.as = 'child';
        payload.of = stepParentId;
      } else if (sibType === 'seayah' || sibType === 'seibu') {
        if (!sharedParentPick) return setError(sibType === 'seayah' ? 'Pilih ayah yang dibagi' : 'Pilih ibu yang dibagi');
        payload.sharedParentIds = [sharedParentPick];
      } else if (sibType === 'angkat') {
        payload.kind = 'ADOPTIVE';
      }
      // kandung: all lineage parents are shared (the default).
    }

    setSaving(true);
    try {
      const res = await graphApi.addRelative(payload);
      await onDone(res.warnings ?? []);
    } catch (e) {
      setSaving(false);
      setError(e instanceof Error ? e.message : 'Gagal menambah anggota keluarga');
      onError(e instanceof Error ? e.message : 'Gagal menambah anggota keluarga');
    }
  };

  const tabCls = (s: Source) => `flex-1 flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-medium transition-colors ${source === s ? 'bg-blue-500 text-white' : 'bg-white/5 text-white/60 hover:bg-white/10'}`;

  return (
    <div className="fixed inset-0 z-40 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm p-0 sm:p-4" onClick={onClose}>
      <div className="w-full sm:max-w-md max-h-[90vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl bg-slate-900 border border-white/10 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between p-4 border-b border-white/10">
          <h2 className="text-white font-semibold">Tambah {KIND_TITLE[as].toLowerCase()} {of.isMe ? 'saya' : of.displayName}</h2>
          <button type="button" onClick={onClose} aria-label="Tutup" className="rounded-lg p-1.5 text-white/60 hover:bg-white/10"><X size={18} /></button>
        </div>

        <div className="p-4 space-y-4">
          <div className="flex gap-2">
            <button type="button" className={tabCls('create')} onClick={() => setSource('create')}><UserPlus size={14} /> Orang baru</button>
            <button type="button" className={tabCls('existing')} onClick={() => setSource('existing')}><Users size={14} /> Sudah ada</button>
            <button type="button" className={tabCls('account')} onClick={() => setSource('account')}><AtSign size={14} /> Akun</button>
          </div>

          {source === 'create' && (
            <div className="space-y-3">
              <div className="relative">
                <label className={labelCls}>Nama lengkap</label>
                <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder="Nama lengkap" autoFocus />
                {suggestions.length > 0 && (
                  <div className="mt-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-2">
                    <p className="text-[11px] text-amber-200/80 flex items-center gap-1 mb-1.5"><Search size={11} /> Sudah ada di silsilah? Pilih untuk menghindari duplikat:</p>
                    <ul className="space-y-1">
                      {suggestions.slice(0, 4).map((sug) => (
                        <li key={sug.personId}>
                          <button
                            type="button"
                            onClick={() => { setExistingId(sug.personId); setSource('existing'); setSuggestions([]); }}
                            className="w-full text-left rounded-md px-2 py-1.5 text-sm text-white hover:bg-white/10 flex items-center justify-between gap-2"
                          >
                            <span>{sug.displayName}{sug.hasAccount ? ' ✓' : ''}</span>
                            {sug.relation && <span className="text-[11px] text-white/40">{sug.relation}</span>}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={labelCls}>Jenis kelamin</label>
                  <select className={inputCls} value={sex} onChange={(e) => setSex(e.target.value as 'MALE' | 'FEMALE')}>
                    <option value="MALE">Laki-laki</option>
                    <option value="FEMALE">Perempuan</option>
                  </select>
                </div>
                <div>
                  <label className={labelCls}>Tanggal lahir (opsional)</label>
                  <input type="date" className={inputCls} value={birthDate} onChange={(e) => setBirthDate(e.target.value)} />
                </div>
              </div>
              <div>
                <label className={labelCls}>Tempat lahir (opsional)</label>
                <input className={inputCls} value={birthPlace} onChange={(e) => setBirthPlace(e.target.value)} />
              </div>
              <label className="flex items-center gap-2 text-sm text-white/70">
                <input type="checkbox" checked={deceased} onChange={(e) => setDeceased(e.target.checked)} className="rounded" />
                Sudah wafat
              </label>
            </div>
          )}

          {source === 'existing' && (
            <div>
              <label className={labelCls}>Pilih dari keluarga</label>
              <select className={inputCls} value={existingId} onChange={(e) => setExistingId(e.target.value)}>
                <option value="">— pilih —</option>
                {candidates.map((p) => (
                  <option key={p.id} value={p.id}>{p.displayName}{p.relation?.label ? ` (${p.relation.label})` : ''}</option>
                ))}
              </select>
              <p className="mt-1.5 text-[11px] text-white/40">Menghubungkan orang yang sudah tercatat mencegah duplikat.</p>
            </div>
          )}

          {source === 'account' && (
            <div>
              <label className={labelCls}>Username Digsan</label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-white/40 text-sm">@</span>
                <input className={`${inputCls} pl-7`} value={username} onChange={(e) => setUsername(e.target.value)} placeholder="username" />
              </div>
              <p className="mt-1.5 text-[11px] text-amber-200/70">Hubungan menunggu konfirmasi pemilik akun sebelum dianggap pasti.</p>
            </div>
          )}

          {(as === 'child' || as === 'parent') && (
            <div>
              <label className={labelCls}>Jenis hubungan</label>
              <select className={inputCls} value={parentageKind} onChange={(e) => setParentageKind(e.target.value as typeof parentageKind)}>
                <option value="BIOLOGICAL">Kandung</option>
                <option value="ADOPTIVE">Angkat</option>
                <option value="STEP">Tiri</option>
                <option value="FOSTER">Asuh</option>
                <option value="GUARDIAN">Wali</option>
              </select>
            </div>
          )}

          {as === 'child' && partners.length > 0 && (
            <div>
              <label className={labelCls}>Dari pasangan</label>
              <select className={inputCls} value={otherParentId} onChange={(e) => setOtherParentId(e.target.value)}>
                <option value="">Di luar ikatan / tidak diketahui</option>
                {partners.map((p) => (
                  <option key={p.id} value={p.id}>{p.displayName}</option>
                ))}
              </select>
            </div>
          )}

          {as === 'partner' && (
            <div>
              <label className={labelCls}>Status ikatan</label>
              <select className={inputCls} value={unionStatus} onChange={(e) => setUnionStatus(e.target.value as typeof unionStatus)}>
                <option value="ONGOING">Menikah</option>
                <option value="DIVORCED">Cerai</option>
                <option value="WIDOWED">Ditinggal wafat</option>
                <option value="UNKNOWN">Tidak diketahui</option>
              </select>
            </div>
          )}

          {as === 'sibling' && (
            <div className="space-y-3">
              <div>
                <label className={labelCls}>Jenis saudara</label>
                <select
                  className={inputCls}
                  value={sibType}
                  onChange={(e) => {
                    const v = e.target.value as typeof sibType;
                    setSibType(v);
                    if (v === 'seayah' || v === 'seibu') {
                      const want = v === 'seayah' ? 'MALE' : 'FEMALE';
                      const match = parents.filter((p) => p.sex === want);
                      setSharedParentPick(match.length === 1 ? match[0].id : '');
                    }
                    if (v === 'tiri' && stepParents.length === 1) setStepParentId(stepParents[0].id);
                  }}
                >
                  <option value="kandung">Kandung — satu ayah &amp; ibu</option>
                  <option value="seayah">Seayah — hanya satu ayah</option>
                  <option value="seibu">Seibu — hanya satu ibu</option>
                  <option value="tiri">Tiri — anak pasangan orang tua</option>
                  <option value="angkat">Angkat — anak angkat orang tua</option>
                </select>
              </div>

              {(sibType === 'seayah' || sibType === 'seibu') && (
                parents.length === 0 ? (
                  <p className="text-[11px] text-amber-200/70">Orang tua belum tercatat — tambahkan ayah/ibu lebih dulu, atau pilih saudara kandung.</p>
                ) : (
                  <div>
                    <label className={labelCls}>{sibType === 'seayah' ? 'Ayah yang dibagi' : 'Ibu yang dibagi'}</label>
                    <select className={inputCls} value={sharedParentPick} onChange={(e) => setSharedParentPick(e.target.value)}>
                      <option value="">— pilih —</option>
                      {parents.map((p) => (
                        <option key={p.id} value={p.id}>{p.displayName}{p.sex === 'MALE' ? ' (ayah)' : p.sex === 'FEMALE' ? ' (ibu)' : ''}</option>
                      ))}
                    </select>
                  </div>
                )
              )}

              {sibType === 'tiri' && (
                stepParents.length === 0 ? (
                  <p className="text-[11px] text-amber-200/70">Saudara tiri adalah anak dari pasangan ayah/ibu Anda. Belum ada pasangan orang tua yang tercatat — tambahkan dulu pasangan ayah/ibu, lalu ulangi.</p>
                ) : (
                  <div>
                    <label className={labelCls}>Anak dari (orang tua tiri)</label>
                    <select className={inputCls} value={stepParentId} onChange={(e) => setStepParentId(e.target.value)}>
                      <option value="">— pilih —</option>
                      {stepParents.map((p) => (
                        <option key={p.id} value={p.id}>{p.displayName}</option>
                      ))}
                    </select>
                    <p className="mt-1 text-[11px] text-white/40">Saudara tiri tidak berbagi orang tua dengan Anda; ia dicatat sebagai anak orang tua tiri.</p>
                  </div>
                )
              )}

              {sibType === 'angkat' && (
                <p className="text-[11px] text-white/40">Dicatat sebagai anak angkat dari orang tua Anda (garis putus panjang).</p>
              )}

              {sibType === 'kandung' && parents.length === 0 && (
                <p className="text-[11px] text-white/40">Orang tua belum tercatat; keduanya akan dihubungkan lewat orang tua yang belum diketahui.</p>
              )}
            </div>
          )}

          {error && <p className="text-sm text-red-300">{error}</p>}

          <div className="flex gap-2 pt-1">
            <button type="button" onClick={onClose} className="flex-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 px-3 py-2.5 text-sm text-white/70">Batal</button>
            <button type="button" onClick={submit} disabled={saving} className="flex-1 rounded-lg bg-blue-500 hover:bg-blue-600 px-3 py-2.5 text-sm font-medium text-white disabled:opacity-50">
              {saving ? 'Menyimpan…' : 'Simpan'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
