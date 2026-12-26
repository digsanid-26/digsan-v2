/**
 * KP-13 — Pohon Keluarga Usaha (aturan murni).
 * KSU Digsan sebagai pusat/diri; Majelis Pelindung sebagai kakek-nenek;
 * pengurus & pengawas sebagai ayah-ibu/kakak-adik; kelompok peran anggota
 * sebagai kerabat; unit usaha sebagai anak-anak. Struktur dihitung murni
 * dari data register — tidak ada yang ditulis tangan.
 */

export interface PohonNode {
  id: string;
  kind: 'pelindung' | 'pengurus' | 'pengawas' | 'grup' | 'pusat' | 'pekerja' | 'unit';
  label: string;
  sublabel?: string;
  count?: number;
  nominal?: Record<string, number>; // hanya diisi bila penonton berhak
  children?: PohonNode[];
}

export interface PohonInput {
  pelindung: Array<{ name: string; note?: string | null }>;
  pengurus: Array<{ name: string; note?: string | null }>;
  pengawas: Array<{ name: string; note?: string | null }>;
  grupAnggota: Array<{ roleGroup: string; count: number }>;
  units: Array<{ id: string; name: string; status: string; jumlahPenyerta: number }>;
  sensitif?: {
    totalSimpanan: number;
    totalPenyertaan: number;
    shuTahunBerjalan: number;
  };
  berhak: boolean; // pengurus/pengawas/admin — berhak angka sensitif
}

const GRUP_LABEL: Record<string, string> = {
  PENDIRI: 'Pendiri',
  PEKERJA: 'Pekerja',
  KONSUMEN: 'Konsumen',
  INVESTOR: 'Investor — menyokong, tidak memiliki',
  PENDAMPING: 'Pendamping',
};

export function buildPohonUsaha(input: PohonInput): PohonNode {
  const nominal = input.berhak && input.sensitif ? input.sensitif : undefined;

  const pelindungNode: PohonNode = {
    id: 'pelindung',
    kind: 'pelindung',
    label: 'Majelis Pelindung',
    sublabel: 'menjaga, tidak ikut campur sehari-hari',
    count: input.pelindung.length,
  };

  const pengurusNode: PohonNode = {
    id: 'pengurus',
    kind: 'pengurus',
    label: 'Pengurus',
    sublabel: 'ayah-ibu yang mengasuh sehari-hari',
    count: input.pengurus.length,
  };

  const pengawasNode: PohonNode = {
    id: 'pengawas',
    kind: 'pengawas',
    label: 'Pengawas',
    sublabel: 'kakak-adik yang mengawasi',
    count: input.pengawas.length,
  };

  const grupNodes: PohonNode[] = input.grupAnggota
    .filter((g) => g.count > 0)
    .map((g) => ({
      id: `grup-${g.roleGroup}`,
      kind: 'grup' as const,
      label: GRUP_LABEL[g.roleGroup] ?? g.roleGroup,
      count: g.count,
    }));

  const unitNodes: PohonNode[] = input.units.map((u, i) => ({
    id: `unit-${u.id}`,
    kind: 'unit' as const,
    label: u.name,
    sublabel: `anak ke-${i + 1} — ${u.status.toLowerCase()}${u.jumlahPenyerta > 0 ? `, ${u.jumlahPenyerta} penyerta` : ''}`,
  }));

  return {
    id: 'pusat',
    kind: 'pusat',
    label: 'KSU Digsan',
    sublabel: 'pusat/diri — koperasi serba usaha multi pihak',
    nominal: nominal ? {
      totalSimpanan: nominal.totalSimpanan,
      totalPenyertaan: nominal.totalPenyertaan,
      shuTahunBerjalan: nominal.shuTahunBerjalan,
    } : undefined,
    children: [pelindungNode, pengurusNode, pengawasNode, ...grupNodes, ...unitNodes],
  };
}

/** Versi publik: struktur saja — tanpa nominal, tanpa nama orang. */
export function buildPohonPublik(input: Omit<PohonInput, 'berhak' | 'sensitif'>): PohonNode {
  return buildPohonUsaha({ ...input, berhak: false });
}
