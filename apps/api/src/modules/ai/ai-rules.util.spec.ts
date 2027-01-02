import { mayRunTask, effectivePrivacy, checkRateLimit, keyEnvForAudience, PolicyTask, PolicyActor } from './ai-policy.util';
import { validateOutput, assertNoInventedNumbers, findInventedNumbers } from './ai-output.util';
import { checkBudget, monthStartUtc } from './ai-budget.util';

const adminTask: PolicyTask = { key: 'cms.article.draft', audience: 'admin', isEnabled: true, privacy: 'standard', minTier: null };
const memberTask: PolicyTask = { key: 'member.photo.restore', audience: 'member', isEnabled: true, privacy: 'zdr', minTier: null };
const admin: PolicyActor = { userId: 'u1', isAdmin: true, tier: null };
const member: PolicyActor = { userId: 'u2', isAdmin: false, tier: 'ANGGOTA' };

describe('ai-policy: mayRunTask', () => {
  it('allows an enabled admin task for an admin', () => {
    expect(mayRunTask(adminTask, admin, { memberAiKilled: false }).ok).toBe(true);
  });
  it('rejects a disabled task', () => {
    const r = mayRunTask({ ...adminTask, isEnabled: false }, admin, { memberAiKilled: false });
    expect(r).toMatchObject({ ok: false, reason: 'TASK_DISABLED' });
  });
  it('rejects non-admins on admin tasks', () => {
    const r = mayRunTask(adminTask, member, { memberAiKilled: false });
    expect(r).toMatchObject({ ok: false, reason: 'ADMIN_ONLY' });
  });
  it('rejects member tasks when the kill switch is on', () => {
    const r = mayRunTask(memberTask, member, { memberAiKilled: true });
    expect(r).toMatchObject({ ok: false, reason: 'GLOBAL_KILL_SWITCH' });
  });
  it('kill switch never affects admin tasks', () => {
    expect(mayRunTask(adminTask, admin, { memberAiKilled: true }).ok).toBe(true);
  });
  it('member kill switch does NOT pause the public chatbox (saklar dipisah)', () => {
    const pub: PolicyTask = { key: 'public.qa.answer', audience: 'public', isEnabled: true, privacy: 'zdr', minTier: null };
    expect(mayRunTask(pub, { userId: null, isAdmin: false, tier: null }, { memberAiKilled: true, publicAiKilled: false }).ok).toBe(true);
  });
  it('public pause blocks the chatbox with its own honest message, without touching member AI', () => {
    const pub: PolicyTask = { key: 'public.qa.answer', audience: 'public', isEnabled: true, privacy: 'zdr', minTier: null };
    const r = mayRunTask(pub, { userId: null, isAdmin: false, tier: null }, { memberAiKilled: false, publicAiKilled: true });
    expect(r).toMatchObject({ ok: false, reason: 'PUBLIC_PAUSED' });
    expect(r.message).not.toMatch(/anggota/);
    expect(mayRunTask(memberTask, member, { memberAiKilled: false, publicAiKilled: true }).ok).toBe(true);
  });
  it('enforces minTier ordering ANGGOTA < AGEN < SUPERAGEN', () => {
    const t = { ...memberTask, minTier: 'AGEN' };
    expect(mayRunTask(t, member, { memberAiKilled: false })).toMatchObject({ ok: false, reason: 'TIER_TOO_LOW' });
    expect(mayRunTask(t, { ...member, tier: 'AGEN' }, { memberAiKilled: false }).ok).toBe(true);
    expect(mayRunTask(t, { ...member, tier: 'SUPERAGEN' }, { memberAiKilled: false }).ok).toBe(true);
  });
});

describe('ai-policy: privacy', () => {
  it('member tasks without zdr never pass (unsafe config)', () => {
    expect(effectivePrivacy({ ...memberTask, privacy: 'standard' })).toBeNull();
  });
  it('member tasks with zdr pass as zdr', () => {
    expect(effectivePrivacy(memberTask)).toBe('zdr');
  });
  it('admin tasks pass their configured privacy', () => {
    expect(effectivePrivacy(adminTask)).toBe('standard');
  });
});

describe('ai-policy: rate limits', () => {
  it('passes with no limits', () => {
    expect(checkRateLimit(null, { lastMinute: 99, today: 99 }).ok).toBe(true);
  });
  it('rejects at the per-minute ceiling', () => {
    const r = checkRateLimit({ perMinute: 3 }, { lastMinute: 3, today: 0 });
    expect(r).toMatchObject({ ok: false, reason: 'RATE_LIMITED' });
  });
  it('rejects at the per-day ceiling', () => {
    const r = checkRateLimit({ perDayPerUser: 10 }, { lastMinute: 0, today: 10 });
    expect(r).toMatchObject({ ok: false, reason: 'RATE_LIMITED' });
  });
  it('passes below the ceilings', () => {
    expect(checkRateLimit({ perMinute: 3, perDayPerUser: 10 }, { lastMinute: 2, today: 9 }).ok).toBe(true);
  });
});

describe('ai-policy: key selection', () => {
  it('member tasks never use the admin key and vice versa', () => {
    expect(keyEnvForAudience('member')).toBe('OPENROUTER_API_KEY_MEMBER');
    expect(keyEnvForAudience('admin')).toBe('OPENROUTER_API_KEY_ADMIN');
  });
});

describe('ai-output: validateOutput', () => {
  const schema = {
    type: 'object',
    required: ['judul', 'isi'],
    properties: {
      judul: { type: 'string' },
      isi: { type: 'string' },
      tag: { type: 'array', items: { type: 'string' } },
      skor: { type: 'number' },
    },
  };
  it('passes a conforming object', () => {
    expect(validateOutput(schema, { judul: 'a', isi: 'b', tag: ['x'], skor: 1.5 }).ok).toBe(true);
  });
  it('rejects missing required fields', () => {
    const r = validateOutput(schema, { judul: 'a' });
    expect(r.ok).toBe(false);
    expect(r.errors.join(' ')).toContain('isi');
  });
  it('rejects wrong types including array items', () => {
    expect(validateOutput(schema, { judul: 'a', isi: 'b', tag: [1] }).ok).toBe(false);
    expect(validateOutput(schema, { judul: 3, isi: 'b' }).ok).toBe(false);
  });
  it('accepts integers for number type', () => {
    expect(validateOutput({ type: 'number' }, 4).ok).toBe(true);
  });
  it('passes when no schema is configured', () => {
    expect(validateOutput(null, 'anything').ok).toBe(true);
  });
});

describe('ai-output: invented numbers in invest tasks', () => {
  it('detects rupiah figures', () => {
    expect(findInventedNumbers('modal Rp 2 miliar dan Rp1.500.000')).toEqual(expect.arrayContaining(['Rp 2 miliar', 'Rp1.500.000']));
  });
  it('detects percent figures both notations', () => {
    const found = findInventedNumbers('margin 15% atau sebesar 20 persen');
    expect(found.length).toBeGreaterThanOrEqual(2);
  });
  it('rejects invest task output containing figures', () => {
    const r = assertNoInventedNumbers('invest.narrative', 'Pendapatan diproyeksikan Rp 9,9 miliar');
    expect(r.ok).toBe(false);
  });
  it('passes invest output without figures', () => {
    expect(assertNoInventedNumbers('invest.narrative', 'Pendapatan tumbuh seiring adopsi keluarga').ok).toBe(true);
  });
  it('never restricts non-invest tasks', () => {
    expect(assertNoInventedNumbers('cms.article.draft', 'Diskon 50% hanya Rp50.000').ok).toBe(true);
  });
});

describe('ai-budget: checkBudget', () => {
  it('no limit configured means ok', () => {
    expect(checkBudget(999, null).status).toBe('ok');
  });
  it('ok below 80%', () => {
    expect(checkBudget(7.9, 10).status).toBe('ok');
  });
  it('warns at 80%', () => {
    const r = checkBudget(8, 10);
    expect(r.status).toBe('warn');
    expect(r.message).toContain('80%');
  });
  it('exhausted at 100%', () => {
    expect(checkBudget(10, 10).status).toBe('exhausted');
    expect(checkBudget(12, 10).status).toBe('exhausted');
  });
  it('monthStartUtc returns first of month UTC', () => {
    const d = monthStartUtc(new Date('2026-06-15T10:00:00Z'));
    expect(d.toISOString()).toBe('2026-06-01T00:00:00.000Z');
  });
});
