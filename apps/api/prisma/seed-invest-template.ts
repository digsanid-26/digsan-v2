/**
 * INV-10 — one-time seed (NOT a migration): create the `template` investment
 * page whose structure mirrors docs/investor/*.md. Narrative sections carry
 * the documents' markdown so an admin starts from real content; variable-driven
 * sections (stats/projection/useOfFunds/calculator) ship empty — they render
 * "—" until the admin fills the Variables tab.
 *
 * Idempotent: does nothing if the slug already exists.
 *
 * Usage (from apps/api):
 *   npx ts-node prisma/seed-invest-template.ts [slug]
 */
import * as fs from 'fs';
import * as path from 'path';

const envCandidates = [
  path.resolve(__dirname, '..', '.env'),
  path.resolve(__dirname, '..', '..', '..', '.env'),
  path.resolve(process.cwd(), '.env'),
];
for (const envPath of envCandidates) {
  if (fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, 'utf8').split('\n')) {
      const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/);
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
    break;
  }
}

import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();

const SLUG = process.argv[2] || 'template';
const DOCS_DIR = path.resolve(__dirname, '..', '..', '..', 'docs', 'investor');

const KNOWN_VARS: [string, string][] = [
  ['investmentAmount', 'money'],
  ['preMoneyValuation', 'money'],
  ['futureValuationY5', 'money'],
  ['usersY1', 'number'], ['usersY2', 'number'], ['usersY3', 'number'], ['usersY4', 'number'], ['usersY5', 'number'],
  ['conversionRate', 'percent'],
  ['premiumPrice', 'money'],
  ['clanShare', 'percent'],
  ['clanPrice', 'money'],
  ['adImpressionsPerUser', 'number'],
  ['cpmRate', 'money'],
  ['useOfFunds.product', 'percent'],
  ['useOfFunds.marketing', 'percent'],
  ['useOfFunds.operations', 'percent'],
  ['useOfFunds.reserve', 'percent'],
];

const FILE_TITLES: Record<string, string> = {
  '01-pitch-deck.md': 'Ringkasan Eksekutif',
  '02-business-plan.md': 'Rencana Bisnis',
  '03-financial-projections.md': 'Proyeksi Keuangan',
  '04-market-analysis.md': 'Analisis Pasar',
  '05-go-to-market.md': 'Strategi Go-to-Market',
  '06-product-overview.md': 'Gambaran Produk',
  '07-team.md': 'Tim',
  '08-risk-analysis.md': 'Analisis Risiko',
  '09-investment-proposal.md': 'Penawaran Investasi',
  '10-faq.md': 'Pertanyaan Umum',
};

/** Strip markdown tables — the safe renderer has no table support; pipe rows
    become bullet lines so no information is lost. */
function tablesToBullets(md: string): string {
  return md
    .split('\n')
    .filter((line) => !/^\s*\|[\s:-]+\|/.test(line)) // drop |---|---| separators
    .map((line) => {
      if (!/^\s*\|.*\|\s*$/.test(line)) return line;
      const cells = line.split('|').map((c) => c.trim()).filter(Boolean);
      return cells.length ? `- ${cells.join(' — ')}` : '';
    })
    .join('\n');
}

async function main() {
  const existing = await prisma.investPage.findUnique({ where: { slug: SLUG } });
  if (existing) {
    console.log(`Halaman "${SLUG}" sudah ada (id ${existing.id}) — tidak ada yang diubah.`);
    return;
  }

  const sections: { type: string; sortOrder: number; hidden: boolean; config: object }[] = [];
  let order = 0;

  sections.push({
    type: 'hero', sortOrder: order++, hidden: false,
    config: { headline: 'Digsan — Platform Keluarga Indonesia', subheadline: 'Dokumen penawaran investasi — rahasia, khusus penerima.' },
  });

  const files = fs.existsSync(DOCS_DIR) ? fs.readdirSync(DOCS_DIR).filter((f) => /^\d+-.*\.md$/.test(f)).sort() : [];
  for (const file of files) {
    const raw = fs.readFileSync(path.join(DOCS_DIR, file), 'utf8');
    sections.push({
      type: 'narrative', sortOrder: order++, hidden: false,
      config: { title: FILE_TITLES[file] ?? file.replace(/^\d+-/, '').replace(/\.md$/, ''), body: tablesToBullets(raw) },
    });
    // After the financial projections doc, insert the computed sections.
    if (file.startsWith('03')) {
      sections.push({ type: 'stats', sortOrder: order++, hidden: false, config: { title: 'Iktisar Penawaran' } });
      sections.push({
        type: 'keyvalue', sortOrder: order++, hidden: false,
        config: {
          title: 'Term Sheet',
          rows: [
            { label: 'Besar investasi', key: 'investmentAmount', value: '' },
            { label: 'Valuasi pre-money', key: 'preMoneyValuation', value: '' },
            { label: 'Instrumen', key: '', value: 'Saham biasa / SAFE — sesuai kesepakatan' },
          ],
        },
      });
      sections.push({ type: 'projection', sortOrder: order++, hidden: false, config: { title: 'Proyeksi 5 Tahun' } });
      sections.push({ type: 'useOfFunds', sortOrder: order++, hidden: false, config: { title: 'Penggunaan Dana' } });
      sections.push({ type: 'calculator', sortOrder: order++, hidden: false, config: { title: 'Kalkulator Investasi' } });
    }
  }

  sections.push({ type: 'contact', sortOrder: order++, hidden: false, config: { title: 'Tertarik?', body: 'Hubungi tim Digsan untuk membahas penawaran ini lebih lanjut.', email: 'invest@digsan.id', buttonLabel: 'Hubungi Kami' } });

  let admin = await prisma.user.findFirst({
    where: { userRoles: { some: { role: { name: { in: ['admin', 'super_admin'] } } } } },
    select: { id: true },
  });
  if (!admin) {
    admin = await prisma.user.findFirst({ select: { id: true } });
    if (!admin) throw new Error('Database belum punya user sama sekali.');
    console.log('PERINGATAN: tidak ada admin — createdBy memakai user pertama yang ada.');
  }

  const page = await prisma.investPage.create({
    data: {
      slug: SLUG,
      title: 'Template Penawaran Investasi',
      status: 'DRAFT',
      createdById: admin.id,
      sections: { create: sections },
      variables: { create: KNOWN_VARS.map(([key, kind]) => ({ key, kind, value: '' })) },
    },
  });

  console.log(`Template dibuat: id=${page.id} slug=/${SLUG} — ${sections.length} section, ${KNOWN_VARS.length} variabel kosong.`);
  console.log('Buka /admin/invest untuk mengisi variabel, lalu terbitkan dan gandakan per investor.');
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
