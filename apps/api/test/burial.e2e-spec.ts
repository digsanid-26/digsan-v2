process.env.GRAPH_MODEL = 'true';

import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import * as request from 'supertest';
import * as bcrypt from 'bcryptjs';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/common/database/prisma.service';
import { BurialQrService } from '../src/modules/genealogy/burial-qr.service';

jest.setTimeout(180000);

/**
 * PS-15 — Persemayaman menyeluruh: wewenang graf, CAS version, foto (unggah/
 * utama/maksimal), kode QR (aktivasi/regenerasi/retire selamanya), halaman
 * publik per visibilitas (tidak ada field privat di respons publik), dan
 * merge (makam berpindah; dua makam = blocker).
 */
describe('Burial / Persemayaman (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const stamp = Date.now();
  const password = 'Burial12345!';
  const users = {
    s: { email: `ps15_s_${stamp}@digsan.test`, id: '', token: '' },   // pengelola
    c: { email: `ps15_c_${stamp}@digsan.test`, id: '', token: '' },   // anak kandung
    g: { email: `ps15_g_${stamp}@digsan.test`, id: '', token: '' },   // cucu (PROPOSAL)
    o: { email: `ps15_o_${stamp}@digsan.test`, id: '', token: '' },   // orang luar
  };
  type U = keyof typeof users;
  const http = () => request(app.getHttpServer());
  const as = (u: U) => ({ Authorization: `Bearer ${users[u].token}` });
  const persons: Record<string, string> = {};

  async function mkUser(key: U, name: string) {
    const u = users[key];
    await prisma.user.create({
      data: {
        email: u.email, name, passwordHash: await bcrypt.hash(password, 4), status: 'ACTIVE',
        emailVerified: new Date(), birthDate: new Date(Date.UTC(1990, 0, 1)),
        phone: `+628${Math.floor(Math.random() * 9000000000 + 1000000000)}`,
      },
    });
    const login = await http().post('/api/auth/login').send({ email: u.email, password });
    u.token = login.body.accessToken;
    u.id = login.body.user.id;
  }

  async function mkPerson(name: string, vital: 'LIVING' | 'DECEASED', createdById: string, userId: string | null = null) {
    const p = await prisma.person.create({ data: { displayName: name, vitalStatus: vital, sex: 'UNKNOWN', createdById, userId } });
    return p.id;
  }

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();
    prisma = app.get(PrismaService);

    await mkUser('s', 'Pengelola PS15');
    await mkUser('c', 'Anak PS15');
    await mkUser('g', 'Cucu PS15');
    await mkUser('o', 'Luar PS15');

    // Almarhum D dikelola S; graf D → anak C → cucu GC.
    persons.d = await mkPerson(`Almarhum D ${stamp}`, 'DECEASED', users.s.id);
    await prisma.personSteward.create({ data: { personId: persons.d, userId: users.s.id, role: 'PRIMARY' } });
    persons.l = await mkPerson(`Hidup L ${stamp}`, 'LIVING', users.s.id);
    await prisma.personSteward.create({ data: { personId: persons.l, userId: users.s.id, role: 'PRIMARY' } });
    persons.pc = await mkPerson(`Anak C ${stamp}`, 'LIVING', users.c.id, users.c.id);
    persons.pg = await mkPerson(`Cucu G ${stamp}`, 'LIVING', users.g.id, users.g.id);
    persons.po = await mkPerson(`Luar O ${stamp}`, 'LIVING', users.o.id, users.o.id);
    await prisma.parentage.create({ data: { parentId: persons.d, childId: persons.pc, kind: 'BIOLOGICAL', certainty: 'CONFIRMED', status: 'CONFIRMED', proposedById: users.s.id } });
    await prisma.parentage.create({ data: { parentId: persons.pc, childId: persons.pg, kind: 'BIOLOGICAL', certainty: 'CONFIRMED', status: 'CONFIRMED', proposedById: users.s.id } });
  });

  afterAll(async () => {
    const pids = Object.values(persons).filter(Boolean);
    const bids = (await prisma.burial.findMany({ where: { personId: { in: pids } }, select: { id: true } })).map((b) => b.id);
    await prisma.burialRevision.deleteMany({ where: { burialId: { in: bids } } });
    await prisma.burialPhoto.deleteMany({ where: { burialId: { in: bids } } });
    await prisma.burialProposal.deleteMany({ where: { personId: { in: pids } } });
    await prisma.burial.deleteMany({ where: { personId: { in: pids } } });
    await prisma.mergeApproval.deleteMany({ where: { candidate: { OR: [{ personAId: { in: pids } }, { personBId: { in: pids } }] } } });
    await prisma.mergeCandidate.deleteMany({ where: { OR: [{ personAId: { in: pids } }, { personBId: { in: pids } }] } });
    await prisma.parentage.deleteMany({ where: { OR: [{ parentId: { in: pids } }, { childId: { in: pids } }] } });
    await prisma.personSteward.deleteMany({ where: { personId: { in: pids } } });
    await prisma.personRevision.deleteMany({ where: { personId: { in: pids } } });
    await prisma.person.deleteMany({ where: { id: { in: pids } } });
    await prisma.user.deleteMany({ where: { id: { in: Object.values(users).map((u) => u.id) } } });
    await app.close();
  });

  // ── Wewenang & validasi ────────────────────────────────────────────────
  it('menolak orang hidup bahkan untuk pengelolanya', async () => {
    const res = await http().put(`/api/genealogy/persons/${persons.l}/burial`).set(as('s')).send({ cemeteryName: 'TPU X' });
    expect(res.status).toBe(400);
  });

  it('menolak input janggal: koordinat di luar rentang, lintang tanpa bujur, epitaf kepanjangan', async () => {
    const bad1 = await http().put(`/api/genealogy/persons/${persons.d}/burial`).set(as('s')).send({ latitude: 91, longitude: 0 });
    const bad2 = await http().put(`/api/genealogy/persons/${persons.d}/burial`).set(as('s')).send({ latitude: -6.1 });
    const bad3 = await http().put(`/api/genealogy/persons/${persons.d}/burial`).set(as('s')).send({ epitaph: 'x'.repeat(501) });
    expect([bad1.status, bad2.status, bad3.status]).toEqual([400, 400, 400]);
  });

  it('orang luar 403', async () => {
    const res = await http().put(`/api/genealogy/persons/${persons.d}/burial`).set(as('o')).send({ cemeteryName: 'TPU X' });
    expect(res.status).toBe(403);
  });

  // ── Tulis langsung + CAS ───────────────────────────────────────────────
  let version = 0;
  it('pengelola mencatat makam (DIRECT) dan revisi awal tercatat', async () => {
    const res = await http().put(`/api/genealogy/persons/${persons.d}/burial`).set(as('s')).send({
      placeKind: 'PUBLIC_CEMETERY', cemeteryName: `TPU PS15 ${stamp}`, block: 'A', plotRow: '3', plotNumber: '12',
      latitude: -6.123456, longitude: 106.654321, accuracyM: 8, directions: 'Gerbang utara, lurus 50 m',
      epitaph: 'Almarhum yang baik', prayerPreset: 'ISLAM', locationVisibility: 'PUBLIC',
      burialDate: '2026-01-10T00:00:00.000Z', burialDatePrecision: 'EXACT',
    });
    expect(res.status).toBe(200);
    expect(res.body.burial?.cemeteryName).toContain('TPU PS15');
    version = res.body.burial.version;
    const revs = await prisma.burialRevision.findMany({ where: { burialId: res.body.burial.id } });
    expect(revs.length).toBe(1);
  });

  it('CAS: tanpa version 400, version basi 409, version benar 200', async () => {
    const noV = await http().put(`/api/genealogy/persons/${persons.d}/burial`).set(as('s')).send({ block: 'B' });
    const stale = await http().put(`/api/genealogy/persons/${persons.d}/burial`).set(as('s')).send({ version: 99, block: 'B' });
    expect(noV.status).toBe(400);
    expect(stale.status).toBe(409);
    const ok = await http().put(`/api/genealogy/persons/${persons.d}/burial`).set(as('s')).send({ version, block: 'B' });
    expect(ok.status).toBe(200);
    version = ok.body.burial.version;
  });

  it('anak kandung menulis langsung (kinship)', async () => {
    const res = await http().put(`/api/genealogy/persons/${persons.d}/burial`).set(as('c')).send({ version, directions: 'Dari gerbang timur' });
    expect(res.status).toBe(200);
    version = res.body.burial.version;
  });

  // ── Jalur proposal cucu ────────────────────────────────────────────────
  it('cucu (PROPOSAL) menghasilkan proposal, bukan tulisan langsung', async () => {
    const res = await http().put(`/api/genealogy/persons/${persons.d}/burial`).set(as('g')).send({ version, epitaph: 'Usulan cucu' });
    expect(res.status).toBe(200);
    const fresh = await http().get(`/api/genealogy/persons/${persons.d}/burial`).set(as('s'));
    expect(fresh.body.burial.epitaph).not.toBe('Usulan cucu');
  });

  it('proposal masuk kotak masuk pengelola dan dapat disetujui', async () => {
    const inbox = await http().get('/api/genealogy/burial-proposals').set(as('s'));
    expect(inbox.status).toBe(200);
    const list = inbox.body.proposals ?? inbox.body ?? [];
    const prop = (Array.isArray(list) ? list : []).find((p: { personId?: string }) => p.personId === persons.d);
    expect(prop).toBeTruthy();
    const dec = await http().patch(`/api/genealogy/burial-proposals/${prop.id}`).set(as('s')).send({ approve: true });
    expect([200, 201]).toContain(dec.status);
    const fresh = await http().get(`/api/genealogy/persons/${persons.d}/burial`).set(as('s'));
    expect(fresh.body.burial.epitaph).toBe('Usulan cucu');
    version = fresh.body.burial.version;
  });

  // ── Foto ───────────────────────────────────────────────────────────────
  let photoId = '';
  it('unggah foto pertama menjadi utama', async () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const sharp = require('sharp');
    const img = await sharp({ create: { width: 32, height: 32, channels: 3, background: { r: 80, g: 120, b: 200 } } }).jpeg().toBuffer();
    const res = await http().post(`/api/genealogy/persons/${persons.d}/burial/photos`)
      .set(as('s'))
      .attach('file', img, 'makam.jpg');
    expect([200, 201]).toContain(res.status);
    photoId = res.body.photo?.id ?? res.body.id;
    expect(photoId).toBeTruthy();
    expect(res.body.photo?.isPrimary ?? res.body.isPrimary).toBe(true);
  });

  it('cucu tidak dapat mengunggah foto', async () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const sharp = require('sharp');
    const img = await sharp({ create: { width: 8, height: 8, channels: 3, background: { r: 1, g: 1, b: 1 } } }).jpeg().toBuffer();
    const res = await http().post(`/api/genealogy/persons/${persons.d}/burial/photos`).set(as('g')).attach('file', img, 'x.jpg');
    expect(res.status).toBe(403);
  });

  it('non-gambar ditolak', async () => {
    const res = await http().post(`/api/genealogy/persons/${persons.d}/burial/photos`).set(as('s')).attach('file', Buffer.from('bukan gambar'), 'x.txt');
    expect([400, 415, 422]).toContain(res.status);
  });

  it('hapus foto utama memindahkan status utama', async () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const sharp = require('sharp');
    const img = await sharp({ create: { width: 8, height: 8, channels: 3, background: { r: 9, g: 9, b: 9 } } }).jpeg().toBuffer();
    const second = await http().post(`/api/genealogy/persons/${persons.d}/burial/photos`).set(as('s')).attach('file', img, 'kedua.jpg');
    const secondId = second.body.photo?.id ?? second.body.id;
    const del = await http().delete(`/api/genealogy/burial-photos/${photoId}`).set(as('s'));
    expect([200, 204]).toContain(del.status);
    const fresh = await http().get(`/api/genealogy/persons/${persons.d}/burial`).set(as('s'));
    const photos = fresh.body.burial.photos ?? fresh.body.photos ?? [];
    const primary = photos.filter((p: { isPrimary?: boolean }) => p.isPrimary);
    expect(primary.length).toBe(1);
    expect(primary[0].id).toBe(secondId);
  });

  // ── Kode QR ────────────────────────────────────────────────────────────
  let code1 = '';
  it('aktivasi kode: cucu ditolak, pengelola berhasil dengan kode base32 anti-ambigu', async () => {
    const denied = await http().post(`/api/genealogy/persons/${persons.d}/burial/code`).set(as('g'));
    expect(denied.status).toBe(403);
    const res = await http().post(`/api/genealogy/persons/${persons.d}/burial/code`).set(as('s'));
    expect([200, 201]).toContain(res.status);
    code1 = res.body.code ?? res.body.publicCode;
    expect(code1).toMatch(/^[2-9A-HJKMNP-Z]{8}$/);
  });

  it('regenerasi mempensiunkan kode lama selamanya', async () => {
    const res = await http().post(`/api/genealogy/persons/${persons.d}/burial/code`).set(as('s'));
    const code2 = res.body.code ?? res.body.publicCode;
    expect(code2).not.toBe(code1);
    const old = await http().get(`/api/public/burial/${code1}`);
    expect(old.status).toBe(200);
    const txt = JSON.stringify(old.body);
    expect(/retired|replaced|diganti/i.test(txt)).toBe(true);
    const fresh = await http().get(`/api/public/burial/${code2}`);
    expect(fresh.status).toBe(200);
    expect(JSON.stringify(fresh.body)).toContain('Almarhum D');
    code1 = code2;
  });

  it('unduhan SVG memuat /m/<kode> + kode cadangan; validasi ukuran & wewenang', async () => {
    // PNG/PDF 2048px berat-CPU ~60x lebih lambat di dalam VM jest (>200 s untuk
    // pekerjaan 3 s di node biasa) — byte-nya diuji regresi verify-burial-qr
    // terhadap server live (18/18). Di sini yang cepat: SVG, validasi, wewenang.
    const qr = app.get(BurialQrService);
    const actor = { userId: users.s.id, roles: [] as string[] };
    const svg = await qr.render(actor, persons.d, 'svg', 5);
    expect(svg.mime).toBe('image/svg+xml');
    expect(svg.body.toString()).toContain(`/m/${code1}`);
    expect(svg.body.toString()).toContain(code1); // kode cadangan terbaca mata
    // Ukuran janggal ditolak sebelum membangkitkan apa pun.
    await expect(qr.render(actor, persons.d, 'pdf', 4)).rejects.toThrow();
    // Cucu tidak dapat mengunduh.
    await expect(qr.render({ userId: users.g.id, roles: [] }, persons.d, 'svg', 5)).rejects.toThrow();
  });

  // ── Halaman publik per visibilitas ─────────────────────────────────────
  it('lokasi PRIVATE tidak membocorkan koordinat/petunjuk di JSON publik', async () => {
    const set = await http().put(`/api/genealogy/persons/${persons.d}/burial`).set(as('s')).send({ version, locationVisibility: 'PRIVATE' });
    version = set.body.burial?.version ?? version;
    const res = await http().get(`/api/public/burial/${code1}`);
    expect(res.status).toBe(200);
    const txt = JSON.stringify(res.body);
    expect(txt).not.toContain('-6.123456');
    expect(txt).not.toContain('106.654321');
    expect(txt).not.toContain('gerbang timur');
  });

  it('lokasi PUBLIC menampilkan koordinat di halaman publik', async () => {
    const set = await http().put(`/api/genealogy/persons/${persons.d}/burial`).set(as('s')).send({ version, locationVisibility: 'PUBLIC' });
    version = set.body.burial?.version ?? version;
    const res = await http().get(`/api/public/burial/${code1}`);
    expect(res.status).toBe(200);
    expect(JSON.stringify(res.body)).toContain('106.654');
  });

  it('kode asing menampilkan pesan netral tanpa nama', async () => {
    const res = await http().get('/api/public/burial/ZZZZZZZZ');
    expect(JSON.stringify(res.body)).not.toContain('Almarhum D');
  });

  // ── Merge membawa makam ────────────────────────────────────────────────
  it('merge memindahkan makam ke penyintas; dua makam menjadi blocker', async () => {
    const d1 = await mkPerson(`Almarhum Dup ${stamp}`, 'DECEASED', users.s.id);
    const d2 = await mkPerson(`Almarhum Dup ${stamp}`, 'DECEASED', users.s.id);
    persons.d1 = d1; persons.d2 = d2;
    await prisma.personSteward.create({ data: { personId: d1, userId: users.s.id, role: 'PRIMARY' } });
    await prisma.personSteward.create({ data: { personId: d2, userId: users.s.id, role: 'PRIMARY' } });
    await prisma.burial.create({ data: { personId: d1, createdById: users.s.id, cemeteryName: `TPU Merge ${stamp}`, placeKind: 'PUBLIC_CEMETERY' } });

    const [lo, hi] = [d1, d2].sort();
    const cand = await prisma.mergeCandidate.create({ data: { personAId: lo, personBId: hi, score: 0.95, reasons: ['spec'] } });
    const dec = await http().patch(`/api/genealogy/merge-candidates/${cand.id}`).set(as('s')).send({ approve: true });
    expect(dec.status).toBe(200);
    expect(dec.body.status).toBe('MERGED');
    const moved = await prisma.burial.findFirst({ where: { personId: dec.body.keepPersonId } });
    expect(moved?.cemeteryName).toContain('TPU Merge');

    // Dua makam → blocker 409.
    const e1 = await mkPerson(`Almarhum Blok ${stamp}`, 'DECEASED', users.s.id);
    const e2 = await mkPerson(`Almarhum Blok ${stamp}`, 'DECEASED', users.s.id);
    persons.e1 = e1; persons.e2 = e2;
    await prisma.personSteward.create({ data: { personId: e1, userId: users.s.id, role: 'PRIMARY' } });
    await prisma.personSteward.create({ data: { personId: e2, userId: users.s.id, role: 'PRIMARY' } });
    await prisma.burial.create({ data: { personId: e1, createdById: users.s.id, cemeteryName: 'Satu', placeKind: 'PUBLIC_CEMETERY' } });
    await prisma.burial.create({ data: { personId: e2, createdById: users.s.id, cemeteryName: 'Dua', placeKind: 'PUBLIC_CEMETERY' } });
    const [lo2, hi2] = [e1, e2].sort();
    const cand2 = await prisma.mergeCandidate.create({ data: { personAId: lo2, personBId: hi2, score: 0.95, reasons: ['spec'] } });
    const dec2 = await http().patch(`/api/genealogy/merge-candidates/${cand2.id}`).set(as('s')).send({ approve: true });
    expect(dec2.status).toBe(409);
    const both = await prisma.person.count({ where: { id: { in: [e1, e2] }, mergedIntoId: null } });
    expect(both).toBe(2);
  });
});
