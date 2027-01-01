import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../common/database/prisma.service';
import { PermissionService } from './permission.service';
import type { Actor } from './permissions.util';
import * as QRCode from 'qrcode';
import PDFDocument = require('pdfkit');

const CM = 28.3465; // titik per cm

/**
 * PS-08 — unduhan QR cetak. Dibuat di server supaya hasil web dan mobile identik.
 * Aturan cetak luar ruang (docs/build-fitur-persemayaman.md §2.3):
 *  - error correction level H (30%) — tetap terbaca walau tergores/berlumut
 *  - quiet zone ≥ 4 modul, gelap di atas terang (tidak pernah dibalik)
 *  - isi QR HANYA URL pendek — bukan data pribadi, bukan id internal
 */
@Injectable()
export class BurialQrService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly permissions: PermissionService,
  ) {}

  private memorialUrl(code: string): string {
    const base = (process.env.PUBLIC_MEMORIAL_BASE ?? 'https://digsan.id/m').replace(/\/$/, '');
    return `${base}/${code}`;
  }

  /** Data yang sama dipakai semua format — diperiksa sekali. */
  private async prepare(actor: Actor, personId: string) {
    const qr = await this.permissions.can(actor, 'burial.qr', personId);
    if (qr.decision !== 'DIRECT') throw new ForbiddenException(qr.reason);
    const burial = await this.prisma.burial.findUnique({ where: { personId } });
    if (!burial?.publicCode) throw new BadRequestException('Aktifkan kode QR dulu (POST burial/code)');
    const person = await this.prisma.person.findUnique({
      where: { id: personId },
      select: { displayName: true, birthDate: true, deathDate: true, vitalStatus: true },
    });
    if (!person || person.vitalStatus !== 'DECEASED') throw new NotFoundException('Orang tidak ditemukan');
    return { burial, person, url: this.memorialUrl(burial.publicCode) };
  }

  async render(actor: Actor, personId: string, format: string, sizeCm: number): Promise<{ mime: string; filename: string; body: Buffer | string }> {
    const { burial, person, url } = await this.prepare(actor, personId);
    const safeName = person.displayName.replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '-').slice(0, 40) || 'qr';
    const years = `${person.birthDate ? person.birthDate.getFullYear() : '????'} – ${person.deathDate ? person.deathDate.getFullYear() : '????'}`;

    if (format === 'svg') {
      const matrix = await QRCode.toString(url, { type: 'svg', errorCorrectionLevel: 'H', margin: 4 });
      // Matriks saja tidak cukup untuk plakat: kode cadangan terbaca mata menyelamatkan
      // ziarah bila QR tergores/berlumut, dan URL pendek memandu pengetikan manual.
      // Keduanya bagian dari ukiran — pembuat plakat boleh menghapusnya bila diminta.
      const inner = matrix.replace('<svg ', '<svg x="2" y="0" width="41" height="41" ');
      const code = burial.publicCode!;
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 45 51" font-family="monospace">${inner}<text x="22.5" y="46" text-anchor="middle" font-size="3.4" font-weight="bold" fill="#000000">${code}</text><text x="22.5" y="49.6" text-anchor="middle" font-size="1.7" fill="#000000">${url}</text></svg>`;
      return { mime: 'image/svg+xml', filename: `qr-${safeName}.svg`, body: svg };
    }

    if (format === 'png') {
      const png = await QRCode.toBuffer(url, { errorCorrectionLevel: 'H', margin: 4, width: 2048 });
      return { mime: 'image/png', filename: `qr-${safeName}.png`, body: png };
    }

    if (format === 'pdf') {
      if (![3, 5, 7].includes(sizeCm)) throw new BadRequestException('Ukuran label: 3, 5, atau 7 cm');
      const png = await QRCode.toBuffer(url, { errorCorrectionLevel: 'H', margin: 4, width: 2048 });
      const body = await this.labelPdf(png, person.displayName, years, burial.publicCode!, sizeCm);
      return { mime: 'application/pdf', filename: `label-qr-${sizeCm}cm-${safeName}.pdf`, body };
    }

    throw new BadRequestException('Format: svg, png, atau pdf');
  }

  /**
   * PS-21 — cetak massal: banyak leluhur dalam satu PDF A4, grid label seragam.
   * Izin diperiksa per orang dengan aturan yang sama seperti unduhan tunggal —
   * satu saja gagal, seluruh batch ditolak dengan penjelasan siapa yang bermasalah
   * (keputusan jujur: lebih baik tidak mencetak diam-diam sebagian daripada
   * membuat pengguna mengira semua ikut tercetak).
   */
  async renderBatch(actor: Actor, personIds: string[], sizeCm: number): Promise<{ mime: string; filename: string; body: Buffer }> {
    if (!Array.isArray(personIds) || personIds.length === 0) throw new BadRequestException('Pilih minimal satu makam');
    if (personIds.length > 40) throw new BadRequestException('Maksimal 40 label per berkas — bagi menjadi beberapa unduhan');
    if (![3, 5, 7].includes(sizeCm)) throw new BadRequestException('Ukuran label: 3, 5, atau 7 cm');
    if (new Set(personIds).size !== personIds.length) throw new BadRequestException('Daftar berisi duplikat');

    const labels: { qrPng: Buffer; name: string; years: string; code: string }[] = [];
    for (const personId of personIds) {
      const { burial, person, url } = await this.prepare(actor, personId);
      const years = `${person.birthDate ? person.birthDate.getFullYear() : '????'} – ${person.deathDate ? person.deathDate.getFullYear() : '????'}`;
      const qrPng = await QRCode.toBuffer(url, { errorCorrectionLevel: 'H', margin: 4, width: 2048 });
      labels.push({ qrPng, name: person.displayName, years, code: burial.publicCode! });
    }

    const body = await this.gridPdf(labels, sizeCm);
    return { mime: 'application/pdf', filename: `label-qr-${sizeCm}cm-${labels.length}-makam.pdf`, body };
  }

  /** Grid A4: label seragam disusun rapat, garis potong per label. */
  private gridPdf(labels: { qrPng: Buffer; name: string; years: string; code: string }[], sizeCm: number): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const A4W = 595.28;
      const A4H = 841.89;
      const side = sizeCm * CM;
      const margin = 0.3 * CM;
      const labelW = side + margin * 2;
      const labelH = side + margin * 2 + 1.6 * CM;
      const cols = Math.floor(A4W / labelW);
      const rows = Math.floor(A4H / labelH);
      const perPage = cols * rows;
      const offX = (A4W - cols * labelW) / 2;
      const offY = (A4H - rows * labelH) / 2;

      const doc = new PDFDocument({ size: 'A4', margin: 0, autoFirstPage: false });
      const chunks: Buffer[] = [];
      doc.on('data', (c: Buffer) => chunks.push(c));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      labels.forEach((l, i) => {
        if (i % perPage === 0) doc.addPage();
        const idx = i % perPage;
        const x = offX + (idx % cols) * labelW;
        const y = offY + Math.floor(idx / cols) * labelH;
        this.drawLabel(doc, x, y, l.qrPng, l.name, l.years, l.code, sizeCm);
      });

      doc.end();
    });
  }

  /** Satu label digambar di posisi (x, y) pada dokumen bersama — dipakai grid dan label tunggal. */
  private drawLabel(doc: InstanceType<typeof PDFDocument>, x: number, y: number, qrPng: Buffer, name: string, years: string, code: string, sizeCm: number) {
    const side = sizeCm * CM;
    const margin = 0.3 * CM;
    const pageW = side + margin * 2;
    const pageH = side + margin * 2 + 1.6 * CM;

    doc.save().translate(x, y);
    doc.save().dash(3, { space: 3 }).lineWidth(0.5).rect(2, 2, pageW - 4, pageH - 4).stroke('#999999').undash().restore();
    doc.image(qrPng, margin, margin, { width: side * 0.92, height: side * 0.92, align: 'center' });

    const textTop = margin + side * 0.92 + 2;
    const fontSize = sizeCm >= 5 ? 9 : 7;
    const smallSize = sizeCm >= 5 ? 6.5 : 5;
    doc.font('Helvetica-Bold').fontSize(fontSize).fillColor('#000000');
    doc.text(name, margin, textTop, { width: side, align: 'center', lineBreak: false, height: fontSize + 2 });
    doc.font('Helvetica').fontSize(smallSize);
    doc.text(years, margin, textTop + fontSize + 2, { width: side, align: 'center', lineBreak: false, height: smallSize + 2 });
    doc.font('Helvetica-Bold').fontSize(smallSize);
    doc.text('Pindai untuk doa & info', margin, textTop + fontSize + smallSize + 5, { width: side, align: 'center', lineBreak: false, height: smallSize + 2 });
    doc.font('Helvetica').fontSize(smallSize - 0.5).fillColor('#333333');
    doc.text(`digsan.id/m/${code}`, margin, textTop + fontSize + smallSize * 2 + 7, { width: side, align: 'center', lineBreak: false, height: smallSize + 2 });
    doc.restore();
  }

  /** Label siap cetak: QR, nama, tahun, ajakan memindai, kode cadangan, garis potong. */
  private labelPdf(qrPng: Buffer, name: string, years: string, code: string, sizeCm: number): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const side = sizeCm * CM;
      const margin = 0.3 * CM;
      const doc = new PDFDocument({ size: [side + margin * 2, side + margin * 2 + 1.6 * CM], margin: 0 });
      const chunks: Buffer[] = [];
      doc.on('data', (c: Buffer) => chunks.push(c));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      this.drawLabel(doc, 0, 0, qrPng, name, years, code, sizeCm);
      doc.end();
    });
  }
}
