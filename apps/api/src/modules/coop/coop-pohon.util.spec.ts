import { buildPohonUsaha, buildPohonPublik } from './coop-pohon.util';

const input = {
  pelindung: [{ name: 'Kakek A' }],
  pengurus: [{ name: 'Ketua B' }, { name: 'Bendahara C' }],
  pengawas: [{ name: 'Pengawas D' }],
  grupAnggota: [
    { roleGroup: 'PEKERJA', count: 12 },
    { roleGroup: 'KONSUMEN', count: 30 },
    { roleGroup: 'INVESTOR', count: 4 },
    { roleGroup: 'PENDAMPING', count: 0 },
  ],
  units: [
    { id: 'u1', name: 'Kebun Pala', status: 'AKTIF', jumlahPenyerta: 3 },
    { id: 'u2', name: 'Katering', status: 'AKTIF', jumlahPenyerta: 2 },
  ],
  sensitif: { totalSimpanan: 50000000, totalPenyertaan: 120000000, shuTahunBerjalan: 8000000 },
};

describe('KP-13 — pohon keluarga usaha (aturan murni)', () => {
  it('pusat adalah KSU Digsan dengan pelindung, pengurus, pengawas, grup, dan unit', () => {
    const t = buildPohonUsaha({ ...input, berhak: true });
    expect(t.kind).toBe('pusat');
    expect(t.label).toBe('KSU Digsan');
    const kinds = (t.children ?? []).map((c) => c.kind);
    expect(kinds).toContain('pelindung');
    expect(kinds).toContain('pengurus');
    expect(kinds).toContain('pengawas');
    expect(kinds.filter((k) => k === 'unit')).toHaveLength(2);
    expect(kinds.filter((k) => k === 'grup')).toHaveLength(3); // pendamping 0 tidak digambar
  });

  it('nominal sensitif hanya ada bila penonton berhak', () => {
    const berhak = buildPohonUsaha({ ...input, berhak: true });
    expect(berhak.nominal?.totalSimpanan).toBe(50000000);
    const biasa = buildPohonUsaha({ ...input, berhak: false });
    expect(biasa.nominal).toBeUndefined();
  });

  it('versi publik tidak pernah memuat nominal — meskipun data sensitif diberikan', () => {
    const pub = buildPohonPublik(input);
    expect(pub.nominal).toBeUndefined();
    expect(JSON.stringify(pub)).not.toContain('50000000');
    expect(JSON.stringify(pub)).not.toContain('120000000');
  });

  it('investor tercap sebagai menyokong, tidak memiliki', () => {
    const t = buildPohonUsaha({ ...input, berhak: false });
    const inv = (t.children ?? []).find((c) => c.id === 'grup-INVESTOR');
    expect(inv?.label).toContain('tidak memiliki');
  });
});
