process.env.GRAPH_MODEL = 'true';

import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import * as request from 'supertest';
import * as bcrypt from 'bcryptjs';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/common/database/prisma.service';
import { GraphSyncService } from '../src/modules/genealogy/graph-sync.service';

jest.setTimeout(180000);

/**
 * F3-01 — family pages are FamilyUnits. Adi (head) and Sri each had a page
 * before they were linked as spouses; Citra is Adi's daughter, married to Doni,
 * and was linked into Adi's household before anyone knew about her marriage.
 * Nobody loses their page: the couple shares Adi's slug (Sri's redirects), and
 * Citra keeps her own household page.
 */
describe('Family units (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let sync: GraphSyncService;
  const stamp = Date.now();
  const password = 'Unit12345!';
  const users = {
    a: { email: `fu_a_${stamp}@digsan.test`, id: '', token: '' },
    b: { email: `fu_b_${stamp}@digsan.test`, id: '', token: '' },
    c: { email: `fu_c_${stamp}@digsan.test`, id: '', token: '' },
  };
  type U = keyof typeof users;
  const slugs: Record<U, string> = { a: '', b: '', c: '' };
  const http = () => request(app.getHttpServer());
  const as = (u: U) => ({ Authorization: `Bearer ${users[u].token}` });
  const treeOf = (u: U) => prisma.familyTree.findFirst({ where: { userId: users[u].id }, orderBy: { createdAt: 'asc' } });
  const layoutOf = async (u: U) => (await http().get('/api/trees/layout').set(as(u)).expect(200)).body;
  const page = async (slug: string, u: U = 'a') => (await http().get(`/api/public/family/${slug}`).set(as(u)).expect(200)).body;
  const personOf = async (u: U) => (await prisma.person.findUnique({ where: { userId: users[u].id } }))!;
  const settle = async () => { for (const k of ['a', 'b', 'c'] as const) await sync.syncTree((await treeOf(k))!.id); };

  async function registerAndLogin(key: U, name: string) {
    const u = users[key];
    const role = await prisma.role.findUnique({ where: { name: 'user' } });
    await prisma.user.create({
      data: {
        email: u.email, name, passwordHash: await bcrypt.hash(password, 4), status: 'ACTIVE', emailVerified: new Date(),
        ...(role ? { userRoles: { create: { roleId: role.id } } } : {}),
      },
    });
    const login = await http().post('/api/auth/login').send({ email: u.email, password });
    u.token = login.body.accessToken;
    u.id = login.body.user.id;
  }

  async function link(nodeId: string, to: U, name: string) {
    const l = await layoutOf('a');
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
    await registerAndLogin('b', 'Sri');
    await registerAndLogin('c', 'Citra');

    await http().put('/api/trees/layout').set(as('b')).send({
      config: { configured: true, mainFamilyName: `Keluarga Sri ${stamp}`, spouseCount: 0, childCount: 0, parentCount: 0, olderCount: 0, youngerCount: 0 },
      members: { self: { name: 'Sri', gender: 'P' } },
    }).expect(200);
    await http().put('/api/trees/layout').set(as('c')).send({
      config: { configured: true, mainFamilyName: `Keluarga Citra ${stamp}`, spouseCount: 1, childCount: 0, parentCount: 0, olderCount: 0, youngerCount: 0 },
      members: { self: { name: 'Citra', gender: 'P' }, 'spouse-0': { name: 'Doni', gender: 'L' } },
    }).expect(200);
    await http().put('/api/trees/layout').set(as('a')).send({
      config: { configured: true, mainFamilyName: `Keluarga Adi ${stamp}`, spouseCount: 1, childCount: 1, parentCount: 0, olderCount: 0, youngerCount: 0 },
      members: { self: { name: 'Adi', gender: 'L' }, 'spouse-0': { name: 'Sri', gender: 'P' }, 'child-0': { name: 'Citra', gender: 'P' } },
    }).expect(200);
    for (const k of ['a', 'b', 'c'] as const) slugs[k] = (await treeOf(k))!.slug!;
    await link('spouse-0', 'b', 'Sri');
    await link('child-0', 'c', 'Citra');
    await settle();
  });

  afterAll(async () => {
    if (prisma) {
      await new Promise((r) => setTimeout(r, 3000));
      const ids = Object.values(users).map((u) => u.id).filter(Boolean);
      const persons = (await prisma.person.findMany({ where: { OR: [{ createdById: { in: ids } }, { userId: { in: ids } }] }, select: { id: true } })).map((p) => p.id);
      await prisma.relationConfirmation.deleteMany({ where: { userId: { in: ids } } });
      await prisma.mergeCandidate.deleteMany({ where: { OR: [{ personAId: { in: persons } }, { personBId: { in: persons } }] } });
      await prisma.person.deleteMany({ where: { id: { in: persons } } });
      await prisma.familyNodeMember.deleteMany({ where: { userId: { in: ids } } });
      await prisma.familyTree.deleteMany({ where: { userId: { in: ids } } });
      await prisma.familyUnit.deleteMany({ where: { treeId: null, unionId: null, singlePersonId: null } });
      await prisma.notification.deleteMany({ where: { userId: { in: ids } } });
      await prisma.refreshToken.deleteMany({ where: { userId: { in: ids } } });
      await prisma.loginHistory.deleteMany({ where: { userId: { in: ids } } });
      await prisma.userRole.deleteMany({ where: { userId: { in: ids } } });
      await prisma.point.deleteMany({ where: { userId: { in: ids } } }).catch(() => undefined);
      await prisma.user.deleteMany({ where: { id: { in: ids } } });
    }
    if (app) await app.close();
  });

  it('every partner and the married child kept their own tree slug (nothing retired)', () => {
    for (const k of ['a', 'b', 'c'] as const) expect(slugs[k]).toBeTruthy();
    expect(new Set(Object.values(slugs)).size).toBe(3);
  });

  it('Adi and Sri share one page for their union, under the head\'s slug', async () => {
    const [adi, sri] = [await personOf('a'), await personOf('b')];
    const union = await prisma.union.findFirst({ where: { OR: [{ partnerAId: adi.id, partnerBId: sri.id }, { partnerAId: sri.id, partnerBId: adi.id }] } });
    const unit = await prisma.familyUnit.findUnique({ where: { unionId: union!.id } });
    expect(unit!.slug).toBe(slugs.a);
    // Sri's former personal page was folded in: no unit of her own remains.
    expect(await prisma.familyUnit.findUnique({ where: { singlePersonId: sri.id } })).toBeNull();
    expect((await layoutOf('a')).slug).toBe(slugs.a);
    expect((await layoutOf('b')).slug).toBe(slugs.a);
  });

  it('Sri\'s old slug redirects to the couple\'s page', async () => {
    const res = await page(slugs.b, 'b');
    expect(res.redirectTo).toBe(slugs.a);
    expect(res.slug).toBe(slugs.a);
    expect((await page(slugs.a)).redirectTo).toBeNull();
  });

  it('Citra, married, keeps her own household page and is not folded into her parents\' (temuan A)', async () => {
    const citra = await personOf('c');
    const unit = await prisma.familyUnit.findFirst({ where: { slug: slugs.c } });
    expect(unit!.unionId).toBeTruthy();
    const union = await prisma.union.findUnique({ where: { id: unit!.unionId! } });
    expect([union!.partnerAId, union!.partnerBId]).toContain(citra.id);
    expect((await layoutOf('c')).slug).toBe(slugs.c);
    const res = await page(slugs.c, 'c');
    expect(res.redirectTo).toBeNull();
    expect(res.slug).toBe(slugs.c);
  });

  it('re-syncing is idempotent', async () => {
    const before = await prisma.familyUnit.findMany({ where: { slug: { in: [slugs.a, slugs.c] } }, orderBy: { slug: 'asc' } });
    await settle();
    await settle();
    const after = await prisma.familyUnit.findMany({ where: { slug: { in: [slugs.a, slugs.c] } }, orderBy: { slug: 'asc' } });
    expect(after.map((u) => [u.id, u.unionId])).toEqual(before.map((u) => [u.id, u.unionId]));
    expect(await prisma.familySlugAlias.count({ where: { slug: slugs.b } })).toBe(1);
  });

  it('family profile edits reach the page, and renaming the slug keeps the old one working', async () => {
    const tree = (await treeOf('a'))!;
    await http().put(`/api/trees/${tree.id}`).set(as('a')).send({ familyBio: 'Keluarga besar dari Klaten' }).expect(200);
    expect((await page(slugs.a)).familyBio).toBe('Keluarga besar dari Klaten');

    const renamed = `adi-baru-${stamp}`;
    const res = (await http().put('/api/trees/slug').set(as('a')).send({ slug: renamed }).expect(200)).body;
    expect(res.slug).toBe(renamed);
    expect((await page(renamed)).redirectTo).toBeNull();
    expect((await page(slugs.a)).redirectTo).toBe(renamed);
    expect((await page(slugs.b, 'b')).redirectTo).toBe(renamed);
    expect((await layoutOf('b')).slug).toBe(renamed);
  });

  it('a share link made for the old slug still opens the page after the redirect', async () => {
    const link = (await http().post('/api/trees/public-link').set(as('a')).send({ slug: `adi-baru-${stamp}` }).expect(201)).body;
    await http().get(`/api/public/family/${slugs.a}?t=${link.token}`).expect(200);
    // …but never another family's page.
    await http().get(`/api/public/family/${slugs.c}?t=${link.token}`).expect(403);
  });

  it('F3-05 — on the parents page the married child links to her own page and to her circle; the couple does not link', async () => {
    const view = (await http().get(`/api/public/family/view/adi-baru-${stamp}`).set(as('b')).expect(200)).body;
    const byId = new Map(view.persons.map((p: any) => [p.id, p]));
    const citra: any = byId.get((await personOf('c')).id);
    const sri: any = byId.get((await personOf('b')).id);
    expect(citra.unitSlug).toBe(slugs.c);
    expect(citra.nodeId).toBe('child-0');
    expect(sri.unitSlug).toBe(`adi-baru-${stamp}`);
    expect(sri.nodeId).toBe('spouse-0');
    // The legacy layout links are gone from the page payload.
    expect((await page(`adi-baru-${stamp}`, 'b')).familyLinks).toBeUndefined();
  });

  it('F3-02 — graph view of a family page: relatives with relation labels and their own pages', async () => {
    const view = (await http().get(`/api/genealogy/units/${slugs.c}/view`).set(as('a')).expect(200)).body;
    const citra = await personOf('c');
    const adi = await personOf('a');
    expect(view.unit.slug).toBe(slugs.c);
    expect(view.egoId).toBe(citra.id);
    expect(view.viewerIsFamily).toBe(true);
    const byId = new Map(view.persons.map((p: any) => [p.id, p]));
    expect((byId.get(adi.id) as any).relation.code).toBe('PARENT');
    expect((byId.get(adi.id) as any).unitSlug).toBe(`adi-baru-${stamp}`);
    expect((byId.get(citra.id) as any).unitSlug).toBe(slugs.c);
    expect(view.persons.every((p: any) => !('userId' in p))).toBe(true);
    // An alias resolves to the same view and reports the canonical slug.
    const viaAlias = (await http().get(`/api/genealogy/units/${slugs.b}/view`).set(as('b')).expect(200)).body;
    expect(viaAlias.unit.redirectTo).toBe(`adi-baru-${stamp}`);
    await http().get('/api/genealogy/units/tidak-ada-keluarga-ini/view').set(as('a')).expect(404);
  });

  it('F3-03 — the public graph view opens with login or a share link; a share link never leads to other pages', async () => {
    const page = `adi-baru-${stamp}`;
    const loggedIn = (await http().get(`/api/public/family/view/${page}`).set(as('c')).expect(200)).body;
    const citraId = (await personOf('c')).id;
    const citra = loggedIn.persons.find((p: any) => p.id === citraId);
    expect(citra.unitSlug).toBe(slugs.c);
    expect(citra.username === null || typeof citra.username === 'string').toBe(true);

    await http().get(`/api/public/family/view/${page}`).expect(403);
    const link = (await http().post('/api/trees/public-link').set(as('a')).send({ slug: page }).expect(201)).body;
    const shared = (await http().get(`/api/public/family/view/${page}?t=${link.token}`).expect(200)).body;
    expect(shared.viewerIsFamily).toBe(false);
    expect(shared.persons.length).toBe(loggedIn.persons.length);
    expect(shared.persons.every((p: any) => p.unitSlug === null)).toBe(true);
    await http().get(`/api/public/family/view/${slugs.c}?t=${link.token}`).expect(403);
  });
});
