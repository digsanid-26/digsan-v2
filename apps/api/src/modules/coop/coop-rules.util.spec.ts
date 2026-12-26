import {
  checkEligibility, nextMemberStatus, canVote, validateSavingEntry, isDuplicateWajib,
  wajibPeriod, quorum, formatMemberNo, nisbahFits, MIN_MEMBER_AGE,
} from './coop-rules.util';

describe('coop-rules — kelayakan anggota', () => {
  const base = { identityVerified: true, declaredWni: true, ageYears: 30 };

  it('memenuhi syarat bila lengkap', () => {
    expect(checkEligibility(base).ok).toBe(true);
  });
  it('wajib identitas terverifikasi (MB-05)', () => {
    const r = checkEligibility({ ...base, identityVerified: false });
    expect(r.ok).toBe(false);
    expect(r.reasons.join()).toMatch(/verifikasi/i);
  });
  it('wajib WNI — anggota primer koperasi', () => {
    expect(checkEligibility({ ...base, declaredWni: false }).ok).toBe(false);
  });
  it('wajib dewasa', () => {
    expect(checkEligibility({ ...base, ageYears: MIN_MEMBER_AGE - 1 }).ok).toBe(false);
    expect(checkEligibility({ ...base, ageYears: MIN_MEMBER_AGE }).ok).toBe(true);
  });
  it('usia tidak diketahui tidak menghalangi — verifikasi KTP sudah menjamin', () => {
    expect(checkEligibility({ ...base, ageYears: null }).ok).toBe(true);
  });
});

describe('coop-rules — transisi status', () => {
  it('alur bahagia: CALON → ANGGOTA', () => {
    const r = nextMemberStatus('CALON', 'approve');
    expect(r.ok && r.next).toBe('ANGGOTA');
  });
  it('penolakan menghasilkan DITOLAK, dan boleh mengajukan ulang', () => {
    expect(nextMemberStatus('CALON', 'reject')).toEqual({ ok: true, next: 'DITOLAK' });
    expect(nextMemberStatus('DITOLAK', 'reapply')).toEqual({ ok: true, next: 'CALON' });
  });
  it('wafat memicu alur waris', () => {
    const r = nextMemberStatus('ANGGOTA', 'decease');
    expect(r.ok && r.next).toBe('WAFAT');
  });
  it('transisi mustahil ditolak', () => {
    expect(nextMemberStatus('ANGGOTA', 'approve').ok).toBe(false);
    expect(nextMemberStatus('BERHENTI', 'resign').ok).toBe(false);
    expect(nextMemberStatus('WAFAT', 'reapply').ok).toBe(false);
  });
  it('hanya ANGGOTA yang memiliki suara — bukan calon, bukan yang berhenti', () => {
    expect(canVote('ANGGOTA')).toBe(true);
    expect(canVote('CALON')).toBe(false);
    expect(canVote('BERHENTI')).toBe(false);
    expect(canVote('WAFAT')).toBe(false);
  });
});

describe('coop-rules — simpanan', () => {
  const base = {
    memberStatus: 'ANGGOTA' as const, hasPokok: false, sukarelaBalance: 500_000,
  };

  it('pokok sekali seumur keanggotaan', () => {
    expect(validateSavingEntry({ ...base, kind: 'POKOK', direction: 'SETOR', amount: 100_000 }).ok).toBe(true);
    const dup = validateSavingEntry({ ...base, kind: 'POKOK', direction: 'SETOR', amount: 100_000, hasPokok: true });
    expect(dup.ok).toBe(false);
    expect(dup.error).toMatch(/sekali seumur/i);
  });
  it('pokok tidak dapat ditarik selama menjadi anggota', () => {
    const r = validateSavingEntry({ ...base, kind: 'POKOK', direction: 'TARIK', amount: 1 });
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/tidak dapat ditarik/i);
  });
  it('wajib tidak dapat ditarik', () => {
    expect(validateSavingEntry({ ...base, kind: 'WAJIB', direction: 'TARIK', amount: 1 }).ok).toBe(false);
  });
  it('hanya sukarela yang dapat ditarik, dan tidak melebihi saldo', () => {
    expect(validateSavingEntry({ ...base, kind: 'SUKARELA', direction: 'TARIK', amount: 500_000 }).ok).toBe(true);
    expect(validateSavingEntry({ ...base, kind: 'SUKARELA', direction: 'TARIK', amount: 500_001 }).ok).toBe(false);
  });
  it('calon tidak dapat mencatat simpanan', () => {
    expect(validateSavingEntry({ ...base, memberStatus: 'CALON', kind: 'SUKARELA', direction: 'SETOR', amount: 1 }).ok).toBe(false);
  });
  it('nominal harus masuk akal', () => {
    expect(validateSavingEntry({ ...base, kind: 'SUKARELA', direction: 'SETOR', amount: 0 }).ok).toBe(false);
    expect(validateSavingEntry({ ...base, kind: 'SUKARELA', direction: 'SETOR', amount: -5 }).ok).toBe(false);
  });
  it('wajib satu per bulan', () => {
    expect(isDuplicateWajib(['2026-11'], '2026-12')).toBe(false);
    expect(isDuplicateWajib(['2026-12'], '2026-12')).toBe(true);
  });
  it('format periode benar', () => {
    expect(wajibPeriod(new Date(Date.UTC(2026, 11, 15)))).toBe('2026-12');
  });
});

describe('coop-rules — kuorum & suara', () => {
  it('kuorum terukur', () => {
    expect(quorum(100, 51, 50).ok).toBe(true);
    expect(quorum(100, 49, 50).ok).toBe(false);
    expect(quorum(3, 2, 50).ok).toBe(true); // ceil(1.5) = 2
  });
  it('nomor anggota berformat baku', () => {
    expect(formatMemberNo(2026, 7)).toBe('KSD-2026-0007');
    expect(formatMemberNo(2026, 1234)).toBe('KSD-2026-1234');
  });
  it('nisbah tidak pernah melebihi 100%', () => {
    expect(nisbahFits(60, 40)).toBe(true);
    expect(nisbahFits(60, 40.01)).toBe(false);
    expect(nisbahFits(0, 100)).toBe(true);
  });
});

// ─── KP-06 — RAT digital ───

import {
  canCastVote, resolutionOutcome, tallyVotes, nextMeetingStatus, validateVoteChoice,
  roleConflict, validateVeto,
} from './coop-rules.util';

describe('KP-06 pemungutan suara', () => {
  it('pilihan suara hanya SETUJU/TOLAK/ABSTAIN', () => {
    expect(validateVoteChoice('SETUJU')).toBe(true);
    expect(validateVoteChoice('ABSTAIN')).toBe(true);
    expect(validateVoteChoice('YA')).toBe(false);
    expect(validateVoteChoice('')).toBe(false);
  });

  it('calon & bukan anggota tidak memiliki suara', () => {
    const r = canCastVote({ resolutionStatus: 'DIBUKA', memberStatus: 'CALON', votingClosesAt: null, now: new Date() });
    expect(r.ok).toBe(false);
    expect(r.error).toContain('satu anggota satu suara');
  });

  it('suara pada resolusi DRAF ditolak — belum dibuka pengurus', () => {
    const r = canCastVote({ resolutionStatus: 'DRAF', memberStatus: 'ANGGOTA', votingClosesAt: null, now: new Date() });
    expect(r.ok).toBe(false);
    expect(r.error).toContain('belum dibuka');
  });

  it('suara pada resolusi DITUTUP ditolak — suara tidak berubah lagi', () => {
    const r = canCastVote({ resolutionStatus: 'DITUTUP', memberStatus: 'ANGGOTA', votingClosesAt: null, now: new Date() });
    expect(r.ok).toBe(false);
    expect(r.error).toContain('tidak dapat diubah');
  });

  it('masa pemungutan daring dihormati', () => {
    const past = new Date(Date.now() - 1000);
    const r = canCastVote({ resolutionStatus: 'DIBUKA', memberStatus: 'ANGGOTA', votingClosesAt: past, now: new Date() });
    expect(r.ok).toBe(false);
    const future = new Date(Date.now() + 60000);
    const r2 = canCastVote({ resolutionStatus: 'DIBUKA', memberStatus: 'ANGGOTA', votingClosesAt: future, now: new Date() });
    expect(r2.ok).toBe(true);
  });

  it('hasil: SETUJU > TOLAK diterima; seri berarti ditolak; abstain tidak menentukan', () => {
    expect(resolutionOutcome({ setuju: 5, tolak: 3, abstain: 2 }).outcome).toBe('DITERIMA');
    expect(resolutionOutcome({ setuju: 3, tolak: 5, abstain: 10 }).outcome).toBe('DITOLAK');
    expect(resolutionOutcome({ setuju: 4, tolak: 4, abstain: 99 }).outcome).toBe('DITOLAK');
  });

  it('tally menghitung tepat', () => {
    const t = tallyVotes(['SETUJU', 'SETUJU', 'TOLAK', 'ABSTAIN']);
    expect(t).toEqual({ setuju: 2, tolak: 1, abstain: 1 });
  });

  it('transisi rapat: hanya DIJADWALKAN→BERLANGSUNG→SELESAI', () => {
    expect(nextMeetingStatus('DIJADWALKAN', 'open').ok).toBe(true);
    expect(nextMeetingStatus('BERLANGSUNG', 'open').ok).toBe(false);
    expect(nextMeetingStatus('BERLANGSUNG', 'conclude').ok).toBe(true);
    expect(nextMeetingStatus('SELESAI', 'conclude').ok).toBe(false);
    expect(nextMeetingStatus('DIJADWALKAN', 'conclude').ok).toBe(false);
  });
});

describe('KP-07 register peran & veto', () => {
  it('pengawas tidak boleh merangkap pengurus, dan sebaliknya', () => {
    expect(roleConflict(['KETUA'], 'PENGAWAS')).toContain('Pengawas tidak boleh');
    expect(roleConflict(['PENGAWAS'], 'BENDAHARA')).toContain('independensi');
    expect(roleConflict([], 'PENGAWAS')).toBeNull();
  });

  it('pelindung tidak boleh memegang peran lain apa pun — dua arah', () => {
    expect(roleConflict(['SEKRETARIS'], 'PELINDUNG')).toContain('veto harus bebas');
    expect(roleConflict(['PELINDUNG'], 'KETUA')).toContain('tidak dapat diangkat');
  });

  it('peran sama yang masih aktif ditolak', () => {
    expect(roleConflict(['BENDAHARA'], 'BENDAHARA')).toContain('sudah memegang');
  });

  it('veto wajib tertulis dan memadai', () => {
    expect(validateVeto('', 'perubahan AD').ok).toBe(false);
    expect(validateVeto('alasan yang sangat panjang dan memadai untuk dipertimbangkan', '').ok).toBe(false);
    expect(validateVeto('pendek', 'subjeknya jelas').ok).toBe(false);
    expect(validateVeto('Alasan tertulis yang memadai panjangnya.', 'Perubahan AD pasal 9').ok).toBe(true);
  });
});

import {
  canAddNisbah, validateAkad, canTransitionAkadStatus, validateAdendum,
} from './coop-rules.util';

describe('KP-09 — akad syirkah (aturan murni)', () => {
  it('nisbah baru diterima bila jumlah aktif masih di bawah 100%', () => {
    expect(canAddNisbah(60, 40).ok).toBe(true);
    expect(canAddNisbah(0, 25).ok).toBe(true);
  });

  it('jumlah nisbah tidak pernah melebihi 100% — koperasi tidak membagikan lebih dari yang dihasilkan', () => {
    const r = canAddNisbah(70, 35);
    expect(r.ok).toBe(false);
    expect(r.error).toContain('100%');
  });

  it('nisbah nol/negatif/lebih 100 ditolak', () => {
    expect(canAddNisbah(0, 0).ok).toBe(false);
    expect(canAddNisbah(0, -5).ok).toBe(false);
    expect(canAddNisbah(0, 101).ok).toBe(false);
    expect(canAddNisbah(0, 100).ok).toBe(true);
  });

  it('akad tanpa nilai atau tanpa tanggal ditolak — akad adalah peristiwa hukum', () => {
    expect(validateAkad({ amount: 0, nisbahPercent: 20, akadDate: '2026-01-01' }).ok).toBe(false);
    expect(validateAkad({ amount: 1000000, nisbahPercent: 20 }).ok).toBe(false);
    expect(validateAkad({ amount: 1000000, nisbahPercent: 20, akadDate: '2026-01-01' }).ok).toBe(true);
  });

  it('status akad bergerak satu arah: AKTIF ke terminal, terminal tidak dibuka kembali', () => {
    expect(canTransitionAkadStatus('AKTIF', 'BERAKHIR').ok).toBe(true);
    expect(canTransitionAkadStatus('AKTIF', 'DIALIHKAN').ok).toBe(true);
    expect(canTransitionAkadStatus('AKTIF', 'DIWARISKAN').ok).toBe(true);
    expect(canTransitionAkadStatus('BERAKHIR', 'AKTIF').ok).toBe(false);
    expect(canTransitionAkadStatus('DIWARISKAN', 'DIALIHKAN').ok).toBe(false);
    expect(canTransitionAkadStatus('AKTIF', 'AKTIF').ok).toBe(false);
  });

  it('adendum tanpa alasan tertulis ditolak — perubahan akad bukan bisikan', () => {
    expect(validateAdendum('NISBAH', '').ok).toBe(false);
    expect(validateAdendum('NISBAH', 'singkat').ok).toBe(false);
    expect(validateAdendum('NISBAH', 'Disepakati ulang dalam musyawarah penyerta tanggal 10 Januari.').ok).toBe(true);
    expect(validateAdendum('NGACO', 'Alasan yang cukup panjang untuk lulus').ok).toBe(false);
  });
});

import {
  computeInheritanceSavings, canContinueInheritance, validateDeceaseNote,
} from './coop-rules.util';

describe('KP-12 — pewarisan (aturan murni)', () => {
  it('saldo warisan per jenis: setor dikurangi tarik, tidak pernah negatif', () => {
    const out = computeInheritanceSavings([
      { kind: 'POKOK', direction: 'SETOR', amount: 100000 },
      { kind: 'WAJIB', direction: 'SETOR', amount: 50000 },
      { kind: 'WAJIB', direction: 'SETOR', amount: 50000 },
      { kind: 'SUKARELA', direction: 'SETOR', amount: 200000 },
      { kind: 'SUKARELA', direction: 'TARIK', amount: 50000 },
    ]);
    expect(out).toEqual({ POKOK: 100000, WAJIB: 100000, SUKARELA: 150000 });
  });

  it('tarik berlebih tidak menghasilkan saldo negatif', () => {
    const out = computeInheritanceSavings([
      { kind: 'SUKARELA', direction: 'SETOR', amount: 100000 },
      { kind: 'SUKARELA', direction: 'TARIK', amount: 150000 },
    ]);
    expect(out.SUKARELA).toBe(0);
  });

  it('melanjutkan warisan: ahli waris harus anggota aktif dan bukan pewaris', () => {
    expect(canContinueInheritance({ deceasedStatus: 'WAFAT', heirMemberStatus: 'ANGGOTA', sameMember: false, alreadyResolved: false }).ok).toBe(true);
    expect(canContinueInheritance({ deceasedStatus: 'WAFAT', heirMemberStatus: 'CALON', sameMember: false, alreadyResolved: false }).ok).toBe(false);
    expect(canContinueInheritance({ deceasedStatus: 'WAFAT', heirMemberStatus: 'ANGGOTA', sameMember: true, alreadyResolved: false }).ok).toBe(false);
    expect(canContinueInheritance({ deceasedStatus: 'ANGGOTA', heirMemberStatus: 'ANGGOTA', sameMember: false, alreadyResolved: false }).ok).toBe(false);
    expect(canContinueInheritance({ deceasedStatus: 'WAFAT', heirMemberStatus: 'ANGGOTA', sameMember: false, alreadyResolved: true }).ok).toBe(false);
  });

  it('pencatatan wafat tanpa catatan memadai ditolak', () => {
    expect(validateDeceaseNote('').ok).toBe(false);
    expect(validateDeceaseNote('wafat').ok).toBe(false);
    expect(validateDeceaseNote('Wafat 20 Desember 2026 menurut kabar keluarga besar.').ok).toBe(true);
  });
});
