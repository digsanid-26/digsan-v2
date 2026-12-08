import { evidenceInputError, evidenceVisible } from './evidence.util';

const base = { visibility: 'PRIVATE', uploadedById: 'up' };
const viewer = (over: Partial<Parameters<typeof evidenceVisible>[1]> = {}) => ({ userId: 'u', isAdmin: false, isSteward: false, isFamily: false, ...over });

describe('evidenceVisible (F5-09)', () => {
  it('PRIVATE reaches only uploader, stewards, admins', () => {
    expect(evidenceVisible(base, viewer())).toBe(false);
    expect(evidenceVisible(base, viewer({ isFamily: true }))).toBe(false);
    expect(evidenceVisible(base, viewer({ isSteward: true }))).toBe(true);
    expect(evidenceVisible(base, viewer({ userId: 'up' }))).toBe(true);
    expect(evidenceVisible(base, viewer({ isAdmin: true }))).toBe(true);
  });
  it('FAMILY reaches the family scope, PUBLIC reaches everyone', () => {
    expect(evidenceVisible({ ...base, visibility: 'FAMILY' }, viewer())).toBe(false);
    expect(evidenceVisible({ ...base, visibility: 'FAMILY' }, viewer({ isFamily: true }))).toBe(true);
    expect(evidenceVisible({ ...base, visibility: 'FAMILY' }, viewer({ isSteward: true }))).toBe(true);
    expect(evidenceVisible({ ...base, visibility: 'PUBLIC' }, viewer())).toBe(true);
  });
});

describe('evidenceInputError (F5-09)', () => {
  it('requires a known target, kind, and either file or note', () => {
    expect(evidenceInputError({ targetType: 'X', kind: 'PHOTO', fileUrl: '/f' })).toBeTruthy();
    expect(evidenceInputError({ targetType: 'PERSON', kind: 'X', fileUrl: '/f' })).toBeTruthy();
    expect(evidenceInputError({ targetType: 'PERSON', kind: 'PHOTO' })).toBeTruthy();
    expect(evidenceInputError({ targetType: 'PERSON', kind: 'PHOTO', note: '  ' })).toBeTruthy();
    expect(evidenceInputError({ targetType: 'PERSON', kind: 'PHOTO', fileUrl: '/api/uploads/evidence/x.jpg' })).toBeNull();
    expect(evidenceInputError({ targetType: 'DISPUTE', kind: 'DOCUMENT', note: 'Keterangan lisan pakde' })).toBeNull();
    expect(evidenceInputError({ targetType: 'PERSON', kind: 'DOCUMENT', fileUrl: '/f', visibility: 'SECRET' })).toBeTruthy();
  });
});
