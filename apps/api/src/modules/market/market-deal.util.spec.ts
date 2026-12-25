import {
  nextDealStatus, statusAfterHandover, handoverComplete, hasReturn,
  actorOf, isOpenDeal, DealShape, HandoverShape,
} from './market-deal.util';

const deal = (status: DealShape['status'], mode: DealShape['mode'] = 'JUAL', pendingRevision = false): DealShape =>
  ({ status, mode, pendingRevision });
const handover = (kind: HandoverShape['kind'], owner: boolean, requester: boolean): HandoverShape => ({
  kind,
  confirmedByOwnerAt: owner ? new Date() : null,
  confirmedByRequesterAt: requester ? new Date() : null,
});

describe('nextDealStatus — transisi legal', () => {
  it('pemilik menyetujui pengajuan → DISEPAKATI', () => {
    expect(nextDealStatus(deal('DIAJUKAN'), 'accept', 'owner')).toEqual({ ok: true, status: 'DISEPAKATI' });
  });
  it('penawar TIDAK bisa menyetujui pengajuannya sendiri', () => {
    expect(nextDealStatus(deal('DIAJUKAN'), 'accept', 'requester').ok).toBe(false);
  });
  it('pemilik menolak → BATAL; pembatalan oleh dua pihak manapun → BATAL', () => {
    expect(nextDealStatus(deal('DIAJUKAN'), 'reject', 'owner').status).toBe('BATAL');
    expect(nextDealStatus(deal('DIAJUKAN'), 'cancel', 'requester').status).toBe('BATAL');
    expect(nextDealStatus(deal('DISEPAKATI'), 'cancel', 'owner').status).toBe('BATAL');
  });
  it('revisi yang tertunda memblokir persetujuan', () => {
    expect(nextDealStatus(deal('DIAJUKAN', 'JUAL', true), 'accept', 'owner').ok).toBe(false);
  });
  it('status terminal tidak bisa berubah (semua aksi)', () => {
    for (const s of ['SELESAI', 'BATAL', 'DIADMIN'] as const) {
      expect(nextDealStatus(deal(s), 'accept', 'owner').ok).toBe(false);
      expect(nextDealStatus(deal(s), 'cancel', 'owner').ok).toBe(false);
    }
  });
  it('musyawarah: eskalasi dari DISEPAKATI/BERLANGSUNG, selesai atau ke admin', () => {
    expect(nextDealStatus(deal('DISEPAKATI'), 'escalate', 'owner').status).toBe('MUSYAWARAH');
    expect(nextDealStatus(deal('BERLANGSUNG', 'SEWA'), 'escalate', 'requester').status).toBe('MUSYAWARAH');
    expect(nextDealStatus(deal('DIAJUKAN'), 'escalate', 'owner').ok).toBe(false);
    expect(nextDealStatus(deal('MUSYAWARAH'), 'resolve_musyawarah', 'owner').status).toBe('SELESAI');
    expect(nextDealStatus(deal('MUSYAWARAH'), 'escalate_admin', 'owner').status).toBe('DIADMIN');
  });
  it('selama BERLANGSUNG tidak bisa cancel sepihak — hanya kembali/musyawarah', () => {
    expect(nextDealStatus(deal('BERLANGSUNG', 'SEWA'), 'cancel', 'owner').ok).toBe(false);
    expect(nextDealStatus(deal('BERLANGSUNG', 'SEWA'), 'confirm_kembali', 'owner').ok).toBe(true);
  });
});

describe('serah-terima dua pihak (P4)', () => {
  it('satu pihak saja TIDAK menyelesaikan apa pun', () => {
    expect(statusAfterHandover(deal('DISEPAKATI'), handover('SERAH', true, false))).toBeNull();
    expect(statusAfterHandover(deal('DISEPAKATI'), handover('SERAH', false, true))).toBeNull();
    expect(handoverComplete(handover('SERAH', true, false))).toBe(false);
  });
  it('JUAL/BERI/TUKAR/CARI: serah lengkap dua pihak → SELESAI langsung', () => {
    for (const m of ['JUAL', 'BERI', 'TUKAR', 'CARI'] as const) {
      expect(statusAfterHandover(deal('DISEPAKATI', m), handover('SERAH', true, true))).toBe('SELESAI');
    }
  });
  it('SEWA/PINJAM: serah → BERLANGSUNG, kembali → SELESAI', () => {
    for (const m of ['SEWA', 'PINJAM'] as const) {
      expect(hasReturn(m)).toBe(true);
      expect(statusAfterHandover(deal('DISEPAKATI', m), handover('SERAH', true, true))).toBe('BERLANGSUNG');
      expect(statusAfterHandover(deal('BERLANGSUNG', m), handover('KEMBALI', true, true))).toBe('SELESAI');
    }
  });
  it('KEMBALI tanpa dua pihak tidak menyelesaikan; KEMBALI pada JUAL mustahil', () => {
    expect(statusAfterHandover(deal('BERLANGSUNG', 'PINJAM'), handover('KEMBALI', true, false))).toBeNull();
    expect(statusAfterHandover(deal('DISEPAKATI', 'JUAL'), handover('KEMBALI', true, true))).toBeNull();
  });
});

describe('helper', () => {
  it('actorOf memetakan pemilik/penawar/orang luar', () => {
    expect(actorOf('o', 'o', 'r')).toBe('owner');
    expect(actorOf('r', 'o', 'r')).toBe('requester');
    expect(actorOf('x', 'o', 'r')).toBeNull();
  });
  it('isOpenDeal', () => {
    expect(isOpenDeal('DIAJUKAN')).toBe(true);
    expect(isOpenDeal('BERLANGSUNG')).toBe(true);
    expect(isOpenDeal('SELESAI')).toBe(false);
    expect(isOpenDeal('BATAL')).toBe(false);
  });
});
