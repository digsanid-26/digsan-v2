process.env.GRAPH_MODEL = 'true';

import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import * as request from 'supertest';
import * as bcrypt from 'bcryptjs';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/common/database/prisma.service';
import { GraphSyncService } from '../src/modules/genealogy/graph-sync.service';
import { MergeService } from '../src/modules/genealogy/merge.service';
import { FamilyUnitService } from '../src/modules/genealogy/family-unit.service';

jest.setTimeout(180000);

/**
 * F3-08a — writing the graph directly. Adi has no tree yet and builds his
 * family through the API: parents, a sister, a partner with an account
 * (Budi, linked by username, who must confirm). The legacy tree sync never
 * removes what was written directly.
 */
describe('Graph write API (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const stamp = Date.now();
  const password = 'Graph12345!';
  const users = {
    a: { email: `gw_a_${stamp}@digsan.test`, username: `gwa${stamp}`, id: '', token: '' },
    b: { email: `gw_b_${stamp}@digsan.test`, username: `gwb${stamp}`, id: '', token: '' },
  };
  type U = keyof typeof users;
  const http = () => request(app.getHttpServer());
  const as = (u: U) => ({ Authorization: `Bearer ${users[u].token}` });
  const editor = async (u: U) => (await http().get('/api/genealogy/me/editor').set(as(u)).expect(200)).body;
  const add = (u: U, body: Record<string, unknown>) => http().post('/api/genealogy/me/relatives').set(as(u)).send(body);
  const ids: Record<string, string> = {};

  async function createAndLogin(key: U, name: string) {
    const u = users[key];
    await prisma.user.create({ data: { email: u.email, username: u.username, name, passwordHash: await bcrypt.hash(password, 4), status: 'ACTIVE', emailVerified: new Date() } });
    const login = await http().post('/api/auth/login').send({ email: u.email, password });
    u.token = login.body.accessToken;
    u.id = login.body.user.id;
  }

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();
    prisma = app.get(PrismaService);
    await createAndLogin('a', 'Adi');
    await createAndLogin('b', 'Budi');
  });

  afterAll(async () => {
    if (prisma) {
      await new Promise((r) => setTimeout(r, 3000));
      const uids = Object.values(users).map((u) => u.id).filter(Boolean);
      const persons = (await prisma.person.findMany({ where: { OR: [{ createdById: { in: uids } }, { userId: { in: uids } }] }, select: { id: true } })).map((p) => p.id);
      await prisma.relationConfirmation.deleteMany({ where: { userId: { in: uids } } });
      await prisma.mergeCandidate.deleteMany({ where: { OR: [{ personAId: { in: persons } }, { personBId: { in: persons } }] } });
      await prisma.person.deleteMany({ where: { id: { in: persons } } });
      await prisma.familyNodeMember.deleteMany({ where: { userId: { in: uids } } });
      await prisma.familyTree.deleteMany({ where: { userId: { in: uids } } });
      await prisma.familyUnit.deleteMany({ where: { treeId: null, unionId: null, singlePersonId: null } });
      await prisma.notification.deleteMany({ where: { userId: { in: uids } } });
      await prisma.refreshToken.deleteMany({ where: { userId: { in: uids } } });
      await prisma.loginHistory.deleteMany({ where: { userId: { in: uids } } });
      await prisma.userRole.deleteMany({ where: { userId: { in: uids } } });
      await prisma.point.deleteMany({ where: { userId: { in: uids } } }).catch(() => undefined);
      const extraUsers = (await prisma.user.findMany({ where: { createdById: { in: uids } }, select: { id: true } })).map((u) => u.id);
      await prisma.refreshToken.deleteMany({ where: { userId: { in: extraUsers } } });
      await prisma.loginHistory.deleteMany({ where: { userId: { in: extraUsers } } });
      await prisma.userRole.deleteMany({ where: { userId: { in: extraUsers } } });
      await prisma.user.deleteMany({ where: { id: { in: extraUsers } } });
      await prisma.user.deleteMany({ where: { id: { in: uids } } });
    }
    if (app) await app.close();
  });

  it('a user without a tree gets their own Person on first use', async () => {
    const v = await editor('a');
    expect(v.persons).toEqual([expect.objectContaining({ displayName: 'Adi', isMe: true, hasAccount: true, edit: 'DIRECT' })]);
    ids.adi = v.egoId;
  });

  it('adds parents as a couple and a sister hanging from their union', async () => {
    const father = (await add('a', { as: 'parent', of: ids.adi, person: { displayName: 'Bapak Slamet', sex: 'MALE' } }).expect(201)).body;
    ids.father = father.personId;
    const mother = (await add('a', { as: 'parent', of: ids.adi, otherParentId: ids.father, unionStatus: 'ONGOING', person: { displayName: 'Ibu Sri', sex: 'FEMALE' } }).expect(201)).body;
    ids.mother = mother.personId;
    expect(mother.relations.map((r: any) => r.kind)).toEqual(['UNION', 'PARENTAGE']);
    const sister = (await add('a', { as: 'sibling', of: ids.adi, birthOrder: 1, person: { displayName: 'Dina', sex: 'FEMALE' } }).expect(201)).body;
    ids.dina = sister.personId;

    const v = await editor('a');
    const union = v.unions.find((u: any) => [u.aId, u.bId].sort().join() === [ids.father, ids.mother].sort().join());
    expect(union).toMatchObject({ status: 'ONGOING', confirmStatus: 'CONFIRMED', mine: ['direct'] });
    const dinaParents = v.parentages.filter((p: any) => p.childId === ids.dina);
    expect(dinaParents.map((p: any) => p.parentId).sort()).toEqual([ids.father, ids.mother].sort());
    expect(dinaParents.every((p: any) => p.unionId === union.id && p.status === 'CONFIRMED' && p.birthOrder === 1)).toBe(true);
    expect(v.persons.find((p: any) => p.id === ids.dina).relation).toMatchObject({ code: expect.stringMatching(/^SIBLING_/) });
    // The new people are managed by Adi.
    expect(await prisma.personSteward.count({ where: { personId: { in: [ids.father, ids.mother, ids.dina] }, userId: users.a.id, role: 'PRIMARY' } })).toBe(3);
  });

  it('derives a public couple page straight from the graph (F3-08b)', async () => {
    const union = await prisma.union.findFirstOrThrow({
      where: { OR: [{ partnerAId: ids.father, partnerBId: ids.mother }, { partnerAId: ids.mother, partnerBId: ids.father }] },
    });
    const unit = await prisma.familyUnit.findUnique({ where: { unionId: union.id } });
    expect(unit).toMatchObject({ treeId: null, singlePersonId: null });
    expect(unit!.slug).toMatch(/^keluarga-bapak-ibu/);
    ids.parentsUnitSlug = unit!.slug;
  });

  it('rejects cycles, duplicates and people outside my family', async () => {
    expect((await add('a', { as: 'parent', of: ids.father, personId: ids.adi }).expect(400)).body.message).toMatch(/leluhurnya sendiri/);
    expect((await add('a', { as: 'child', of: ids.father, personId: ids.adi }).expect(400)).body.message).toMatch(/sudah tercatat/);
    await add('b', { as: 'child', of: ids.father, person: { displayName: 'Penyusup' } }).expect(403);
    await add('a', { as: 'partner', of: ids.adi }).expect(400);
  });

  it('links an account by username; the relation waits for their confirmation', async () => {
    const res = (await add('a', { as: 'partner', of: ids.adi, username: users.b.username, unionStatus: 'ONGOING' }).expect(201)).body;
    ids.budi = res.personId;
    const unionId = res.relations[0].id;
    ids.partnerUnion = unionId;
    expect((await prisma.union.findUniqueOrThrow({ where: { id: unionId } })).confirmStatus).toBe('PROPOSED');
    expect(await prisma.notification.count({ where: { userId: users.b.id, data: { path: ['kind'], equals: 'RELATION_CONFIRM' } } })).toBe(1);
    const pending = (await http().get('/api/genealogy/relations/pending').set(as('b')).expect(200)).body;
    expect(JSON.stringify(pending)).toContain(unionId);
    await http().patch(`/api/genealogy/relations/union/${unionId}`).set(as('b')).send({ approve: true }).expect(200);
    expect((await prisma.union.findUniqueOrThrow({ where: { id: unionId } })).confirmStatus).toBe('CONFIRMED');
    // The proposed-then-confirmed union already has its public page (F3-08b).
    expect(await prisma.familyUnit.count({ where: { unionId } })).toBe(1);
    // Adi's own page: the couple unit, not a personal one.
    const slugs = await app.get(FamilyUnitService).unitSlugsForPersons([ids.adi]);
    expect(slugs.get(ids.adi)).toBeTruthy();
  });

  it('the legacy tree sync never retracts what was written directly', async () => {
    await http().put('/api/trees/layout').set(as('a')).send({
      config: { configured: true, mainFamilyName: 'Keluarga Adi', spouseCount: 0, childCount: 0, parentCount: 0, olderCount: 0, youngerCount: 0 },
      members: { self: { name: 'Adi' } },
    }).expect(200);
    const tree = await prisma.familyTree.findFirstOrThrow({ where: { userId: users.a.id } });
    await app.get(GraphSyncService).syncTree(tree.id);
    const v = await editor('a');
    expect(v.persons.map((p: any) => p.id).sort()).toEqual([ids.adi, ids.father, ids.mother, ids.dina, ids.budi].sort());
    expect(v.parentages).toHaveLength(4);
  });

  it('only those who decide for an end, or the sole asserter, may change details', async () => {
    const p = (await editor('a')).parentages.find((x: any) => x.childId === ids.dina && x.parentId === ids.father);
    await http().patch(`/api/genealogy/relations/parentage/${p.id}/details`).set(as('a')).send({ kind: 'ADOPTIVE', birthOrder: 2 }).expect(200);
    expect(await prisma.parentage.findUniqueOrThrow({ where: { id: p.id } })).toMatchObject({ kind: 'ADOPTIVE', birthOrder: 2 });
    await http().patch(`/api/genealogy/relations/parentage/${p.id}/details`).set(as('b')).send({ kind: 'BIOLOGICAL' }).expect(403);
    await http().patch(`/api/genealogy/relations/parentage/${p.id}/details`).set(as('a')).send({ kind: 'BIOLOGICAL' }).expect(200);
  });

  it('removing a relation withdraws my assertion; it disappears when nobody asserts it', async () => {
    await http().delete(`/api/genealogy/relations/union/${ids.partnerUnion}`).set(as('b')).expect(200);
    // Budi only rejected it: Adi still asserts it.
    expect((await prisma.union.findUniqueOrThrow({ where: { id: ids.partnerUnion } })).confirmStatus).toBe('REJECTED');
    const res = (await http().delete(`/api/genealogy/relations/union/${ids.partnerUnion}`).set(as('a')).expect(200)).body;
    expect(res.removed).toBe(true);
    expect(await prisma.union.count({ where: { id: ids.partnerUnion } })).toBe(0);
  });

  it('a person is deleted only by their only manager', async () => {
    await http().delete(`/api/genealogy/persons/${ids.dina}`).set(as('b')).expect(403);
    await http().delete(`/api/genealogy/persons/${ids.adi}`).set(as('a')).expect(403);
    const res = (await http().delete(`/api/genealogy/persons/${ids.dina}`).set(as('a')).expect(200)).body;
    expect(res).toMatchObject({ deleted: true, relationsRemoved: 2 });
    expect(await prisma.parentage.count({ where: { childId: ids.dina } })).toBe(0);
  });

  it('positions are saved per user with compare-and-swap', async () => {
    const first = (await http().put('/api/genealogy/me/positions').set(as('a')).send({ positions: { [ids.adi]: { x: 10.4, y: 20 }, stranger: { x: 1, y: 1 } } }).expect(200)).body;
    expect(first.positions).toEqual({ [ids.adi]: { x: 10, y: 20 } });
    const second = (await http().put('/api/genealogy/me/positions').set(as('a')).send({ positions: { [ids.father]: { x: 0, y: -100 } }, baseUpdatedAt: first.updatedAt }).expect(200)).body;
    await http().put('/api/genealogy/me/positions').set(as('a')).send({ positions: {}, baseUpdatedAt: first.updatedAt }).expect(409);
    const v = await editor('a');
    expect(v.positions).toEqual({ [ids.father]: { x: 0, y: -100 } });
    expect(new Date(v.positionsUpdatedAt).toISOString()).toBe(new Date(second.updatedAt).toISOString());
  });

  it('a retracted union removes its graph-derived unit but never a legacy one', async () => {
    const partner = (await add('b', { as: 'partner', of: ids.budi ?? (await editor('b')).egoId, unionStatus: 'ONGOING', person: { displayName: 'Citra', sex: 'FEMALE' } }).expect(201)).body;
    const unionId = partner.relations.find((r: any) => r.kind === 'UNION').id;
    const unit = await prisma.familyUnit.findUnique({ where: { unionId } });
    expect(unit).toMatchObject({ treeId: null });
    const res = (await http().delete(`/api/genealogy/relations/union/${unionId}`).set(as('b')).expect(200)).body;
    expect(res.removed).toBe(true);
    expect(await prisma.familyUnit.count({ where: { unionId } })).toBe(0);
    expect(await prisma.familySlugAlias.count({ where: { slug: unit!.slug } })).toBe(0);
  });

  it('early access links a guardian-created account straight to the person (F3-08b)', async () => {
    const child = (await add('a', { as: 'child', of: ids.adi, person: { displayName: 'Anak Uji', sex: 'MALE' } }).expect(201)).body;
    ids.anakUji = child.personId;
    const personId = child.personId;
    const body = { email: `ea_${stamp}@digsan.test`, password: 'EarlyAcc123!', phone: `+628${String(stamp).slice(-9)}` };
    // Neither a non-super_user nor a non-manager may create it.
    await http().post(`/api/genealogy/persons/${personId}/early-access`).set(as('a')).send(body).expect(403);
    const role = await prisma.role.findUniqueOrThrow({ where: { name: 'super_user' } });
    await prisma.userRole.create({ data: { userId: users.a.id, roleId: role.id } });
    // Refresh the token so it carries the new role.
    const login = await http().post('/api/auth/login').send({ email: users.a.email, password });
    users.a.token = login.body.accessToken;
    const res = (await http().post(`/api/genealogy/persons/${personId}/early-access`).set(as('a')).send(body).expect(201)).body;
    expect(res.user).toMatchObject({ email: body.email, status: 'EARLY_ACCESS' });
    expect(res.user.username).toBeTruthy();
    ids.earlyUser = res.user.id;
    const user = await prisma.user.findUniqueOrThrow({ where: { id: res.user.id } });
    expect(user.createdById).toBe(users.a.id);
    expect((await prisma.person.findUniqueOrThrow({ where: { id: personId } })).userId).toBe(res.user.id);
    // The credentials really log in.
    const eaLogin = await http().post('/api/auth/login').send({ email: body.email, password: body.password });
    expect(eaLogin.status).toBe(201);
    // A second account for the same person is rejected.
    await http().post(`/api/genealogy/persons/${personId}/early-access`).set(as('a')).send({ email: `ea2_${stamp}@digsan.test`, password: 'EarlyAcc123!' }).expect(400);
  });

  it('merge + unmerge keep directly asserted relations', async () => {
    const dup = (await add('a', { as: 'parent', of: ids.adi, person: { displayName: 'Slamet', sex: 'MALE' } }).expect(201)).body;
    expect(dup.warnings.join(' ')).toMatch(/ganda/);
    const merges = app.get(MergeService);
    const cand = await prisma.mergeCandidate.create({ data: { personAId: ids.father, personBId: dup.personId, score: 1, reasons: ['TEST'] } });
    const keepId = await merges.executeMerge(cand.id);
    const dropId = keepId === ids.father ? dup.personId : ids.father;
    expect(await prisma.parentage.count({ where: { parentId: keepId, childId: ids.adi } })).toBe(1);
    expect(await prisma.parentage.count({ where: { parentId: dropId } })).toBe(0);

    await merges.unmerge({ userId: users.a.id, roles: [] }, cand.id);
    for (const parentId of [keepId, dropId]) {
      const p = await prisma.parentage.findFirstOrThrow({ where: { parentId, childId: ids.adi } });
      expect(await prisma.graphAssertion.count({ where: { kind: 'PARENTAGE', targetId: p.id, userId: users.a.id } })).toBe(1);
    }
    // The father's union with the mother survives as well.
    expect(await prisma.union.count({ where: { OR: [{ partnerAId: ids.father, partnerBId: ids.mother }, { partnerAId: ids.mother, partnerBId: ids.father }] } })).toBe(1);
  });
});

