import { mayIncludeInStory, buildStoryFacts, StoryPerson } from './ai-story.util';

const base: StoryPerson = {
  id: 'ego', displayName: 'Siti', sex: 'F', vitalStatus: 'LIVING', privacy: 'FAMILY',
};

function rel(partial: Partial<StoryPerson>): StoryPerson {
  return { id: 'x', displayName: 'X', sex: 'M', vitalStatus: 'LIVING', privacy: 'FAMILY', ...partial };
}

describe('mayIncludeInStory', () => {
  it('orang PRIVATE yang masih hidup tidak terkirim ke non-keluarga', () => {
    const p = rel({ privacy: 'PRIVATE', vitalStatus: 'LIVING' });
    expect(mayIncludeInStory(p, { viewerIsFamily: false, viewerIsSelf: false })).toBe(false);
    expect(mayIncludeInStory(p, { viewerIsFamily: true, viewerIsSelf: false })).toBe(true);
  });
  it('diri sendiri selalu boleh', () => {
    const p = rel({ privacy: 'PRIVATE', vitalStatus: 'LIVING' });
    expect(mayIncludeInStory(p, { viewerIsFamily: false, viewerIsSelf: true })).toBe(true);
  });
  it('almarhum PRIVATE tidak dibatasi', () => {
    const p = rel({ privacy: 'PRIVATE', vitalStatus: 'DECEASED' });
    expect(mayIncludeInStory(p, { viewerIsFamily: false, viewerIsSelf: false })).toBe(true);
  });
  it('FAMILY/PUBLIC yang hidup selalu boleh', () => {
    expect(mayIncludeInStory(rel({ privacy: 'FAMILY' }), { viewerIsFamily: false, viewerIsSelf: false })).toBe(true);
    expect(mayIncludeInStory(rel({ privacy: 'PUBLIC' }), { viewerIsFamily: false, viewerIsSelf: false })).toBe(true);
  });
});

describe('buildStoryFacts', () => {
  it('Person PRIVATE milik orang lain tidak pernah muncul di prompt (DoD AI-20)', () => {
    const relatives = [
      rel({ id: 'p1', displayName: 'Rahasia Sekali', privacy: 'PRIVATE', vitalStatus: 'LIVING', relationLabel: 'paman' }),
      rel({ id: 'p2', displayName: 'Boleh Tahu', privacy: 'FAMILY', vitalStatus: 'LIVING', relationLabel: 'ayah' }),
    ];
    const facts = buildStoryFacts(base, relatives, { viewerIsFamily: false });
    expect(facts).not.toContain('Rahasia Sekali');
    expect(facts).toContain('Boleh Tahu');
    expect(facts).toContain('ayah dari tokoh utama');
  });
  it('keluarga tetap melihat PRIVATE', () => {
    const relatives = [rel({ id: 'p1', displayName: 'Rahasia Sekali', privacy: 'PRIVATE', vitalStatus: 'LIVING' })];
    const facts = buildStoryFacts(base, relatives, { viewerIsFamily: true });
    expect(facts).toContain('Rahasia Sekali');
  });
  it('label hubungan dari graph, bukan karangan', () => {
    const facts = buildStoryFacts(base, [rel({ relationLabel: 'kakek', displayName: 'Simbah' })], { viewerIsFamily: true });
    expect(facts).toContain('kakek dari tokoh utama');
  });
  it('tidak memuat kontak atau id akun', () => {
    const facts = buildStoryFacts(base, [rel({ birthYear: 1950, deathYear: 2020, vitalStatus: 'DECEASED' })], { viewerIsFamily: true });
    expect(facts).not.toMatch(/@|userId|phone/i);
    expect(facts).toContain('1950–2020');
    expect(facts).toContain('almarhum');
  });
});
