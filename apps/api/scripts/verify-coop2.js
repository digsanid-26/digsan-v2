/**
 * Verifikasi e2e Koperasi Tahap 2 (KP-06/07) terhadap API dev di :4000.
 *
 *   R1..R17  RAT digital: rapat hanya dibuat/dibuka pengurus; daftar hadir
 *            hanya anggota & hanya saat BERLANGSUNG; kuorum terukur; resolusi
 *            DRAF tidak menerima suara; satu anggota satu suara (ganda ditolak);
 *            calon tidak bersuara; masa pemungutan daring dihormati; hasil
 *            tersimpan sebagai snapshot; rapat tidak selesai tanpa berita acara
 *            dan tanpa resolusi tuntas; rapat selesai tidak dapat dibuka lagi.
 *   J1..J10  Register peran: jabatan tunggal (KETUA satu pemegang); rangkap
 *            pengawas↔pengurus ditolak; pelindung steril dari peran lain;
 *            mengakhiri periode menutup — riwayat tidak hilang; register
 *            terbaca transparan oleh anggota biasa.
 *   V1..V6   Veto Pelindung: non-pelindung ditolak; alasan pendek ditolak;
 *            veto sah tercatat permanen dan transparan; tidak ada endpoint
 *            pemutakhiran/penghapusan (404).
 *
 * Prasyarat: API dev berjalan. Run: node scripts/verify-coop2.js
 */
const bcrypt = require('bcryptjs');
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

async function call(method, path, { token, body } = {}) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, body: json };
}

async function mkUser(key, { role = 'user' } = {}) {
  const email = `e2e-coop2-${key}-${stamp}@test.local`;
  const r = await prisma.role.findUnique({ where: { name: role } });
  const user = await prisma.user.create({
    data: {
      email, name: `Coop2 ${key}`, passwordHash: await bcrypt.hash(password, 4), status: 'ACTIVE',
      emailVerified: new Date(),
      birthDate: new Date(Date.UTC(1990, 0, 1)),
      identityVerifiedAt: new Date(),
      phone: `+62856${stamp.slice(-6)}${key.length}${Math.floor(Math.random() * 90 + 10)}`,
      ...(r ? { userRoles: { create: { roleId: r.id } } } : {}),
    },
  });
  let login = await call('POST', '/auth/login', { body: { email, password } });
  for (let i = 0; i < 4 && login.status === 429; i++) {
    await new Promise((r) => setTimeout(r, 15000));
    login = await call('POST', '/auth/login', { body: { email, password } });
  }
  return { user, id: user.id, email, token: login.body?.accessToken ?? login.body?.data?.accessToken };
}

async function makeAnggota(u) {
  await call('POST', '/coop/apply', { token: u.token, body: { declaredWni: true, roleGroup: 'KONSUMEN' } });
  const row = await prisma.coopMember.findUnique({ where: { userId: u.id } });
  return row;
}

async function main() {
  // bersihkan residu run gagal sebelumnya — hanya akun uji berpola e2e-coop
  const stale = await prisma.user.findMany({ where: { email: { startsWith: 'e2e-coop' } }, select: { id: true } });
  if (stale.length > 0) {
    const sids = stale.map((x) => x.id);
    const smembers = await prisma.coopMember.findMany({ where: { userId: { in: sids } }, select: { id: true } });
    const smids = smembers.map((x) => x.id);
    await prisma.coopVote.deleteMany({ where: { memberId: { in: smids } } });
    await prisma.coopAttendance.deleteMany({ where: { memberId: { in: smids } } });
    await prisma.coopVeto.deleteMany({ where: { memberId: { in: smids } } });
    await prisma.coopRole.deleteMany({ where: { memberId: { in: smids } } });
    await prisma.coopSavingEntry.deleteMany({ where: { memberId: { in: smids } } });
    await prisma.coopMember.deleteMany({ where: { userId: { in: sids } } });
    await prisma.notification.deleteMany({ where: { userId: { in: sids } } });
    await prisma.userRole.deleteMany({ where: { userId: { in: sids } } });
    await prisma.user.deleteMany({ where: { id: { in: sids } } });
    const staleMeetings = await prisma.coopMeeting.findMany({ where: { title: 'RAT 2026 KSU Digsan' }, select: { id: true } });
    for (const sm of staleMeetings) {
      await prisma.coopResolution.deleteMany({ where: { meetingId: sm.id } });
      await prisma.coopMeeting.delete({ where: { id: sm.id } });
    }
    console.log(`(residu ${stale.length} akun uji lama dibersihkan)`);
  }

  const admin = await mkUser('adm', { role: 'admin' });
  if (!admin.token) throw new Error('login admin gagal — API dev tidak berjalan?');
  const m1 = await mkUser('a1');
  const m2 = await mkUser('a2');
  const m3 = await mkUser('a3');
  const m4 = await mkUser('a4');
  const calonUser = await mkUser('cal');

  // jadikan m1..m4 anggota; calonUser berhenti di CALON
  const members = {};
  for (const [key, u] of Object.entries({ m1, m2, m3, m4, calon: calonUser })) {
    members[key] = await makeAnggota(u);
  }
  for (const key of ['m1', 'm2', 'm3', 'm4']) {
    const ap = await call('POST', `/coop/pengurus/members/${members[key].id}/approve`, { token: admin.token });
    if (ap.status !== 200 && ap.status !== 201) throw new Error(`approve ${key} gagal: ${ap.status}`);
  }

  console.log('\n— R. RAT digital —');
  const outsiders = await call('POST', '/coop/pengurus/meetings', {
    token: m1.token, body: { title: 'RAT gelap', scheduledAt: new Date(Date.now() + 86400000).toISOString() },
  });
  check('R1 non-pengurus tidak dapat membuat rapat', outsiders.status === 403, `status=${outsiders.status}`);
  const besok = new Date(Date.now() + 86400000).toISOString();
  const cm = await call('POST', '/coop/pengurus/meetings', {
    token: admin.token,
    body: { title: 'RAT 2026 KSU Digsan', kind: 'RAT', scheduledAt: besok, agenda: ['Laporan pengurus', 'Pemilihan pengurus'] },
  });
  check('R2 pengurus membuat rapat', cm.status === 200 || cm.status === 201, `status=${cm.status} ${JSON.stringify(cm.body).slice(0, 100)}`);
  const meeting = cm.body?.data ?? cm.body;

  const earlyAttend = await call('POST', `/coop/meetings/${meeting.id}/attend`, { token: m1.token });
  check('R3 daftar hadir sebelum rapat dibuka ditolak', earlyAttend.status === 400, `status=${earlyAttend.status}`);

  const om = await call('POST', `/coop/pengurus/meetings/${meeting.id}/open`, { token: admin.token });
  check('R4 pengurus membuka rapat', om.status === 200 || om.status === 201);

  const calonAttend = await call('POST', `/coop/meetings/${meeting.id}/attend`, { token: calonUser.token });
  check('R5 CALON tidak tercatat dalam daftar hadir', calonAttend.status === 403, `status=${calonAttend.status}`);

  const att1 = await call('POST', `/coop/meetings/${meeting.id}/attend`, { token: m1.token });
  check('R6 anggota menghadiri', att1.status === 200 || att1.status === 201, `status=${att1.status}`);
  const att1b = await call('POST', `/coop/meetings/${meeting.id}/attend`, { token: m1.token });
  check('R6b kehadiran ganda idempoten (bukan error, tidak menduplikasi)', att1b.status === 200 || att1b.status === 201);
  await call('POST', `/coop/meetings/${meeting.id}/attend`, { token: m2.token });
  await call('POST', `/coop/meetings/${meeting.id}/attend`, { token: m3.token });

  const det1 = await call('GET', `/coop/meetings/${meeting.id}`, { token: m1.token });
  const dmeet = det1.body?.data ?? det1.body;
  {
    const expectedRequired = Math.max(1, Math.ceil((dmeet.totalAnggota * 50) / 100));
    const ratioOk = Math.abs(dmeet?.quorum?.percent - (100 * dmeet.attendances.length) / dmeet.totalAnggota) < 0.01;
    check('R7 kuorum terukur — persen = hadir/total anggota, ambang ceil(50%)',
      dmeet?.quorum?.required === expectedRequired && ratioOk,
      JSON.stringify({ q: dmeet?.quorum, att: dmeet?.attendances?.length, total: dmeet?.totalAnggota }));
  }
  check('R7b daftar hadir memuat nama, tanpa duplikat', Array.isArray(dmeet?.attendances) && dmeet.attendances.length === 3);

  const ores = await call('POST', `/coop/pengurus/meetings/${meeting.id}/resolutions`, {
    token: m1.token, body: { title: 'Resolusi gelap oleh anggota' },
  });
  check('R8 non-pengurus tidak dapat menambah resolusi', ores.status === 403);
  const ares = await call('POST', `/coop/pengurus/meetings/${meeting.id}/resolutions`, {
    token: admin.token, body: { title: 'Penetapan pengurus periode 2026-2029', body: 'Menetapkan kepengurusan pertama sesuai AD.' },
  });
  check('R9 resolusi ditambahkan berstatus DRAF', (ares.status === 200 || ares.status === 201) && (ares.body?.data?.status ?? ares.body?.status) === 'DRAF',
    `status=${ares.status} ${JSON.stringify(ares.body).slice(0, 120)}`);
  const res1 = ares.body?.data ?? ares.body;

  const voteDraf = await call('POST', `/coop/resolutions/${res1.id}/vote`, { token: m1.token, body: { choice: 'SETUJU' } });
  check('R10 suara pada DRAF ditolak', voteDraf.status === 403, `status=${voteDraf.status}`);

  // resolusi kedua untuk uji masa pemungutan daring
  const ares2 = await call('POST', `/coop/pengurus/meetings/${meeting.id}/resolutions`, {
    token: admin.token, body: { title: 'Perubahan pasal simpanan wajib' },
  });
  const res2 = ares2.body?.data ?? ares2.body;
  await call('POST', `/coop/pengurus/resolutions/${res2.id}/open`, {
    token: admin.token, body: { votingClosesAt: new Date(Date.now() + 2500).toISOString() },
  });

  const openWindowBad = await call('POST', `/coop/pengurus/resolutions/${res1.id}/open`, {
    token: admin.token, body: { votingClosesAt: new Date(Date.now() - 1000).toISOString() },
  });
  check('R11 masa pemungutan di masa lalu ditolak pengurus sendiri', openWindowBad.status === 400);
  const openRes = await call('POST', `/coop/pengurus/resolutions/${res1.id}/open`, { token: admin.token });
  check('R11b pemungutan dibuka tanpa batas (sampai ditutup manual)', openRes.status === 200 || openRes.status === 201);

  const vBad = await call('POST', `/coop/resolutions/${res1.id}/vote`, { token: m1.token, body: { choice: 'YA' } });
  check('R12 pilihan di luar SETUJU/TOLAK/ABSTAIN ditolak', vBad.status === 400);
  const v1 = await call('POST', `/coop/resolutions/${res1.id}/vote`, { token: m1.token, body: { choice: 'SETUJU' } });
  check('R12b suara anggota pertama diterima', v1.status === 200 || v1.status === 201, `status=${v1.status}`);
  const v1dup = await call('POST', `/coop/resolutions/${res1.id}/vote`, { token: m1.token, body: { choice: 'TOLAK' } });
  check('R13 suara ganda/ubah suara mustahil — satu anggota satu suara', v1dup.status === 400, `status=${v1dup.status} ${JSON.stringify(v1dup.body).slice(0, 100)}`);
  const vCalon = await call('POST', `/coop/resolutions/${res1.id}/vote`, { token: calonUser.token, body: { choice: 'SETUJU' } });
  check('R14 CALON tidak memiliki suara', vCalon.status === 403, `status=${vCalon.status}`);
  await call('POST', `/coop/resolutions/${res1.id}/vote`, { token: m2.token, body: { choice: 'SETUJU' } });
  await call('POST', `/coop/resolutions/${res1.id}/vote`, { token: m3.token, body: { choice: 'TOLAK' } });
  await call('POST', `/coop/resolutions/${res1.id}/vote`, { token: m4.token, body: { choice: 'ABSTAIN' } });

  // masa pemungutan daring kedua telah lewat (2,5 dtk)
  await new Promise((r) => setTimeout(r, 2600));
  const lateVote = await call('POST', `/coop/resolutions/${res2.id}/vote`, { token: m1.token, body: { choice: 'SETUJU' } });
  check('R15 suara setelah masa pemungutan daring berakhir ditolak', lateVote.status === 403, `status=${lateVote.status}`);
  await call('POST', `/coop/pengurus/resolutions/${res2.id}/close`, { token: admin.token });

  const closeByMember = await call('POST', `/coop/pengurus/resolutions/${res1.id}/close`, { token: m1.token });
  check('R16 non-pengurus tidak dapat menutup resolusi', closeByMember.status === 403);
  const closeRes = await call('POST', `/coop/pengurus/resolutions/${res1.id}/close`, { token: admin.token });
  const closed = closeRes.body?.data ?? closeRes.body;
  check('R17 resolusi ditutup — hasil tersimpan: SETUJU 2 TOLAK 1 ABSTAIN 1 → DITERIMA',
    closed?.outcome === 'DITERIMA' && closed?.tally?.setuju === 2 && closed?.tally?.tolak === 1 && closed?.tally?.abstain === 1,
    JSON.stringify(closed).slice(0, 160));

  const voteAfterClose = await call('POST', `/coop/resolutions/${res1.id}/vote`, { token: m4.token, body: { choice: 'SETUJU' } });
  check('R17b suara setelah resolusi ditutup ditolak', voteAfterClose.status === 400 || voteAfterClose.status === 403);

  const concludeNoMin = await call('POST', `/coop/pengurus/meetings/${meeting.id}/conclude`, { token: admin.token, body: {} });
  check('R18 rapat tidak selesai tanpa berita acara', concludeNoMin.status === 400, `status=${concludeNoMin.status}`);
  const conclude = await call('POST', `/coop/pengurus/meetings/${meeting.id}/conclude`, {
    token: admin.token, body: { minutesUrl: '/api/uploads/coop/berita-acara-rat2026.pdf' },
  });
  check('R19 rapat selesai — berita acara tersimpan sebagai dokumen resmi', conclude.status === 200 || conclude.status === 201,
    `status=${conclude.status} ${JSON.stringify(conclude.body).slice(0, 120)}`);
  const reopen = await call('POST', `/coop/pengurus/meetings/${meeting.id}/open`, { token: admin.token });
  check('R20 rapat selesai tidak dapat dibuka kembali', reopen.status === 400);

  console.log('\n— J. Register peran (KP-07) —');
  const apptByMember = await call('POST', '/coop/pengurus/roles', {
    token: m1.token, body: { memberId: members.m1.id, role: 'KETUA' },
  });
  check('J1 non-pengurus tidak dapat mengangkat peran', apptByMember.status === 403);
  const apptKetua = await call('POST', '/coop/pengurus/roles', {
    token: admin.token, body: { memberId: members.m1.id, role: 'KETUA' },
  });
  check('J2 penetapan KETUA pertama diterima', apptKetua.status === 200 || apptKetua.status === 201, `status=${apptKetua.status}`);
  const ketuaRole = apptKetua.body?.data ?? apptKetua.body;
  const apptKetua2 = await call('POST', '/coop/pengurus/roles', {
    token: admin.token, body: { memberId: members.m2.id, role: 'KETUA' },
  });
  check('J3 KETUA ganda ditolak — jabatan tunggal, tidak ada ketua bayangan', apptKetua2.status === 400,
    `status=${apptKetua2.status} ${JSON.stringify(apptKetua2.body).slice(0, 100)}`);
  const apptCalon = await call('POST', '/coop/pengurus/roles', {
    token: admin.token, body: { memberId: members.calon.id, role: 'SEKRETARIS' },
  });
  check('J4 CALON tidak dapat memegang peran', apptCalon.status === 400);
  const apptRangkap = await call('POST', '/coop/pengurus/roles', {
    token: admin.token, body: { memberId: members.m1.id, role: 'PENGAWAS' },
  });
  check('J5 ketua merangkap pengawas ditolak — ia memeriksa dirinya sendiri?', apptRangkap.status === 400,
    `status=${apptRangkap.status} ${JSON.stringify(apptRangkap.body).slice(0, 100)}`);
  const apptPengawas = await call('POST', '/coop/pengurus/roles', {
    token: admin.token, body: { memberId: members.m2.id, role: 'PENGAWAS' },
  });
  check('J6 penetapan PENGAWAS orang lain diterima', apptPengawas.status === 200 || apptPengawas.status === 201);
  const apptPengawasRangkap = await call('POST', '/coop/pengurus/roles', {
    token: admin.token, body: { memberId: members.m2.id, role: 'BENDAHARA' },
  });
  check('J6b pengawas merangkap bendahara ditolak — independensi dua arah', apptPengawasRangkap.status === 400);
  const apptPelindung = await call('POST', '/coop/pengurus/roles', {
    token: admin.token, body: { memberId: members.m3.id, role: 'PELINDUNG' },
  });
  check('J7 penetapan PELINDUNG diterima', apptPelindung.status === 200 || apptPelindung.status === 201, `status=${apptPelindung.status}`);
  const apptPelindungRangkap = await call('POST', '/coop/pengurus/roles', {
    token: admin.token, body: { memberId: members.m3.id, role: 'BENDAHARA' },
  });
  check('J7b pelindung memegang peran lain ditolak — veto harus bebas', apptPelindungRangkap.status === 400);

  const rolesView = await call('GET', '/coop/roles', { token: m4.token });
  const rolesList = rolesView.body?.data ?? rolesView.body;
  check('J8 register peran transparan — terbaca anggota biasa, memuat ketua/pengawas/pelindung',
    Array.isArray(rolesList) && rolesList.some((r) => r.role === 'KETUA' && r.active) && rolesList.some((r) => r.role === 'PELINDUNG'),
    `len=${rolesList?.length}`);

  const endRole = await call('POST', `/coop/pengurus/roles/${ketuaRole.id}/end`, { token: admin.token, body: { note: 'uji akhir periode' } });
  check('J9 mengakhiri periode diterima', endRole.status === 200 || endRole.status === 201);
  const rolesAfter = await call('GET', '/coop/roles', { token: m4.token });
  const listAfter = rolesAfter.body?.data ?? rolesAfter.body;
  const ketuaRow = Array.isArray(listAfter) ? listAfter.find((r) => r.id === ketuaRole.id) : null;
  check('J9b riwayat peran tidak hilang — hanya berhenti aktif', ketuaRow && ketuaRow.active === false && !!ketuaRow.periodEnd,
    JSON.stringify(ketuaRow).slice(0, 140));
  const endAgain = await call('POST', `/coop/pengurus/roles/${ketuaRole.id}/end`, { token: admin.token });
  check('J10 periode yang sudah berakhir tidak dapat diubah lagi', endAgain.status === 400);

  console.log('\n— V. Veto Majelis Pelindung —');
  const vetoOutsider = await call('POST', '/coop/vetoes', {
    token: m4.token, body: { subjectKind: 'RESOLUTION', subjectLabel: 'Resolusi penetapan pengurus', reason: 'Alasan yang cukup panjang dan tertulis dengan jelas.' },
  });
  check('V1 non-pelindung tidak dapat memveto', vetoOutsider.status === 403, `status=${vetoOutsider.status}`);
  const vetoShort = await call('POST', '/coop/vetoes', {
    token: m3.token, body: { subjectKind: 'RESOLUTION', subjectLabel: 'Resolusi penetapan pengurus', reason: 'tidak setuju' },
  });
  check('V2 alasan pendek ditolak — veto tertulis, bukan bisikan', vetoShort.status === 400);
  const vetoVague = await call('POST', '/coop/vetoes', {
    token: m3.token, body: { subjectKind: 'LAINNYA', subjectLabel: 'abc', reason: 'Alasan yang cukup panjang dan tertulis dengan jelas.' },
  });
  check('V3 subjek tidak jelas ditolak', vetoVague.status === 400);
  const vetoOk = await call('POST', '/coop/vetoes', {
    token: m3.token,
    body: {
      subjectKind: 'RESOLUTION', subjectId: res1.id, subjectLabel: 'Resolusi penetapan pengurus periode 2026-2029',
      reason: 'Proses penetapan belum melalui musyawarah yang memadai; daftar hadir tidak mencerminkan seluruh anggota yang berhak.',
    },
  });
  check('V4 veto sah tercatat', vetoOk.status === 200 || vetoOk.status === 201, `status=${vetoOk.status} ${JSON.stringify(vetoOk.body).slice(0, 100)}`);
  const vetoReg = await call('GET', '/coop/vetoes', { token: m4.token });
  const vetoList = vetoReg.body?.data ?? vetoReg.body;
  check('V5 register veto transparan bagi anggota — memuat apa, kapan, oleh siapa',
    Array.isArray(vetoList) && vetoList.some((v) => v.subjectLabel?.includes('pengurus') && v.by && v.createdAt),
    JSON.stringify(vetoList).slice(0, 140));
  const vetoDelete = await call('DELETE', `/coop/vetoes/${(vetoOk.body?.data ?? vetoOk.body)?.id ?? 'x'}`, { token: admin.token });
  const vetoPatch = await call('PATCH', `/coop/vetoes/x`, { token: admin.token, body: { reason: 'diubah' } });
  check('V6 tidak ada endpoint mengubah/menghapus veto — permanen (404)', vetoDelete.status === 404 && vetoPatch.status === 404,
    `del=${vetoDelete.status} patch=${vetoPatch.status}`);

  // bersih-bersih pengguna uji
  const ids = [admin, m1, m2, m3, m4, calonUser].map((u) => u.id);
  const memberRows = await prisma.coopMember.findMany({ where: { userId: { in: ids } }, select: { id: true } });
  const mids = memberRows.map((r) => r.id);
  await prisma.coopVote.deleteMany({ where: { memberId: { in: mids } } });
  await prisma.coopAttendance.deleteMany({ where: { memberId: { in: mids } } });
  await prisma.coopVeto.deleteMany({ where: { memberId: { in: mids } } });
  await prisma.coopRole.deleteMany({ where: { memberId: { in: mids } } });
  await prisma.coopSavingEntry.deleteMany({ where: { memberId: { in: mids } } });
  await prisma.coopEvent.deleteMany({ where: { actorId: { in: ids } } });
  await prisma.coopResolution.deleteMany({ where: { meetingId: meeting.id } });
  await prisma.coopMeeting.deleteMany({ where: { id: meeting.id } });
  await prisma.notification.deleteMany({ where: { userId: { in: ids } } });
  await prisma.coopMember.deleteMany({ where: { userId: { in: ids } } });
  await prisma.userRole.deleteMany({ where: { userId: { in: ids } } });
  await prisma.user.deleteMany({ where: { id: { in: ids } } });

  console.log(`\n${pass} PASS, ${fail} FAIL`);
  if (fail > 0) { console.log('Gagal:', failures.join(', ')); process.exit(1); }
}

main().catch((e) => { console.error('FATAL', e.message); process.exit(1); })
  .finally(() => prisma.$disconnect());
