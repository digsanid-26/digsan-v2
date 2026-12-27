import { exportGedcom, GedcomInput } from './gedcom.util';

function fixture(): GedcomInput {
  return {
    persons: [
      { id: 'a', displayName: 'Andi', sex: 'MALE', birthDate: new Date(Date.UTC(1970, 0, 15)), birthDatePrecision: 'DAY' },
      { id: 'b', displayName: 'Bunga', sex: 'FEMALE' },
      { id: 'c', displayName: 'Citra', sex: 'FEMALE', birthDate: new Date(Date.UTC(1995, 5, 1)), birthDatePrecision: 'YEAR' },
    ],
    parentages: [
      { parentId: 'a', childId: 'c', kind: 'BIOLOGICAL' },
      { parentId: 'b', childId: 'c', kind: 'BIOLOGICAL' },
    ],
    unions: [{ id: 'u1', partnerAId: 'a', partnerBId: 'b', status: 'ONGOING', startDate: new Date(Date.UTC(1993, 2, 10)) }],
  };
}

describe('exportGedcom', () => {
  it('emits a valid header and trailer', () => {
    const out = exportGedcom(fixture());
    expect(out.startsWith('0 HEAD')).toBe(true);
    expect(out).toContain('2 VERS 5.5.1');
    expect(out).toContain('1 CHAR UTF-8');
    expect(out.trimEnd().endsWith('0 TRLR')).toBe(true);
  });

  it('exports individuals with sex, birth and death', () => {
    const out = exportGedcom(fixture());
    expect(out).toContain('0 @I1@ INDI');
    expect(out).toContain('1 NAME Andi');
    expect(out).toContain('1 SEX M');
    expect(out).toContain('1 BIRT\n2 DATE 15 JAN 1970');
    // Citra: year-only precision
    expect(out).toContain('2 DATE 1995');
  });

  it('links spouses and children through one FAM', () => {
    const out = exportGedcom(fixture());
    expect(out).toContain('0 @F1@ FAM');
    const fam = out.slice(out.indexOf('0 @F1@ FAM'));
    expect(fam).toContain('1 HUSB @I1@');
    expect(fam).toContain('1 WIFE @I2@');
    expect(fam).toContain('1 CHIL @I3@');
    expect(fam).toContain('1 MARR\n2 DATE 10 MAR 1993');
    // Cross references on the individuals.
    const citra = out.slice(out.indexOf('0 @I3@ INDI'), out.indexOf('0 @F1@ FAM'));
    expect(citra).toContain('1 FAMC @F1@');
    const andi = out.slice(out.indexOf('0 @I1@ INDI'), out.indexOf('0 @I2@ INDI'));
    expect(andi).toContain('1 FAMS @F1@');
  });

  it('marks adoptive parentage with a pedigree linkage', () => {
    const input = fixture();
    input.parentages = [
      { parentId: 'a', childId: 'c', kind: 'BIOLOGICAL' },
      { parentId: 'b', childId: 'c', kind: 'ADOPTIVE' },
    ];
    const out = exportGedcom(input);
    expect(out).toContain('1 FAMC @F1@\n2 PEDI adopted');
  });

  it('synthesizes a single-parent FAM when no union exists', () => {
    const input = fixture();
    input.unions = [];
    const out = exportGedcom(input);
    // F1 synthesized for parent group a (both parents share no union; they form a couple-less group)
    expect(out).toContain('NOTE Single-parent');
    expect(out).toContain('1 CHIL @I3@');
  });

  it('exports divorce as a DIV event', () => {
    const input = fixture();
    input.unions = [{ ...input.unions[0], status: 'DIVORCED', endDate: new Date(Date.UTC(2001, 9, 5)) }];
    const out = exportGedcom(input);
    expect(out).toContain('1 DIV\n2 DATE 5 OCT 2001');
  });

  it('formats precision variants', () => {
    const input: GedcomInput = {
      persons: [
        { id: 'x', displayName: 'X', birthDate: new Date(Date.UTC(1900, 3, 2)), birthDatePrecision: 'ABOUT', deathDate: new Date(Date.UTC(1980, 0, 1)), deathDatePrecision: 'BEFORE', vitalStatus: 'DECEASED' },
      ],
      parentages: [],
      unions: [],
    };
    const out = exportGedcom(input);
    expect(out).toContain('2 DATE ABT 2 APR 1900');
    expect(out).toContain('2 DATE BEF 1 JAN 1980');
  });

  it('sanitizes names and strips @ and newlines', () => {
    const input: GedcomInput = {
      persons: [{ id: 'x', displayName: 'A@yi\nBundar', sex: 'UNKNOWN' }],
      parentages: [],
      unions: [],
    };
    const out = exportGedcom(input);
    expect(out).toContain('1 NAME Ayi Bundar');
    expect(out).not.toContain('1 NAME A@yi');
  });

  it('PS-13 — exports burial with date, place and coordinates', () => {
    const input: GedcomInput = {
      persons: [{ id: 'x', displayName: 'Almarhum', sex: 'MALE', vitalStatus: 'DECEASED' }],
      parentages: [],
      unions: [],
      burials: [{
        personId: 'x',
        burialDate: '2024-01-15T00:00:00.000Z',
        burialDatePrecision: 'EXACT',
        place: 'TPU Karet Bivak, Jakarta Pusat',
        latitude: -6.2,
        longitude: 106.8,
      }],
    };
    const out = exportGedcom(input);
    expect(out).toContain('1 BURI');
    expect(out).toContain('2 DATE 15 JAN 2024');
    expect(out).toContain('2 PLAC TPU Karet Bivak, Jakarta Pusat');
    expect(out).toContain('3 MAP');
    expect(out).toContain('4 LATI S6.2');
    expect(out).toContain('4 LONG E106.8');
  });

  it('PS-13 — burial tanpa koordinat tidak menulis MAP', () => {
    const input: GedcomInput = {
      persons: [{ id: 'x', displayName: 'Almarhum', sex: 'MALE', vitalStatus: 'DECEASED' }],
      parentages: [],
      unions: [],
      burials: [{ personId: 'x', place: 'Makam keluarga' }],
    };
    const out = exportGedcom(input);
    expect(out).toContain('1 BURI');
    expect(out).toContain('2 PLAC Makam keluarga');
    expect(out).not.toContain('3 MAP');
  });

  it('PS-13 — lokasi PRIVAT sudah disaring pemanggil: tidak ada PLAC/MAP', () => {
    const input: GedcomInput = {
      persons: [{ id: 'x', displayName: 'Almarhum', sex: 'MALE', vitalStatus: 'DECEASED' }],
      parentages: [],
      unions: [],
      burials: [{ personId: 'x', burialDate: '2024-01-15T00:00:00.000Z', burialDatePrecision: 'EXACT' }],
    };
    const out = exportGedcom(input);
    expect(out).toContain('1 BURI');
    expect(out).toContain('2 DATE 15 JAN 2024');
    expect(out).not.toContain('2 PLAC');
    expect(out).not.toContain('3 MAP');
  });

  it('keeps deterministic xref ordering', () => {
    const a = exportGedcom(fixture());
    const b = exportGedcom(fixture());
    expect(a).toBe(b);
  });
});
