import {
  can,
  capabilitiesOf,
  effectiveTier,
  tierRank,
  treeNeverLimited,
  TREE_BASELINE_CAPS,
  MembershipLike,
} from './entitlements.util';

const m = (tierKey: string, status: MembershipLike['status'] = 'ACTIVE'): MembershipLike => ({
  tierKey,
  status,
});

describe('entitlements.util', () => {
  it('JANJI DASAR: silsilah tidak pernah dibatasi tier — semua tier punya kapabilitas dasar silsilah', () => {
    expect(treeNeverLimited()).toBe(true);
    for (const tier of ['GENERAL', 'AGEN', 'SUPERAGEN', 'FAMILY']) {
      for (const cap of TREE_BASELINE_CAPS) {
        expect(can(m(tier), cap)).toBe(true);
      }
    }
  });

  it('tanpa membership sama dengan GENERAL', () => {
    expect(effectiveTier(null)).toBe('GENERAL');
    expect(can(null, 'tree.fullAccess')).toBe(true);
    expect(can(null, 'referral.link')).toBe(false);
  });

  it('GENERAL tidak punya kapabilitas kemitraan', () => {
    expect(can(m('GENERAL'), 'tree.earlyAccess')).toBe(false);
    expect(can(m('GENERAL'), 'commission.level1')).toBe(false);
    expect(can(m('GENERAL'), 'cemetery.proposeArea')).toBe(false);
  });

  it('AGEN menyerap alat super_user: early access + lingkaran tak terbatas', () => {
    expect(can(m('AGEN'), 'tree.earlyAccess')).toBe(true);
    expect(can(m('AGEN'), 'tree.unlimitedCircles')).toBe(true);
    expect(can(m('AGEN'), 'referral.link')).toBe(true);
    expect(can(m('AGEN'), 'commission.level1')).toBe(true);
    expect(can(m('AGEN'), 'commission.level2')).toBe(false);
  });

  it('SUPERAGEN punya level-2, dasbor jaringan, bebas iklan', () => {
    expect(can(m('SUPERAGEN'), 'commission.level2')).toBe(true);
    expect(can(m('SUPERAGEN'), 'network.dashboard')).toBe(true);
    expect(can(m('SUPERAGEN'), 'ads.lightOrFree')).toBe(true);
    expect(can(m('SUPERAGEN'), 'family.revenueShare')).toBe(false);
  });

  it('FAMILY punya bagi hasil — hanya FAMILY', () => {
    expect(can(m('FAMILY'), 'family.revenueShare')).toBe(true);
    expect(can(m('SUPERAGEN'), 'family.revenueShare')).toBe(false);
  });

  it('GRACE masih memakai hak tiernya (masa tenggang)', () => {
    expect(effectiveTier(m('SUPERAGEN', 'GRACE'))).toBe('SUPERAGEN');
    expect(can(m('SUPERAGEN', 'GRACE'), 'network.dashboard')).toBe(true);
  });

  it('EXPIRED dan REVOKED jatuh kembali ke GENERAL', () => {
    expect(effectiveTier(m('SUPERAGEN', 'EXPIRED'))).toBe('GENERAL');
    expect(effectiveTier(m('FAMILY', 'REVOKED'))).toBe('GENERAL');
    expect(can(m('SUPERAGEN', 'EXPIRED'), 'tree.fullAccess')).toBe(true); // data keluarga tidak pernah terkunci
    expect(can(m('SUPERAGEN', 'EXPIRED'), 'network.dashboard')).toBe(false);
  });

  it('tier tidak dikenal diperlakukan GENERAL', () => {
    expect(effectiveTier(m('PALSU'))).toBe('GENERAL');
    expect(tierRank('PALSU')).toBe(0);
  });

  it('urutan tier benar', () => {
    expect(tierRank('GENERAL')).toBeLessThan(tierRank('AGEN'));
    expect(tierRank('AGEN')).toBeLessThan(tierRank('SUPERAGEN'));
    expect(tierRank('SUPERAGEN')).toBeLessThan(tierRank('FAMILY'));
  });

  it('capabilitiesOf konsisten dengan can()', () => {
    for (const tier of ['GENERAL', 'AGEN', 'SUPERAGEN', 'FAMILY']) {
      const caps = capabilitiesOf(m(tier));
      for (const cap of caps) expect(can(m(tier), cap)).toBe(true);
    }
  });
});
