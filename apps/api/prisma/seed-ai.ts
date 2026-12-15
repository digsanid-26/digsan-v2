/**
 * Seed the centralized AI foundation (AI-01..04): provider row, default
 * brand kit, and the first tasks with their initial prompt versions.
 * Idempotent — safe to run repeatedly. Run: npx ts-node prisma/seed-ai.ts
 *
 * Models are placeholders in AiTask.primaryModelSlug until the catalog sync
 * (AI-05) fills AiModel; tasks reference slugs directly so they already work.
 */
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function upsertTask(def: {
  key: string;
  label: string;
  modality: string;
  audience: string;
  primaryModelSlug: string;
  fallbackModels?: string[];
  privacy?: string;
  params?: Record<string, unknown>;
  limits?: Record<string, unknown>;
  prompt: { system: string; user: string; note?: string };
}) {
  const task = await prisma.aiTask.upsert({
    where: { key: def.key },
    update: {
      label: def.label,
      modality: def.modality,
      audience: def.audience,
      primaryModelSlug: def.primaryModelSlug,
      fallbackModels: def.fallbackModels ?? [],
      privacy: def.privacy ?? 'standard',
    },
    create: {
      key: def.key,
      label: def.label,
      modality: def.modality,
      audience: def.audience,
      primaryModelSlug: def.primaryModelSlug,
      fallbackModels: def.fallbackModels ?? [],
      privacy: def.privacy ?? 'standard',
      params: (def.params ?? undefined) as any,
      limits: (def.limits ?? undefined) as any,
    },
  });

  // First prompt version only — later versions are managed in the admin
  // panel and must never be overwritten by re-running this seed.
  const existing = await prisma.aiPromptVersion.count({ where: { taskId: task.id } });
  if (existing === 0) {
    const v1 = await prisma.aiPromptVersion.create({
      data: {
        taskId: task.id,
        version: 1,
        systemTemplate: def.prompt.system,
        userTemplate: def.prompt.user,
        note: def.prompt.note ?? 'versi awal (seed)',
      },
    });
    await prisma.aiTask.update({ where: { id: task.id }, data: { promptVersionId: v1.id } });
  }
  return task;
}

async function main() {
  await prisma.aiProvider.upsert({
    where: { key: 'openrouter' },
    update: {},
    create: {
      key: 'openrouter',
      baseUrl: 'https://openrouter.ai/api/v1',
      keyEnvAdmin: 'OPENROUTER_API_KEY_ADMIN',
      keyEnvMember: 'OPENROUTER_API_KEY_MEMBER',
    },
  });

  await prisma.aiBrandKit.upsert({
    where: { key: 'default' },
    update: {},
    create: {
      key: 'default',
      tone: 'hangat, kekeluargaan, sopan; Bahasa Indonesia baku tetapi tidak kaku',
      palette: { primary: '#1e3a5f', accent: '#d4a943' },
      avoidWords: ['tambang', 'cuan', 'dijamin untung', 'pasti profit'],
      taglines: ['Merajut silsilah, menguatkan keluarga'],
    },
  });

  await upsertTask({
    key: 'ads.banner.image',
    label: 'Gambar banner iklan',
    modality: 'image',
    audience: 'admin',
    primaryModelSlug: 'google/gemini-2.5-flash-image',
    params: { aspect_ratio: '1:1' },
    prompt: {
      system: '',
      user: 'Generate an advertisement banner image. {{prompt}} Return only the image.',
      note: 'kompatibel dengan Ads Builder yang sudah ada',
    },
  });

  await upsertTask({
    key: 'cms.article.draft',
    label: 'Draf artikel CMS',
    modality: 'text',
    audience: 'admin',
    primaryModelSlug: 'google/gemini-2.5-flash',
    fallbackModels: ['openai/gpt-4o-mini'],
    params: { temperature: 0.7 },
    prompt: {
      system:
        'Kamu penulis konten untuk Digsan, platform silsilah dan ekosistem keluarga Indonesia. ' +
        'Nada bahasa: {{brand.tone}}. Hindari kata/frasa: {{brand.avoidWords}}. ' +
        'Tulis dalam Bahasa Indonesia. Jangan pernah mengarang angka, tanggal, atau nama orang.',
      user: 'Tulis draf artikel berjudul "{{judul}}".\n\nArahan: {{arahan}}\n\nFormat keluaran: judul, lalu ringkasan 2 kalimat, lalu isi artikel dalam beberapa paragraf.',
    },
  });

  await upsertTask({
    key: 'member.bio.write',
    label: 'Bantu tulis bio anggota',
    modality: 'text',
    audience: 'member',
    primaryModelSlug: 'google/gemini-2.5-flash',
    fallbackModels: ['openai/gpt-4o-mini'],
    privacy: 'zdr',
    limits: { perMinute: 2, perDayPerUser: 20 },
    params: { temperature: 0.7, max_tokens: 600 },
    prompt: {
      system:
        'Kamu membantu anggota menulis bio profilnya sendiri. Nada: {{brand.tone}}. ' +
        'Tulis orang pertama, jujur, tanpa mengarang prestasi atau gelar. Maksimal 120 kata.',
      user: 'Tuliskan bio untuk: {{tentang}}',
    },
  });

  const counts = {
    providers: await prisma.aiProvider.count(),
    tasks: await prisma.aiTask.count(),
    prompts: await prisma.aiPromptVersion.count(),
  };
  console.log('seed-ai selesai:', JSON.stringify(counts));
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
