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
