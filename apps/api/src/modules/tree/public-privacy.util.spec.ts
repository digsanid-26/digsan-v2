import { religionForViewer, fieldPubliclyVisible, filterProfileForViewer, ANONYMOUS_NAME, filterMembersForViewer, type NodePrivacy } from './public-privacy.util';

const members = {
  self: { name: 'Adi', photo: 'a.jpg', email: 'adi@x.id' },
  'child-0': { name: 'Budi', photo: 'b.jpg', email: 'budi@x.id', phone: '0812', linkedUserId: 'u-budi', verified: true, username: 'budi' },
  'parent-0': { name: 'Bapak Slamet', photo: 'p.jpg', alive: false, graphPersonId: 'p1' },
  'child-1': { name: 'Dewi', photo: 'd.jpg', claimedByUserId: 'u-dewi' },
};
const privacy: Record<string, NodePrivacy> = {
  'child-0': { privacy: 'PRIVATE', living: true },
  'parent-0': { privacy: 'PRIVATE', living: false },
  'child-1': { privacy: 'FAMILY', living: true },
};
const privacyOf = (id: string) => privacy[id];

describe('family page privacy (F2-09)', () => {
  it('never exposes account ids; replaces them with hasAccount', () => {
    for (const viewerIsFamily of [true, false]) {
      const out = filterMembersForViewer(members, { viewerIsFamily, privacyOf });
      for (const m of Object.values(out)) {
        expect(m).not.toHaveProperty('linkedUserId');
        expect(m).not.toHaveProperty('claimedByUserId');
        expect(m).not.toHaveProperty('graphPersonId');
      }
      expect(out['child-0'].hasAccount).toBe(true);
      expect(out['child-1'].hasAccount).toBe(true);
      expect(out['parent-0'].hasAccount).toBe(false);
    }
  });

  it('family sees everything, including contacts and private living relatives', () => {
    const out = filterMembersForViewer(members, { viewerIsFamily: true, privacyOf });
    expect(out['child-0']).toMatchObject({ name: 'Budi', photo: 'b.jpg', email: 'budi@x.id', phone: '0812' });
  });

  it('others see no contacts, and private living people anonymously', () => {
    const out = filterMembersForViewer(members, { viewerIsFamily: false, privacyOf });
    expect(out.self).toEqual({ name: 'Adi', photo: 'a.jpg', hasAccount: false });
    expect(out['child-0']).toEqual({ name: ANONYMOUS_NAME, photo: null, verified: true, hasAccount: true, private: true });
    // The deceased keep their name even when marked private; FAMILY keeps name/photo.
    expect(out['parent-0']).toMatchObject({ name: 'Bapak Slamet', photo: 'p.jpg' });
    expect(out['child-1']).toMatchObject({ name: 'Dewi', photo: 'd.jpg' });
  });
});

describe('religionForViewer — agama sebagai data pribadi spesifik', () => {
  it('PRIVATE tidak pernah keluar, bahkan untuk keluarga', () => {
    expect(religionForViewer('ISLAM', 'PRIVATE', true)).toBeNull();
    expect(religionForViewer('ISLAM', 'PRIVATE', false)).toBeNull();
  });

  it('FAMILY hanya untuk keluarga, orang luar tidak', () => {
    expect(religionForViewer('ISLAM', 'FAMILY', true)).toBe('ISLAM');
    expect(religionForViewer('ISLAM', 'FAMILY', false)).toBeNull();
  });

  it('PUBLIC tampil untuk semua', () => {
    expect(religionForViewer('ISLAM', 'PUBLIC', false)).toBe('ISLAM');
    expect(religionForViewer('ISLAM', 'PUBLIC', true)).toBe('ISLAM');
  });

  it('agama kosong tidak pernah menghasilkan apa pun', () => {
    expect(religionForViewer(null, 'PUBLIC', true)).toBeNull();
    expect(religionForViewer(undefined, undefined, true)).toBeNull();
  });
});

describe('fieldPubliclyVisible + filterProfileForViewer — visibilitas per-bidang server-enforced', () => {
  it('bawaan jujur: tempat/tanggal lahir FAMILY, bidang lain PUBLIC', () => {
    expect(fieldPubliclyVisible('birthDate', null)).toBe(false);
    expect(fieldPubliclyVisible('birthPlace', undefined)).toBe(false);
    expect(fieldPubliclyVisible('bio', null)).toBe(true);
    expect(fieldPubliclyVisible('occupation', {})).toBe(true);
  });

  it('pengaturan pemilik menimpa bawaan dalam dua arah', () => {
    expect(fieldPubliclyVisible('bio', { bio: 'FAMILY' })).toBe(false);
    expect(fieldPubliclyVisible('birthDate', { birthDate: 'PUBLIC' })).toBe(true);
  });

  it('filter: non-keluarga tidak menerima bidang FAMILY, keluarga menerima utuh', () => {
    const profile = { name: 'A', bio: 'x', birthDate: 'd', occupation: 'PNS' } as any;
    const stranger = filterProfileForViewer(profile, { viewerIsFamily: false, privacy: undefined, visibility: { bio: 'FAMILY', birthDate: 'PUBLIC' } });
    expect(stranger.bio).toBeNull(); // pemilik membatasi
    expect(stranger.birthDate).toBe('d'); // pemilik membuka — menimpa bawaan FAMILY
    expect(stranger.occupation).toBe('PNS'); // bawaan PUBLIC
    const fam = filterProfileForViewer(profile, { viewerIsFamily: true, privacy: undefined, visibility: { bio: 'FAMILY' } });
    expect(fam.bio).toBe('x');
  });

  it('pagar PRIVATE orang hidup menang atas pembukaan bidang', () => {
    const profile = { bio: 'x', occupation: 'PNS' } as any;
    const r = filterProfileForViewer(profile, {
      viewerIsFamily: false,
      privacy: { privacy: 'PRIVATE', living: true },
      visibility: { bio: 'PUBLIC', occupation: 'PUBLIC' },
    });
    expect(r.bio).toBeNull();
    expect(r.occupation).toBeNull();
  });

  it('tanpa peta visibilitas: perilaku lama terjaga (lahir tidak keluar, lainnya keluar)', () => {
    const profile = { bio: 'x', birthDate: 'd', birthPlace: 'p', occupation: 'PNS' } as any;
    const r = filterProfileForViewer(profile, { viewerIsFamily: false, privacy: undefined });
    expect(r.birthDate).toBeNull();
    expect(r.birthPlace).toBeNull();
    expect(r.bio).toBe('x');
    expect(r.occupation).toBe('PNS');
  });
});
