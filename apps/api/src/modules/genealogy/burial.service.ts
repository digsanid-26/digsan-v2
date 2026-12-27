import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../common/database/prisma.service';
import { NotificationService } from '../notification/notification.service';
import type { Db } from './graph.repository';
import { PermissionService } from './permission.service';
import type { Actor } from './permissions.util';
import { BURIAL_PHOTO_KINDS, burialConflicts, diffBurial, generateCode, pickEditable, validateBurial, type BurialInput, type BurialRevisionRow } from './burial.util';
import { Prisma } from '@prisma/client';
import { randomInt } from 'crypto';
import { dueHaulReminders, haulLabel, sanitizeHaulConfig, type HijriDate } from './burial-haul.util';

const PROPOSAL_EXPIRES_DAYS = 30;
const MAX_PHOTOS = 10;

/**
 * PS-03 — burial (persemayaman) data of a deceased Person.
 *
 * Authority always goes through PermissionService decide() with the new
 * actions 'burial.edit'/'burial.qr' — never hand-rolled checks. Writes are
 * compare-and-swap on `version`, audited in BurialRevision (append-only),
 * and screened for manager-vs-manager conflicts (pola F2-07): a field that
 * another entitled person set to a different value within 30 days is frozen
 * instead of overwritten, and reported back to the caller.
 */
@Injectable()
export class BurialService {
  private readonly logger = new Logger(BurialService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly permissions: PermissionService,
    private readonly notifications: NotificationService,
  ) {}

  /** Deceased, non-placeholder, non-tombstone person or throw. */
  private async personOrThrow(personId: string, db: Db = this.prisma) {
    const p = await db.person.findUnique({
      where: { id: personId },
      select: { id: true, displayName: true, vitalStatus: true, isPlaceholder: true, mergedIntoId: true },
    });
    if (!p || p.mergedIntoId) throw new NotFoundException('Orang tidak ditemukan');
    return p;
  }

  /** Data for the editor. Location is stripped for viewers outside the family when not PUBLIC. */
  async getForEditor(actor: Actor, personId: string) {
    const person = await this.personOrThrow(personId);
    const edit = await this.permissions.can(actor, 'burial.edit', personId);
    const qr = await this.permissions.can(actor, 'burial.qr', personId);
    const burial = await this.prisma.burial.findUnique({
      where: { personId },
      include: { photos: { orderBy: { sortOrder: 'asc' } } },
    });
    if (!burial) return { person, burial: null, permission: { edit, qr } };

    // Viewers who are neither DIRECT nor PROPOSAL only see a PUBLIC location.
    const familyViewer = edit.decision !== 'DENY';
    const hideLocation = !familyViewer && burial.locationVisibility !== 'PUBLIC';
    const shaped = hideLocation
      ? { ...burial, latitude: null, longitude: null, accuracyM: null, directions: null, locationHidden: true }
      : { ...burial, locationHidden: false };
    return { person, burial: shaped, permission: { edit, qr } };
  }

  /**
   * Create or update burial data. DIRECT applies immediately; PROPOSAL queues
   * a BurialProposal (the caller reads `proposed`/`proposalId` in the response).
   * Updates are compare-and-swap on `version` (409 when stale).
   */
  async upsert(actor: Actor, personId: string, input: BurialInput & { version?: number; note?: string }) {
    const person = await this.personOrThrow(personId);
    if (person.vitalStatus !== 'DECEASED') throw new BadRequestException('Persemayaman hanya untuk orang yang sudah wafat');
    if (person.isPlaceholder) throw new BadRequestException('Profil pengganti tidak memiliki persemayaman');

    const errors = validateBurial(input);
    if (errors.length) throw new BadRequestException(errors.join('; '));
    const fields = pickEditable(input);
    // PS-17 — preferensi pengingat haul: konfigurasi keluarga, bukan data sengketa;
    // null mematikan semua pengingat. Disanitasi — nilai janggal dibuang, bukan 500.
    if ((input as { haulReminders?: unknown }).haulReminders !== undefined) {
      fields.haulReminders = sanitizeHaulConfig((input as { haulReminders?: unknown }).haulReminders);
    }
    if (!Object.keys(fields).length) throw new BadRequestException('Tidak ada perubahan');

    const decision = await this.permissions.can(actor, 'burial.edit', personId);
    if (decision.decision === 'DENY') throw new ForbiddenException(decision.reason);

    if (decision.decision === 'PROPOSAL') {
      const id = await this.prisma.$transaction(async (tx) => {
        await tx.burialProposal.updateMany({
          where: { personId, proposerId: actor.userId, status: 'PENDING' },
          data: { status: 'SUPERSEDED', decidedAt: new Date() },
        });
        const p = await tx.burialProposal.create({
          data: {
            personId, proposerId: actor.userId, payload: fields as never,
            note: input.note?.slice(0, 500) ?? null,
            expiresAt: new Date(Date.now() + PROPOSAL_EXPIRES_DAYS * 86_400_000),
          },
        });
        return p.id;
      });
      this.notifyProposalCreated(id).catch((e) => this.logger.warn(`notifikasi usulan makam: ${e.message}`));
      return { proposed: true, proposalId: id };
    }

    const result = await this.applyDirect(actor, personId, fields, input);
    // PS-14 — pencatatan awal makam dikabarkan ke kerabat (tidak menunggu, tidak ke luar graf).
    if ((result as { created?: boolean }).created) {
      void (async () => {
        const [person, actorUser] = await Promise.all([
          this.prisma.person.findUnique({ where: { id: personId }, select: { displayName: true } }),
          this.prisma.user.findUnique({ where: { id: actor.userId }, select: { name: true } }),
        ]);
        await this.notifyRelatives(
          personId, actor.userId,
          'Makam tercatat',
          `${actorUser?.name ?? 'Kerabat'} mencatat persemayaman ${person?.displayName ?? 'keluarga'} — kini keluarga dapat menziarahinya.`,
        );
      })().catch((e) => this.logger.warn(`notifikasi pencatatan makam: ${e.message}`));
    }
    return result;
  }

  /** DIRECT write with CAS + dispute screening + audit. Used by upsert and by proposal approval. */
  private async applyDirect(actor: Actor, personId: string, fields: Record<string, unknown>, input: { version?: number; note?: string }) {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.burial.findUnique({ where: { personId } });

      if (!existing) {
        // Creation: no version required (or 0).
        if (input.version != null && input.version !== 0) throw new ConflictException('Data makam belum ada — muat ulang');
        const created = await tx.burial.create({
          data: { ...fields, personId, createdById: actor.userId } as never,
        });
        await tx.burialRevision.create({
          data: { burialId: created.id, actorId: actor.userId, fields: diffBurial(null, fields) as never, note: input.note?.slice(0, 500) ?? 'Pencatatan awal' },
        });
        return { proposed: false, burial: created, conflicts: {}, created: true };
      }

      // Update: compare-and-swap.
      if (input.version == null) throw new BadRequestException('version wajib untuk mengubah data makam');
      if (input.version !== existing.version) throw new ConflictException('Data makam sudah berubah — muat ulang sebelum menyimpan');

      const diff = diffBurial(existing as unknown as Record<string, unknown>, fields);
      if (!Object.keys(diff).length) return { proposed: false, burial: existing, conflicts: {} };

      // Dispute screening (pola F2-07): freeze fields another manager recently set differently.
      const revisions = await tx.burialRevision.findMany({
        where: { burialId: existing.id },
        orderBy: { createdAt: 'desc' },
        take: 50,
      });
      const managers = new Set<string>([
        ...(await tx.personSteward.findMany({ where: { personId }, select: { userId: true } })).map((s) => s.userId),
        ...revisions.map((r) => r.actorId), // only DIRECT parties can ever write revisions
      ]);
      const frozen = burialConflicts(diff, revisions as unknown as BurialRevisionRow[], actor.userId, managers);
      const writeFields = { ...fields };
      for (const f of frozen.keys()) delete writeFields[f];

      let burial = existing;
      const appliedDiff = diffBurial(existing as unknown as Record<string, unknown>, writeFields);
      if (Object.keys(appliedDiff).length) {
        const cas = await tx.burial.updateMany({
          where: { id: existing.id, version: existing.version },
          data: { ...writeFields, version: { increment: 1 } } as never,
        });
        if (!cas.count) throw new ConflictException('Data makam sudah berubah — muat ulang sebelum menyimpan');
        burial = { ...existing, ...writeFields, version: existing.version + 1 } as never;
      }
      // Every write attempt is audited — even a fully frozen one, so a relative
      // trying to overwrite another's fresh entry never passes silently. Frozen
      // values live only in the note: `fields` records what was APPLIED, and the
      // conflict screen reads `fields` to decide "the last writer".
      if (Object.keys(appliedDiff).length || frozen.size) {
        await tx.burialRevision.create({
          data: {
            burialId: existing.id, actorId: actor.userId,
            fields: appliedDiff as never,
            note: [
              input.note?.slice(0, 400) ?? null,
              frozen.size ? `${frozen.size} isian dibekukan karena berbeda dengan tulisan kerabat lain: ${[...frozen.keys()].join(', ')}` : null,
            ].filter(Boolean).join(' — ') || null,
          },
        });
      }

      const conflicts: Record<string, unknown> = {};
      for (const [f, v] of frozen) conflicts[f] = v;
      return { proposed: false, burial, conflicts };
    });
  }

  /** Proposal inbox/outbox. */
  async proposals(actor: Actor, box: 'incoming' | 'outgoing') {
    if (box === 'outgoing') {
      return this.prisma.burialProposal.findMany({
        where: { proposerId: actor.userId },
        orderBy: { createdAt: 'desc' },
        take: 50,
      });
    }
    // Incoming: pending proposals for persons the actor may DIRECT-edit.
    const managed = await this.permissions.managedPersonIds(actor.userId);
    const rows = await this.prisma.burialProposal.findMany({
      where: { status: 'PENDING', personId: { in: managed } },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    // Close relatives who are no steward also decide — filter precisely.
    const out = [];
    for (const r of rows) {
      const d = await this.permissions.can(actor, 'burial.edit', r.personId);
      if (d.decision === 'DIRECT') out.push(r);
    }
    return out;
  }

  /** Approve → apply payload as the approver (screened + audited). Reject → close with note. */
  async decideProposal(actor: Actor, proposalId: string, approve: boolean, note?: string) {
    const p = await this.prisma.burialProposal.findUnique({ where: { id: proposalId } });
    if (!p || p.status !== 'PENDING') throw new NotFoundException('Usulan tidak ditemukan atau sudah diputuskan');
    if (p.proposerId === actor.userId) throw new BadRequestException('Anda tidak dapat memutuskan usulan sendiri');
    const decision = await this.permissions.can(actor, 'burial.edit', p.personId);
    if (decision.decision !== 'DIRECT') throw new ForbiddenException('Hanya pengelola dan kerabat terdekat yang memutuskan');

    if (!approve) {
      await this.prisma.burialProposal.update({
        where: { id: proposalId },
        data: { status: 'REJECTED', decidedById: actor.userId, decidedAt: new Date() },
      });
      this.notifyProposalDecided(proposalId, false).catch(() => undefined);
      return { status: 'REJECTED' };
    }

    const payload = { ...(p.payload as Record<string, unknown>) };
    const burial = await this.prisma.burial.findUnique({ where: { personId: p.personId }, select: { version: true } });
    const result = await this.applyDirect(actor, p.personId, payload, { version: burial?.version ?? 0, note: note?.slice(0, 400) ?? 'Dari usulan kerabat' });
    await this.prisma.burialProposal.update({
      where: { id: proposalId },
      data: { status: 'APPROVED', decidedById: actor.userId, decidedAt: new Date() },
    });
    this.notifyProposalDecided(proposalId, true).catch(() => undefined);
    return { status: 'APPROVED', ...result };
  }

  /**
   * PS-14/F5-14 — kabar perubahan makam hanya untuk kerabat: pengelola (steward)
   * dan kerabat tingkat pertama yang ber-akun (orang tua, anak, pasangan) —
   * tidak pernah ke pihak di luar graf. Pelaku perubahan tidak diberi tahu.
   */
  // ─── PS-17 — pemindai pengingat haul harian ──────────────────────────

  private hijriOf(date: Date): HijriDate | null {
    try {
      const parts = new Intl.DateTimeFormat('en-u-ca-islamic', { day: 'numeric', month: 'numeric', year: 'numeric', timeZone: 'Asia/Jakarta' }).formatToParts(date);
      const num = (t: string) => Number(parts.find((x) => x.type === t)?.value);
      const d = { day: num('day'), month: num('month'), year: num('year') };
      return d.day && d.month && d.year ? d : null;
    } catch {
      return null;
    }
  }

  /**
   * PS-17 — pemindaian pengingat haul. Untuk setiap makam yang keluarganya
   * memasang pengingat, kirim yang jatuh tempo hari ini kepada kerabat dalam
   * lingkup (pola PS-14). Idempoten lewat kunci tersimpan di haulRemindersSent —
   * aman diulang, aman bertumpuk dengan boot ulang. Hitungan selalu dari tanggal
   * WAFAT; tanggal yang tidak lengkap (bukan EXACT) tidak menghasilkan apa pun
   * — lebih baik diam daripada mengingatkan pada hari yang salah.
   */
  async scanHaulReminders(now: Date = new Date()): Promise<{ scanned: number; sent: number }> {
    const burials = await this.prisma.burial.findMany({
      where: { haulReminders: { not: Prisma.DbNull } },
      select: { id: true, personId: true, haulReminders: true, haulRemindersSent: true },
    });
    let sent = 0;
    const todayHijri = this.hijriOf(now);
    for (const b of burials) {
      const config = sanitizeHaulConfig(b.haulReminders);
      if (!config) continue;
      const person = await this.prisma.person.findUnique({
        where: { id: b.personId },
        select: { displayName: true, deathDate: true, deathDatePrecision: true, vitalStatus: true, mergedIntoId: true },
      });
      if (!person?.deathDate || person.mergedIntoId || person.vitalStatus !== 'DECEASED') continue;
      if (person.deathDatePrecision !== 'EXACT') continue;
      const sentKeys = Array.isArray(b.haulRemindersSent) ? (b.haulRemindersSent as string[]) : [];
      const due = dueHaulReminders({
        deathDate: person.deathDate,
        config,
        sentKeys,
        today: now,
        deathHijri: this.hijriOf(person.deathDate),
        todayHijri,
      });
      if (!due.length) continue;

      const labels = due.map(haulLabel).join(' & ');
      await this.notifyRelatives(
        b.personId, '',
        `Peringatan wafat: ${labels}`,
        `Hari ini tepat ${labels} wafatnya ${person.displayName}. Semoga doa terbaik menyertai almarhum/ah.`,
      );
      // F5-14 — push tampil di layar kunci: tanpa nama, detail menunggu di dalam aplikasi.
      const kerabat = await this.relativeUserIds(b.personId);
      for (const uid of kerabat) {
        this.notifications.sendPushSafe(uid, 'Peringatan wafat keluarga', 'Hari ini ada peringatan wafat dalam keluarga Anda — buka Digsan.').catch(() => undefined);
      }

      await this.prisma.burial.update({
        where: { id: b.id },
        data: { haulRemindersSent: [...sentKeys, ...due] as never },
      });
      sent += due.length;
    }
    return { scanned: burials.length, sent };
  }

  /** userId kerabat dalam lingkup makam — dipakai scan haul untuk push (in-app memakai notifyRelatives). */
  private async relativeUserIds(personId: string): Promise<string[]> {
    const [stewards, asParent, asChild, asPartner] = await Promise.all([
      this.prisma.personSteward.findMany({ where: { personId }, select: { userId: true } }),
      this.prisma.parentage.findMany({ where: { childId: personId, status: { notIn: ['REJECTED', 'RETRACTED'] } }, select: { parent: { select: { userId: true } } } }),
      this.prisma.parentage.findMany({ where: { parentId: personId, status: { notIn: ['REJECTED', 'RETRACTED'] } }, select: { child: { select: { userId: true } } } }),
      this.prisma.union.findMany({ where: { OR: [{ partnerAId: personId }, { partnerBId: personId }] }, select: { partnerA: { select: { userId: true } }, partnerB: { select: { userId: true } } } }),
    ]);
    const users = new Set<string>();
    for (const st of stewards) users.add(st.userId);
    for (const x of asParent) if (x.parent.userId) users.add(x.parent.userId);
    for (const x of asChild) if (x.child.userId) users.add(x.child.userId);
    for (const u of asPartner) {
      if (u.partnerA.userId) users.add(u.partnerA.userId);
      if (u.partnerB?.userId) users.add(u.partnerB.userId);
    }
    users.delete('');
    return [...users];
  }

  private async notifyRelatives(personId: string, actorUserId: string, title: string, message: string) {
    const users = new Set(await this.relativeUserIds(personId));
    users.delete(actorUserId);
    for (const userId of users) {
      await this.notifications.create({
        userId, type: 'SYSTEM' as never, title, message,
        data: { kind: 'BURIAL_UPDATE', personId },
      }).catch(() => undefined);
    }
  }

  private async notifyProposalCreated(proposalId: string) {
    const p = await this.prisma.burialProposal.findUnique({ where: { id: proposalId } });
    if (!p) return;
    const [person, proposer] = await Promise.all([
      this.prisma.person.findUnique({ where: { id: p.personId }, select: { displayName: true } }),
      this.prisma.user.findUnique({ where: { id: p.proposerId }, select: { name: true } }),
    ]);
    const msg = `${proposer?.name ?? 'Kerabat'} mengusulkan data persemayaman untuk "${person?.displayName}".`;
    for (const userId of await this.permissions.approvers([p.personId])) {
      if (userId === p.proposerId) continue;
      this.notifications.create({
        userId, type: 'SYSTEM' as never, title: 'Usulan data persemayaman', message: msg,
        data: { kind: 'BURIAL_PROPOSAL', proposalId },
      }).catch(() => undefined);
    }
  }

  private async notifyProposalDecided(proposalId: string, approved: boolean) {
    const p = await this.prisma.burialProposal.findUnique({ where: { id: proposalId } });
    if (!p) return;
    const person = await this.prisma.person.findUnique({ where: { id: p.personId }, select: { displayName: true } });
    const msg = approved
      ? `Usulan data persemayaman untuk "${person?.displayName}" disetujui.`
      : `Usulan data persemayaman untuk "${person?.displayName}" tidak disetujui.`;
    this.notifications.create({
      userId: p.proposerId, type: 'SYSTEM' as never,
      title: approved ? 'Usulan persemayaman disetujui' : 'Usulan persemayaman ditolak',
      message: msg, data: { kind: 'BURIAL_PROPOSAL_RESULT', proposalId, status: p.status },
    }).catch(() => undefined);
  }
  // ─── PS-05 — foto makam ─────────────────────────────────────

  private async burialForWrite(actor: Actor, personId: string) {
    await this.personOrThrow(personId);
    const burial = await this.prisma.burial.findUnique({ where: { personId } });
    if (!burial) throw new BadRequestException('Catat data makam dulu sebelum mengunggah foto');
    const decision = await this.permissions.can(actor, 'burial.edit', personId);
    if (decision.decision !== 'DIRECT') throw new ForbiddenException('Foto makam hanya dapat diunggah pengelola dan kerabat terdekat');
    return burial;
  }

  /** Register an uploaded photo (file already re-encoded + stored by the controller). */
  async addPhoto(actor: Actor, personId: string, url: string, kind: string, caption?: string) {
    const burial = await this.burialForWrite(actor, personId);
    if (!BURIAL_PHOTO_KINDS.includes(kind as never)) throw new BadRequestException('Jenis foto tidak dikenal');
    const count = await this.prisma.burialPhoto.count({ where: { burialId: burial.id } });
    if (count >= MAX_PHOTOS) throw new BadRequestException(`Maksimal ${MAX_PHOTOS} foto per makam`);
    const maxOrder = await this.prisma.burialPhoto.aggregate({ where: { burialId: burial.id }, _max: { sortOrder: true } });
    const photo = await this.prisma.burialPhoto.create({
      data: {
        burialId: burial.id, url, kind: kind as never,
        caption: caption?.slice(0, 200) ?? null,
        sortOrder: (maxOrder._max.sortOrder ?? -1) + 1,
        isPrimary: count === 0, // foto pertama otomatis menjadi utama
        uploadedById: actor.userId,
      },
    });
    await this.prisma.burialRevision.create({
      data: { burialId: burial.id, actorId: actor.userId, fields: {}, note: `Foto ditambahkan (${kind.toLowerCase()})` },
    });
    // PS-14 — kabar ke kerabat saja, tidak pernah ke luar graf; tidak menunggu.
    void (async () => {
      const [person, actorUser] = await Promise.all([
        this.prisma.person.findUnique({ where: { id: personId }, select: { displayName: true } }),
        this.prisma.user.findUnique({ where: { id: actor.userId }, select: { name: true } }),
      ]);
      await this.notifyRelatives(
        personId, actor.userId,
        'Foto makam baru',
        `${actorUser?.name ?? 'Kerabat'} menambahkan foto makam ${person?.displayName ?? 'keluarga'}.`,
      );
    })().catch((e) => this.logger.warn(`notifikasi foto makam: ${e.message}`));
    return photo;
  }

  /** Edit caption/kind/order/primary. Setting primary unsets the others (single primary per burial). */
  async updatePhoto(actor: Actor, photoId: string, patch: { caption?: string | null; kind?: string; sortOrder?: number; isPrimary?: boolean }) {
    const photo = await this.prisma.burialPhoto.findUnique({ where: { id: photoId }, include: { burial: true } });
    if (!photo) throw new NotFoundException('Foto tidak ditemukan');
    const decision = await this.permissions.can(actor, 'burial.edit', photo.burial.personId);
    if (decision.decision !== 'DIRECT') throw new ForbiddenException('Hanya pengelola dan kerabat terdekat');
    const data: Record<string, unknown> = {};
    if (patch.caption !== undefined) data.caption = patch.caption?.slice(0, 200) ?? null;
    if (patch.kind) {
      if (!BURIAL_PHOTO_KINDS.includes(patch.kind as never)) throw new BadRequestException('Jenis foto tidak dikenal');
      data.kind = patch.kind;
    }
    if (patch.sortOrder !== undefined) {
      if (!Number.isInteger(patch.sortOrder) || patch.sortOrder < 0 || patch.sortOrder > 999) throw new BadRequestException('Urutan tidak sah');
      data.sortOrder = patch.sortOrder;
    }
    if (!Object.keys(data).length && patch.isPrimary === undefined) throw new BadRequestException('Tidak ada perubahan');
    return this.prisma.$transaction(async (tx) => {
      if (patch.isPrimary) {
        await tx.burialPhoto.updateMany({ where: { burialId: photo.burialId, isPrimary: true }, data: { isPrimary: false } });
        data.isPrimary = true;
      } else if (patch.isPrimary === false && photo.isPrimary) {
        throw new BadRequestException('Foto utama tidak dapat dilepas — pilih foto lain sebagai utama');
      }
      const updated = await tx.burialPhoto.update({ where: { id: photoId }, data: data as never });
      await tx.burialRevision.create({
        data: { burialId: photo.burialId, actorId: actor.userId, fields: {}, note: `Foto diubah${patch.isPrimary ? ' — dijadikan utama' : ''}` },
      });
      return updated;
    });
  }

  /** Remove a photo. When the primary goes away, the oldest remaining photo takes over. */
  async removePhoto(actor: Actor, photoId: string) {
    const photo = await this.prisma.burialPhoto.findUnique({ where: { id: photoId }, include: { burial: true } });
    if (!photo) throw new NotFoundException('Foto tidak ditemukan');
    const decision = await this.permissions.can(actor, 'burial.edit', photo.burial.personId);
    if (decision.decision !== 'DIRECT') throw new ForbiddenException('Hanya pengelola dan kerabat terdekat');
    await this.prisma.$transaction(async (tx) => {
      await tx.burialPhoto.delete({ where: { id: photoId } });
      if (photo.isPrimary) {
        const next = await tx.burialPhoto.findFirst({ where: { burialId: photo.burialId }, orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] });
        if (next) await tx.burialPhoto.update({ where: { id: next.id }, data: { isPrimary: true } });
      }
      await tx.burialRevision.create({
        data: { burialId: photo.burialId, actorId: actor.userId, fields: {}, note: 'Foto dihapus' },
      });
    });
    return { removed: true, url: photo.url };
  }
  // ─── PS-07 — kode QR publik ─────────────────────────────────

  /** Activate or regenerate the public QR code. The retired code becomes an alias forever. */
  async regenerateCode(actor: Actor, personId: string) {
    await this.personOrThrow(personId);
    const qr = await this.permissions.can(actor, 'burial.qr', personId);
    if (qr.decision !== 'DIRECT') throw new ForbiddenException(qr.reason);
    const burial = await this.prisma.burial.findUnique({ where: { personId } });
    if (!burial) throw new BadRequestException('Catat data makam dulu sebelum membuat QR');

    return this.prisma.$transaction(async (tx) => {
      // Kode tidak pernah dipakai ulang: cek burials aktif + alias pensiun.
      let code = '';
      for (let attempt = 0; attempt < 20; attempt++) {
        const candidate = generateCode((n) => randomInt(n));
        const clash = await tx.burial.findUnique({ where: { publicCode: candidate }, select: { id: true } });
        const alias = await tx.burialCodeAlias.findUnique({ where: { code: candidate } });
        if (!clash && !alias) { code = candidate; break; }
      }
      if (!code) throw new ConflictException('Gagal membuat kode unik — coba lagi');

      if (burial.publicCode) {
        await tx.burialCodeAlias.upsert({
          where: { code: burial.publicCode },
          create: { code: burial.publicCode, burialId: burial.id },
          update: {},
        });
      }
      const updated = await tx.burial.update({ where: { id: burial.id }, data: { publicCode: code } });
      await tx.burialRevision.create({
        data: { burialId: burial.id, actorId: actor.userId, fields: {}, note: burial.publicCode ? 'Kode QR diganti — kode lama pensiun' : 'Kode QR diaktifkan' },
      });
      return { code, previousRetired: !!burial.publicCode, publicCode: updated.publicCode };
    });
  }

  /** Deactivate the QR (lost/stolen plaque). The code retires into aliases and never returns. */
  async deactivateCode(actor: Actor, personId: string) {
    await this.personOrThrow(personId);
    const qr = await this.permissions.can(actor, 'burial.qr', personId);
    if (qr.decision !== 'DIRECT') throw new ForbiddenException(qr.reason);
    const burial = await this.prisma.burial.findUnique({ where: { personId } });
    if (!burial?.publicCode) throw new BadRequestException('QR tidak sedang aktif');
    await this.prisma.$transaction(async (tx) => {
      await tx.burialCodeAlias.upsert({
        where: { code: burial.publicCode! },
        create: { code: burial.publicCode!, burialId: burial.id },
        update: {},
      });
      await tx.burial.update({ where: { id: burial.id }, data: { publicCode: null } });
      await tx.burialRevision.create({
        data: { burialId: burial.id, actorId: actor.userId, fields: {}, note: 'Kode QR dinonaktifkan' },
      });
    });
    return { deactivated: true };
  }

  /** Keluarga mencatat bahwa QR fisik sudah terpasang di makam. */
  async markQrInstalled(actor: Actor, personId: string) {
    await this.personOrThrow(personId);
    const qr = await this.permissions.can(actor, 'burial.qr', personId);
    if (qr.decision !== 'DIRECT') throw new ForbiddenException(qr.reason);
    const burial = await this.prisma.burial.findUnique({ where: { personId } });
    if (!burial?.publicCode) throw new BadRequestException('Aktifkan kode QR dulu');
    await this.prisma.burial.update({ where: { id: burial.id }, data: { qrInstalledAt: new Date() } });
    await this.prisma.burialRevision.create({
      data: { burialId: burial.id, actorId: actor.userId, fields: {}, note: 'QR fisik tercatat terpasang di makam' },
    });
    return { installedAt: new Date() };
  }

  // ─── PS-09 — data halaman publik ────────────────────────────

  /**
   * Public memorial data for a QR code. GET publik tidak menulis apa pun.
   * Tiga kemungkinan: kode aktif → data (lokasi mengikuti visibilitas);
   * kode pensiun → retired (plakat lama tidak pernah menunjuk orang lain);
   * selain itu → null (halaman menampilkan pesan netral tanpa nama).
   */
  async publicMemorial(code: string) {
    const burial = await this.prisma.burial.findUnique({
      where: { publicCode: code },
      include: { photos: { orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] } },
    });
    if (!burial) {
      const alias = await this.prisma.burialCodeAlias.findUnique({ where: { code } });
      return alias ? { status: 'retired' as const } : { status: 'missing' as const };
    }
    const person = await this.prisma.person.findUnique({
      where: { id: burial.personId },
      select: {
        id: true, displayName: true, sex: true, photo: true, vitalStatus: true, mergedIntoId: true,
        birthDate: true, birthDatePrecision: true, deathDate: true, deathDatePrecision: true,
      },
    });
    // Orang hidup / tombstone: pesan netral tanpa nama (aturan halaman).
    if (!person || person.mergedIntoId || person.vitalStatus !== 'DECEASED') return { status: 'missing' as const };

    // Nasab bin/binti dari ayah di graf (bisa dimatikan keluarga).
    let nasab: string | null = null;
    if (burial.showNasab) {
      const fatherRel = await this.prisma.parentage.findFirst({
        where: { childId: person.id, kind: { in: ['BIOLOGICAL', 'ADOPTIVE'] }, status: { notIn: ['REJECTED', 'RETRACTED'] }, parent: { sex: 'MALE' } },
        include: { parent: { select: { displayName: true } } },
      });
      if (fatherRel) nasab = `${person.sex === 'MALE' ? 'bin' : 'binti'} ${fatherRel.parent.displayName}`;
    }

    // Tautan keluarga publik bila ada unit tunggalnya.
    const unit = await this.prisma.familyUnit.findFirst({
      where: { singlePersonId: person.id },
      select: { slug: true },
    });

    const publicLocation = burial.locationVisibility === 'PUBLIC';
    return {
      status: 'active' as const,
      allowIndexing: burial.allowIndexing,
      person: {
        displayName: person.displayName,
        photo: person.photo,
        birthDate: person.birthDate,
        birthDatePrecision: person.birthDatePrecision,
        deathDate: person.deathDate,
        deathDatePrecision: person.deathDatePrecision,
      },
      nasab,
      burial: {
        placeKind: burial.placeKind,
        cemeteryName: burial.cemeteryName,
        region: burial.region,
        block: burial.block,
        plotRow: burial.plotRow,
        plotNumber: burial.plotNumber,
        burialDate: burial.burialDate,
        burialDatePrecision: burial.burialDatePrecision,
        showHijri: burial.showHijri,
        epitaph: burial.epitaph,
        prayerPreset: burial.prayerPreset,
        directions: publicLocation ? burial.directions : null,
        latitude: publicLocation && burial.latitude != null ? Number(burial.latitude) : null,
        longitude: publicLocation && burial.longitude != null ? Number(burial.longitude) : null,
        locationHidden: !publicLocation && (burial.latitude != null || burial.directions != null),
      },
      photos: burial.photos.map((p) => ({ url: p.url, kind: p.kind, caption: p.caption, isPrimary: p.isPrimary })),
      familySlug: unit?.slug ?? null,
    };
  }

  /** Laporan "QR salah tempel" — diteruskan ke pengelola, QR tidak langsung nonaktif. */
  async reportMisplaced(code: string, note: string | undefined, reporterUserId: string | null) {
    const burial = await this.prisma.burial.findUnique({ where: { publicCode: code } });
    if (!burial) throw new NotFoundException('Kode tidak ditemukan');
    const person = await this.prisma.person.findUnique({ where: { id: burial.personId }, select: { displayName: true } });
    const stewards = await this.prisma.personSteward.findMany({ where: { personId: burial.personId }, select: { userId: true } });
    const msg = `Laporan QR salah tempel untuk "${person?.displayName}" (kode ${code})${note ? `: ${note.slice(0, 300)}` : ''}`;
    for (const s of stewards) {
      if (reporterUserId && s.userId === reporterUserId) continue;
      await this.notifications.create({
        userId: s.userId, type: 'SYSTEM' as never,
        title: 'Laporan QR salah tempel', message: msg,
        data: { kind: 'BURIAL_QR_REPORT', code },
      }).catch(() => undefined);
    }
    await this.prisma.burialRevision.create({
      data: { burialId: burial.id, actorId: reporterUserId ?? burial.createdById, fields: {}, note: `Laporan QR salah tempel diterima${note ? `: ${note.slice(0, 200)}` : ''}` },
    });
    return { received: true };
  }

}
