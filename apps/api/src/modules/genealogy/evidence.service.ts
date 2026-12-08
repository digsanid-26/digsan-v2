/**
 * F5-09 — evidence backing claims and disputes. Files go to public/uploads/evidence
 * (same multer pattern as advertising); visibility rules are pure in evidence.util.
 */
import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../common/database/prisma.service';
import { PermissionService } from './permission.service';
import { GenealogyService } from './genealogy.service';
import { evidenceInputError, evidenceVisible, type EvidenceViewer } from './evidence.util';

const ADMIN = ['admin', 'super_admin'];
type Actor = { userId: string; roles: string[] };

@Injectable()
export class EvidenceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly permissions: PermissionService,
    private readonly genealogy: GenealogyService,
  ) {}

  /** The person whose authority governs this target (its "anchor"). */
  private async anchorPerson(targetType: string, targetId: string): Promise<string> {
    if (targetType === 'PERSON') return targetId;
    if (targetType === 'DISPUTE') {
      const d = await this.prisma.personDispute.findUnique({ where: { id: targetId }, select: { personId: true } });
      if (!d) throw new NotFoundException('Sengketa tidak ditemukan');
      return d.personId;
    }
    if (targetType === 'PARENTAGE') {
      const p = await this.prisma.parentage.findUnique({ where: { id: targetId }, select: { childId: true } });
      if (!p) throw new NotFoundException('Hubungan tidak ditemukan');
      return p.childId;
    }
    const u = await this.prisma.union.findUnique({ where: { id: targetId }, select: { partnerAId: true } });
    if (!u) throw new NotFoundException('Ikatan tidak ditemukan');
    return u.partnerAId;
  }

  private async viewerOf(actor: Actor, personId: string): Promise<EvidenceViewer> {
    const isAdmin = actor.roles.some((r) => ADMIN.includes(r));
    const approvers = await this.permissions.approvers([personId]);
    const scope = await this.genealogy.scopeOf(actor.userId);
    return { userId: actor.userId, isAdmin, isSteward: isAdmin || approvers.includes(actor.userId), isFamily: scope.has(personId) };
  }

  /** Attach evidence. DIRECT authority over the anchor person required (same bar as name variants). */
  async add(actor: Actor, input: { targetType: string; targetId: string; kind: string; fileUrl?: string | null; note?: string | null; visibility?: string }) {
    const err = evidenceInputError(input);
    if (err) throw new BadRequestException(err);
    const personId = await this.anchorPerson(input.targetType, input.targetId);
    const verdict = await this.permissions.can(actor, 'person.edit', personId);
    if (verdict.decision !== 'DIRECT') {
      throw new ForbiddenException(verdict.decision === 'PROPOSAL' ? 'Bukti untuk orang ini memerlukan persetujuan pengelolanya' : verdict.reason);
    }
    return this.prisma.evidence.create({
      data: {
        targetType: input.targetType, targetId: input.targetId, kind: input.kind,
        fileUrl: input.fileUrl ?? null, note: input.note?.trim() || null,
        visibility: input.visibility ?? 'PRIVATE', uploadedById: actor.userId,
      },
    });
  }

  /** Evidence on a target, filtered to what the viewer may see (never leak existence). */
  async list(actor: Actor, targetType: string, targetId: string) {
    const personId = await this.anchorPerson(targetType, targetId);
    const viewer = await this.viewerOf(actor, personId);
    const rows = await this.prisma.evidence.findMany({
      where: { targetType, targetId },
      orderBy: { createdAt: 'asc' },
      include: { uploadedBy: { select: { name: true } } },
    });
    return rows
      .filter((r) => evidenceVisible(r, viewer))
      .map(({ uploadedBy, ...r }) => ({ ...r, uploaderName: uploadedBy.name }));
  }

  /** Remove: the uploader themselves, or DIRECT authority over the anchor person. */
  async remove(actor: Actor, id: string) {
    const row = await this.prisma.evidence.findUnique({ where: { id } });
    if (!row) throw new NotFoundException('Bukti tidak ditemukan');
    if (row.uploadedById !== actor.userId && !actor.roles.some((r) => ADMIN.includes(r))) {
      const personId = await this.anchorPerson(row.targetType, row.targetId);
      const verdict = await this.permissions.can(actor, 'person.edit', personId);
      if (verdict.decision !== 'DIRECT') throw new ForbiddenException('Hanya pengunggah atau pengelola yang dapat menghapus bukti');
    }
    await this.prisma.evidence.delete({ where: { id } });
    return { removed: true };
  }
}
