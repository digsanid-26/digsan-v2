process.env.GRAPH_MODEL = 'true';

import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/common/database/prisma.service';
import { GraphSyncService } from '../src/modules/genealogy/graph-sync.service';

jest.setTimeout(180000);

/**
 * F2-07 — Adi and Budi both manage their late father (Budi is co-steward)
 * and disagree. Citra, their sister with an account, is the closest
 * relative who is not a party, so she decides. A party may also give in.
 */
describe('Disputes between managers (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let sync: GraphSyncService;
  const stamp = Date.now();
  const password = 'Disp12345!';
  const users = {
    a: { email: `dsp_a_${stamp}@digsan.test`, id: '', token: '' },
    b: { email: `dsp_b_${stamp}@digsan.test`, id: '', token: '' },
    c: { email: `dsp_c_${stamp}@digsan.test`, id: '', token: '' },
  };
  type U = keyof typeof users;
  let fatherId = '';
  const http = () => request(app.getHttpServer());
  const as = (u: U) => ({ Authorization: `Bearer ${users[u].token}` });
  const treeOf = (u: U) => prisma.familyTree.findFirst({ where: { userId: users[u].id }, orderBy: { createdAt: 'asc' } });
  const father = () => prisma.person.findUniqueOrThrow({ where: { id: fatherId } });
  const propose = (u: U, changes: Record<string, unknown>) => http().post(`/api/genealogy/persons/${fatherId}/proposals`).set(as(u)).send({ changes });
  const disputesOf = async (u: U) => (await http().get('/api/genealogy/disputes').set(as(u)).expect(200)).body;

  async function registerAndLogin(key: U, name: string) {
    const u = users[key];
    await http().post('/api/auth/register').send({ email: u.email, name, password });
    const ver = await prisma.verificationToken.findFirst({ where: { user: { email: u.email }, type: 'EMAIL', used: false } });
    await http().get(`/api/auth/verify-email?token=${ver!.token}`);
    const login = await http().post('/api/auth/login').send({ email: u.email, password });
    u.token = login.body.accessToken;
    u.id = login.body.user.id;
  }

  async function link(nodeId: string, to: U, name: string) {
    const l = (await http().get('/api/trees/layout').set(as('a')).expect(200)).body;
    await http().put('/api/trees/layout').set(as('a')).send({
      members: { ...l.members, [nodeId]: { ...(l.members?.[nodeId] ?? {}), name, linkedUserId: users[to].id } }, baseUpdatedAt: l.updatedAt,
    }).expect(200);
    const incoming = (await http().get('/api/trees/link-requests/incoming').set(as(to)).expect(200)).body;
    await http().patch(`/api/trees/link-requests/${incoming[0].id}`).set(as(to)).send({ approve: true }).expect(200);
  }

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();
    prisma = app.get(PrismaService);
    sync = app.get(GraphSyncService);
    await registerAndLogin('a', 'Adi');
    await registerAndLogin('b', 'Budi');
    await registerAndLogin('c', 'Citra');

    for (const k of ['b', 'c'] as const) {
      await http().put('/api/trees/layout').set(as(k)).send({
        config: { configured: true, mainFamilyName: `Keluarga ${k}`, spouseCount: 0, childCount: 0, parentCount: 0, olderCount: 0, youngerCount: 0 },
        members: { self: { name: k } },
      }).expect(200);
    }
    await http().put('/api/trees/layout').set(as('a')).send({
      config: { configured: true, mainFamilyName: 'Keluarga Adi', spouseCount: 0, childCount: 0, parentCount: 1, olderCount: 1, youngerCount: 1 },
      members: { self: { name: 'Adi', gender: 'L' }, 'parent-0': { name: 'Bapak Slamet', gender: 'L', alive: false }, 'younger-0': { name: 'Budi' }, 'older-0': { name: 'Citra' } },
    }).expect(200);
    await link('younger-0', 'b', 'Budi');
    await link('older-0', 'c', 'Citra');
    for (const k of ['a', 'b', 'c'] as const) await sync.syncTree((await treeOf(k))!.id);

    fatherId = (await prisma.legacyNodeMap.findUnique({ where: { treeId_nodeKey: { treeId: (await treeOf('a'))!.id, nodeKey: 'parent-0' } } }))!.personId;
    await http().post(`/api/genealogy/persons/${fatherId}/stewards`).set(as('a')).send({ userId: users.b.id }).expect(201);
  });

  afterAll(async () => {
    if (prisma) {
      await new Promise((r) => setTimeout(r, 3000));
      const ids = Object.values(users).map((u) => u.id).filter(Boolean);
      const persons = (await prisma.person.findMany({ where: { OR: [{ createdById: { in: ids } }, { userId: { in: ids } }] }, select: { id: true } })).map((p) => p.id);
      await prisma.relationConfirmation.deleteMany({ where: { userId: { in: ids } } });
      await prisma.mergeCandidate.deleteMany({ where: { OR: [{ personAId: { in: persons } }, { personBId: { in: persons } }] } });
      await prisma.person.deleteMany({ where: { id: { in: persons } } });
      const live = new Set((await prisma.person.findMany({ select: { id: true } })).map((p) => p.id));
      const orphan = (await prisma.mergeCandidate.findMany({ select: { id: true, personAId: true, personBId: true } }))
        .filter((c) => !live.has(c.personAId) || !live.has(c.personBId)).map((c) => c.id);
      await prisma.mergeCandidate.deleteMany({ where: { id: { in: orphan } } });
      await prisma.familyNodeMember.deleteMany({ where: { userId: { in: ids } } });
      await prisma.familyTree.deleteMany({ where: { userId: { in: ids } } });
      await prisma.familyUnit.deleteMany({ where: { treeId: null, unionId: null, singlePersonId: null } });
      await prisma.notification.deleteMany({ where: { userId: { in: ids } } });
      await prisma.refreshToken.deleteMany({ where: { userId: { in: ids } } });
      await prisma.verificationToken.deleteMany({ where: { userId: { in: ids } } });
      await prisma.loginHistory.deleteMany({ where: { userId: { in: ids } } });
      await prisma.userRole.deleteMany({ where: { userId: { in: ids } } });
      await prisma.point.deleteMany({ where: { userId: { in: ids } } }).catch(() => undefined);
      await prisma.user.deleteMany({ where: { id: { in: ids } } });
    }
    if (app) await app.close();
  });

  it("a manager contradicting another manager's recent value opens a dispute instead of overwriting", async () => {
    expect((await propose('a', { birthPlace: 'Klaten' }).expect(201)).body.status).toBe('APPLIED');
    const res = (await propose('b', { birthPlace: 'Solo' }).expect(201)).body;
    expect(res.status).toBe('DISPUTED');
    expect((await father()).birthPlace).toBe('Klaten');

    const forCitra = await disputesOf('c');
    expect(forCitra).toHaveLength(1);
    expect(forCitra[0]).toMatchObject({ field: 'birthPlace', myRole: 'RESOLVER', person: { displayName: 'Bapak Slamet' } });
    expect(forCitra[0].versions.map((v: any) => [v.value, v.by])).toEqual([['Klaten', 'Adi'], ['Solo', 'Budi']]);
    expect((await disputesOf('a'))[0].myRole).toBe('PARTY');
    expect(await prisma.notification.count({ where: { userId: users.c.id, data: { path: ['kind'], equals: 'PERSON_DISPUTE' } } })).toBe(1);

    // Further edits of a disputed field only update that party's version.
    expect((await propose('b', { birthPlace: 'Sragen' }).expect(201)).body.status).toBe('DISPUTED');
    expect((await disputesOf('c'))[0].versions.map((v: any) => v.value)).toEqual(['Klaten', 'Sragen']);
    expect((await father()).birthPlace).toBe('Klaten');
  });

  it('a party cannot pick their own version; the closest relative decides and every tree follows', async () => {
    const [d] = await disputesOf('c');
    await http().patch(`/api/genealogy/disputes/${d.id}`).set(as('b')).send({ versionIndex: 1 }).expect(403);
    const res = (await http().patch(`/api/genealogy/disputes/${d.id}`).set(as('c')).send({ versionIndex: 1 }).expect(200)).body;
    expect(res).toMatchObject({ status: 'RESOLVED', value: 'Sragen' });
    expect((await father()).birthPlace).toBe('Sragen');
    expect(await disputesOf('c')).toEqual([]);
    expect(await prisma.personRevision.count({ where: { personId: fatherId, source: 'DISPUTE' } })).toBe(1);
  });

  it('a party may give in to the other version', async () => {
    await propose('a', { birthDate: '1950-01-01' }).expect(201);
    expect((await propose('b', { birthDate: '1951-01-01' }).expect(201)).body.status).toBe('DISPUTED');
    const [d] = await disputesOf('a');
    await http().patch(`/api/genealogy/disputes/${d.id}`).set(as('a')).send({ versionIndex: 0 }).expect(403);
    await http().patch(`/api/genealogy/disputes/${d.id}`).set(as('a')).send({ versionIndex: 1 }).expect(200);
    expect((await father()).birthDate?.toISOString().slice(0, 10)).toBe('1951-01-01');
  });
});
