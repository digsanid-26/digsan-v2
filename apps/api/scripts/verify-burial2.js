/**
 * Verifikasi e2e Persemayaman PS-05 (foto makam) terhadap API dev :4000.
 *
 *   F1..F4   Unggah: pengelola mengunggah foto ber-EXIF — tersimpan tanpa EXIF sedikit pun
 *            (dibuktikan membaca berkas hasil dari disk); foto pertama otomatis utama;
 *            non-gambar ditolak; cucu (PROPOSAL) tidak dapat mengunggah.
 *   F5..F8   Kelola: caption/jenis diubah; foto lain dijadikan utama (utama lama lepas);
 *            utama tidak dapat dilepas tanpa pengganti; urutan tersimpan.
 *   F9..F11  Hapus: menghapus foto utama memindahkan utama ke foto tertua berikutnya;
 *            maksimal 10 foto per makam; penghapusan terakhir bersih.
 *
 * Prasyarat: API dev berjalan. Run: node scripts/verify-burial2.js
 */
const bcrypt = require('bcryptjs');
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();
const API = 'http://localhost:4000/api';
const stamp = Date.now().toString(36);
const password = 'VerifyPass1!';

let pass = 0, fail = 0;
const failures = [];
function check(name, cond, extra = '') {
  if (cond) { pass++; console.log(`  PASS ${name}`); }
  else { fail++; failures.push(name); console.log(`  FAIL ${name} ${extra}`); }
}

async function call(method, p, { token, body } = {}) {
  const res = await fetch(`${API}${p}`, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, body: json?.data !== undefined && json?.timestamp ? json.data : json };
}

async function upload(token, personId, filePath, filename, mime, fields = {}) {
  const buf = fs.readFileSync(filePath);
  const form = new FormData();
  form.append('file', new Blob([buf], { type: mime }), filename);
  for (const [k, v] of Object.entries(fields)) form.append(k, v);
  const res = await fetch(`${API}/genealogy/persons/${personId}/burial/photos`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}` },
    body: form,
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, body: json?.data !== undefined && json?.timestamp ? json.data : json };
}

const cleanup = { users: [], persons: [] };

(async () => {
  console.log('── setup');
  const S = await (async () => {
    const email = `e2e-burialf-s-${stamp}@test.local`;
    const user = await prisma.user.create({
      data: {
        email, name: 'BurialF S', passwordHash: await bcrypt.hash(password, 4), status: 'ACTIVE',
        emailVerified: new Date(), birthDate: new Date(Date.UTC(1990, 0, 1)),
        phone: `+628${Math.floor(Math.random() * 9000000000 + 1000000000)}`,
      },
    });
    let login = await call('POST', '/auth/login', { body: { email, password } });
    for (let i = 0; i < 4 && login.status === 429; i++) {
      await new Promise((r) => setTimeout(r, 15000));
      login = await call('POST', '/auth/login', { body: { email, password } });
    }
    return { user, id: user.id, token: login.body?.accessToken };
  })();
  cleanup.users.push(S.id);
  const GC = await (async () => {
    const email = `e2e-burialf-gc-${stamp}@test.local`;
    const user = await prisma.user.create({
      data: {
        email, name: 'BurialF GC', passwordHash: await bcrypt.hash(password, 4), status: 'ACTIVE',
        emailVerified: new Date(), birthDate: new Date(Date.UTC(1990, 0, 1)),
        phone: `+628${Math.floor(Math.random() * 9000000000 + 1000000000)}`,
      },
    });
    let login = await call('POST', '/auth/login', { body: { email, password } });
    for (let i = 0; i < 4 && login.status === 429; i++) {
      await new Promise((r) => setTimeout(r, 15000));
      login = await call('POST', '/auth/login', { body: { email, password } });
    }
    return { user, id: user.id, token: login.body?.accessToken };
  })();
  cleanup.users.push(GC.id);

  const D = await prisma.person.create({
    data: { displayName: `Almarhum F ${stamp}`, vitalStatus: 'DECEASED', sex: 'UNKNOWN', createdById: S.id },
  });
  cleanup.persons.push(D.id);
  await prisma.personSteward.create({ data: { personId: D.id, userId: S.id, role: 'PRIMARY' } });
  // cucu: person GC → anak C → D
  const pGC = await prisma.person.create({ data: { userId: GC.id, displayName: `Cucu F ${stamp}`, createdById: GC.id } });
  const pC = await prisma.person.create({ data: { displayName: `Anak F ${stamp}`, createdById: S.id } });
  cleanup.persons.push(pGC.id, pC.id);
  await prisma.parentage.create({ data: { parentId: D.id, childId: pC.id, kind: 'BIOLOGICAL', certainty: 'CONFIRMED', status: 'CONFIRMED', proposedById: S.id } });
  await prisma.parentage.create({ data: { parentId: pC.id, childId: pGC.id, kind: 'BIOLOGICAL', certainty: 'CONFIRMED', status: 'CONFIRMED', proposedById: S.id } });

  // data makam dulu (foto butuh burial)
  const cr = await call('PUT', `/genealogy/persons/${D.id}/burial`, { token: S.token, body: { cemeteryName: `TPU Foto ${stamp}` } });
  if (cr.status !== 200) { console.error('setup burial gagal', cr); process.exit(2); }

  console.log('\n── F1..F4 unggah');
  const up1 = await upload(S.token, D.id, 'scripts/.test-exif.jpg', 'makam.jpg', 'image/jpeg', { kind: 'GRAVE', caption: 'Kijing utama' });
  check('F1 foto ber-EXIF diterima dan tercatat', up1.status === 201 && !!up1.body.url, JSON.stringify(up1.body).slice(0, 150));

  // baca berkas hasil dari disk — EXIF harus hilang total
  if (up1.body.url) {
    const fileOnDisk = path.join(process.cwd(), 'public', up1.body.url.replace('/api/', ''));
    const meta = await sharp(fileOnDisk).metadata().catch(() => null);
    check('F2 EXIF hilang total dari berkas tersimpan', !!meta && !meta.exif, meta ? `exif=${meta.exif ? 'ADA' : 'bersih'}` : 'meta gagal');
    const raw = fs.readFileSync(fileOnDisk).toString('latin1');
    check('F2b string rahasia EXIF tidak ada di berkas', !raw.includes('RAHASIA-LOKASI') && !raw.includes('CamApp'), '');
  } else {
    check('F2 EXIF hilang total dari berkas tersimpan', false, 'unggah gagal');
    check('F2b string rahasia EXIF tidak ada di berkas', false, 'unggah gagal');
  }
  check('F3 foto pertama otomatis menjadi utama', up1.body.isPrimary === true, '');

  const notImg = await upload(S.token, D.id, 'scripts/verify-burial2.js', 'jahat.jpg', 'image/jpeg', {});
  check('F4 berkas non-gambar ditolak', notImg.status === 400, `${notImg.status}`);
  const upGc = await upload(GC.token, D.id, 'scripts/.test-plain.png', 'cucu.png', 'image/png', {});
  check('F4b cucu (PROPOSAL) tidak dapat mengunggah', upGc.status === 403, `${upGc.status}`);

  console.log('\n── F5..F8 kelola');
  const up2 = await upload(S.token, D.id, 'scripts/.test-plain.png', 'nisan.png', 'image/png', { kind: 'HEADSTONE', caption: 'Tulisan nisan' });
  check('F5 foto kedua (nisan) tercatat, bukan utama', up2.status === 201 && up2.body.isPrimary === false, '');
  const patch1 = await call('PATCH', `/genealogy/burial-photos/${up2.body.id}`, { token: S.token, body: { caption: 'Nisan marmer', sortOrder: 0 } });
  check('F6 caption/urutan diubah', patch1.status === 200 && patch1.body.caption === 'Nisan marmer', '');
  const mkPrimary = await call('PATCH', `/genealogy/burial-photos/${up2.body.id}`, { token: S.token, body: { isPrimary: true } });
  check('F7 menjadikan utama — hanya satu utama', mkPrimary.status === 200 && mkPrimary.body.isPrimary === true, '');
  const p1after = await prisma.burialPhoto.findUnique({ where: { id: up1.body.id } });
  check('F7b utama lama otomatis lepas', p1after.isPrimary === false, '');
  const unPrimary = await call('PATCH', `/genealogy/burial-photos/${up2.body.id}`, { token: S.token, body: { isPrimary: false } });
  check('F8 utama tidak dapat dilepas tanpa pengganti', unPrimary.status === 400, `${unPrimary.status}`);

  console.log('\n── F9..F11 hapus & batas');
  const del = await call('DELETE', `/genealogy/burial-photos/${up2.body.id}`, { token: S.token });
  check('F9 hapus foto utama berhasil', del.status === 200, `${del.status}`);
  const p1again = await prisma.burialPhoto.findUnique({ where: { id: up1.body.id } });
  check('F9b utama berpindah ke foto tersisa', p1again.isPrimary === true, '');

  // isi sampai 10 — sudah ada 1, tambah 9 lagi
  let lastStatus = 0;
  for (let i = 0; i < 9; i++) {
    const r = await upload(S.token, D.id, 'scripts/.test-plain.png', `f${i}.png`, 'image/png', {});
    lastStatus = r.status;
  }
  const count10 = await prisma.burialPhoto.count({ where: { burial: { personId: D.id } } });
  check('F10 10 foto diterima', count10 === 10 && lastStatus === 201, `count=${count10}`);
  const up11 = await upload(S.token, D.id, 'scripts/.test-plain.png', 'ke11.png', 'image/png', {});
  check('F11 foto ke-11 ditolak (maksimal 10)', up11.status === 400, `${up11.status}`);

  console.log(`\n═══ HASIL: ${pass} PASS, ${fail} FAIL ═══`);
  if (failures.length) console.log('Gagal:', failures.join(', '));

  console.log('\nmembersihkan data uji…');
  const burials = await prisma.burial.findMany({ where: { personId: { in: cleanup.persons } }, select: { id: true } });
  const bIds = burials.map((b) => b.id);
  const photos = await prisma.burialPhoto.findMany({ where: { burialId: { in: bIds } } });
  for (const ph of photos) {
    const fp = path.join(process.cwd(), 'public', ph.url.replace('/api/', ''));
    if (fs.existsSync(fp)) fs.unlinkSync(fp);
  }
  await prisma.burialRevision.deleteMany({ where: { burialId: { in: bIds } } });
  await prisma.burialPhoto.deleteMany({ where: { burialId: { in: bIds } } });
  await prisma.burial.deleteMany({ where: { personId: { in: cleanup.persons } } });
  await prisma.parentage.deleteMany({ where: { OR: [{ parentId: { in: cleanup.persons } }, { childId: { in: cleanup.persons } }] } });
  await prisma.personSteward.deleteMany({ where: { personId: { in: cleanup.persons } } });
  await prisma.person.deleteMany({ where: { id: { in: cleanup.persons } } });
  await prisma.user.deleteMany({ where: { id: { in: cleanup.users } } });
  await prisma.$disconnect();
  process.exit(fail ? 1 : 0);
})().catch(async (e) => {
  console.error('FATAL', e);
  await prisma.$disconnect();
  process.exit(2);
});
