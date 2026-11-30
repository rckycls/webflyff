// Quiz Event (2026-11-28): the panel's Quiz tab actions, on a memory admin store.

import { expect, it } from 'vitest';
import { QUIZ_ACTIONS } from '../src/admin/actions/quiz';
import { isReadAction } from '../src/admin/adminServer';
import type { AdminQuestion, AdminQuizEvent, QuizAdminStore, QuizCategory } from '../src/quiz/quizStore';
import { DEFAULT_QUIZ_SETTINGS } from '../src/quiz/quizTypes';
import type { QuizSettings } from '../src/quiz/quizTypes';
import { testContext, testDeps } from './support/adminDeps';

class MemoryAdminQuiz implements QuizAdminStore {
  current: QuizSettings = structuredClone(DEFAULT_QUIZ_SETTINGS);
  cats: QuizCategory[] = [{ id: 1, key: 'general', name: 'General', enabled: true, questions: 0 }];
  qs: AdminQuestion[] = [];
  used = new Set<number>();
  evs: AdminQuizEvent[] = [];
  async settings() { return structuredClone(this.current); }
  async saveSettings(s: QuizSettings) { this.current = structuredClone(s); }
  async categories() { return this.cats; }
  async saveCategory(c: { id?: number; name: string; enabled: boolean }) {
    const id = c.id ?? this.cats.length + 1;
    this.cats = [...this.cats.filter((x) => x.id !== id), { id, key: c.name.toLowerCase(), name: c.name, enabled: c.enabled, questions: 0 }];
    return id;
  }
  async questions(q: { page: number; perPage: number; categoryId?: number; search?: string; showDeleted?: boolean }) {
    const rows = this.qs.filter((r) => (q.showDeleted === true || !r.deleted) && (q.categoryId === undefined || r.categoryId === q.categoryId)
      && (q.search === undefined || r.text.includes(q.search)));
    return { rows: rows.slice((q.page - 1) * q.perPage, q.page * q.perPage), total: rows.length };
  }
  async saveQuestion(q: Omit<AdminQuestion, 'id' | 'deleted' | 'uses' | 'lastUsedAt'> & { id?: number }) {
    if (this.qs.some((r) => r.text === q.text && r.id !== q.id)) return 'duplicate' as const;
    const id = q.id ?? this.qs.length + 1;
    this.qs = [...this.qs.filter((r) => r.id !== id), { ...q, id, deleted: false, uses: 0, lastUsedAt: null }];
    return id;
  }
  async deleteQuestion(id: number) {
    if (this.used.has(id)) { this.qs = this.qs.map((r) => (r.id === id ? { ...r, deleted: true } : r)); return 'hidden' as const; }
    this.qs = this.qs.filter((r) => r.id !== id);
    return 'deleted' as const;
  }
  async events(page: number, perPage: number) { return { rows: this.evs.slice((page - 1) * perPage, page * perPage), total: this.evs.length }; }
}

function setUp(withQuiz = true) {
  const store = new MemoryAdminQuiz();
  let sent: number | undefined = 2;
  const deps = testDeps({
    actions: QUIZ_ACTIONS,
    catalog: [
      { id: 10270, name: 'Perin', packMax: 9999, upgradable: false }, { id: 10218, name: 'A', packMax: 99, upgradable: false },
      { id: 10207, name: 'B', packMax: 99, upgradable: false }, { id: 10208, name: 'C', packMax: 99, upgradable: false },
      { id: 20283, name: 'OSF Premium Gacha Box', packMax: 99, upgradable: false },
    ] as never,
  });
  if (withQuiz) deps.quiz = { store, runRewards: async () => sent };
  return { deps, store, ctx: testContext(deps), setSent: (n: number | undefined) => { sent = n; } };
}
type S = ReturnType<typeof setUp>;
const act = async (name: keyof typeof QUIZ_ACTIONS, body: Record<string, unknown>, s: S): Promise<{ status: number; body: any }> => QUIZ_ACTIONS[name](body, s.ctx, s.deps);
const question = (over: Record<string, unknown> = {}) => ({
  categoryId: 1, text: 'What is two plus two?', choices: ['3', '4', '5', '6'], right: 1, explanation: 'Basic sums.', enabled: true, ...over,
});

it('answers 503 off for every action without the quiz', async () => {
  const s = setUp(false);
  for (const name of Object.keys(QUIZ_ACTIONS) as Array<keyof typeof QUIZ_ACTIONS>) {
    const answer = await act(name, {}, s);
    expect(answer).toMatchObject({ status: 503, body: { error: 'off', message: 'Quiz is off on this server.' } });
  }
});

it('reads need no request id; the rest are writes', () => {
  for (const name of ['quiz.get', 'quiz.categories', 'quiz.questions', 'quiz.events']) expect(isReadAction(name)).toBe(true);
  for (const name of ['quiz.save', 'quiz.saveCategory', 'quiz.saveQuestion', 'quiz.deleteQuestion', 'quiz.retryRewards']) expect(isReadAction(name)).toBe(false);
});

it('gives the settings with the reward items named, and saves a changed one with an audit row', async () => {
  const s = setUp();
  const got = await act('quiz.get', {}, s);
  expect(got.body.settings.slots).toHaveLength(3);
  // 2026-11-30: the reward is 5 OSF Premium Gacha Boxes
  expect(got.body.settings.reward).toEqual([{ itemId: 20283, count: 5 }]);
  expect(got.body.itemNames).toEqual({ 20283: 'OSF Premium Gacha Box' });
  const next = { ...got.body.settings, questionsPerEvent: 12, botChance: 40 };
  expect(await act('quiz.save', { settings: next }, s)).toMatchObject({ status: 200, body: { ok: true } });
  expect(s.store.current).toMatchObject({ questionsPerEvent: 12, botChance: 40 });
  expect(s.deps.store.log.at(-1)).toMatchObject({ action: 'quiz.save', result: 'ok' });
});

it('names the field of a bad setting and saves nothing', async () => {
  const s = setUp();
  const bad = await act('quiz.save', { settings: { ...DEFAULT_QUIZ_SETTINGS, botsMin: 9, botsMax: 3 } }, s);
  expect(bad).toMatchObject({ status: 400, body: { error: 'invalid', field: 'botsMin' } });
  expect(s.store.current.botsMin).toBe(DEFAULT_QUIZ_SETTINGS.botsMin);
  const noItem = await act('quiz.save', { settings: { ...DEFAULT_QUIZ_SETTINGS, reward: [{ itemId: 5, count: 1 }] } }, s);
  expect(noItem).toMatchObject({ status: 400, body: { field: 'reward' } });
  const tooMany = await act('quiz.save', { settings: { ...DEFAULT_QUIZ_SETTINGS, reward: [{ itemId: 10218, count: 500 }] } }, s);
  expect(tooMany).toMatchObject({ status: 400, body: { field: 'reward' } });
});

it('makes and lists categories', async () => {
  const s = setUp();
  const made = await act('quiz.saveCategory', { name: 'History', enabled: true }, s);
  expect(made).toMatchObject({ status: 200, body: { ok: true, id: 2 } });
  expect((await act('quiz.categories', {}, s)).body.rows).toHaveLength(2);
  expect(await act('quiz.saveCategory', { name: '', enabled: true }, s)).toMatchObject({ status: 400, body: { field: 'name' } });
});

it('saves a question, refuses a duplicate, and checks every field', async () => {
  const s = setUp();
  expect(await act('quiz.saveQuestion', question(), s)).toMatchObject({ status: 200, body: { ok: true, id: 1 } });
  expect(await act('quiz.saveQuestion', question(), s)).toMatchObject({ status: 400, body: { field: 'text' } });
  expect(s.deps.store.log.at(-1)).toMatchObject({ action: 'quiz.saveQuestion', result: 'refused' });
  const fields: Array<[Record<string, unknown>, string]> = [
    [{ text: '' }, 'text'], [{ text: 'x'.repeat(201) }, 'text'],
    [{ choices: ['a', 'b', 'c'] }, 'choices'], [{ choices: ['a', 'b', 'c', 'c'] }, 'choices'], [{ choices: ['a', 'b', 'c', ''] }, 'choices'],
    [{ choices: ['a', 'b', 'c', 'd'.repeat(61)] }, 'choices'], [{ right: 4 }, 'right'], [{ explanation: '' }, 'explanation'],
    [{ explanation: 'e'.repeat(301) }, 'explanation'], [{ categoryId: 'x' }, 'categoryId'], [{ enabled: 'yes' }, 'enabled'],
  ];
  for (const [over, field] of fields) expect(await act('quiz.saveQuestion', question({ text: 'Another one', ...over }), s)).toMatchObject({ status: 400, body: { field } });
});

it('lists questions with search, category and the deleted ones only on request', async () => {
  const s = setUp();
  await act('quiz.saveQuestion', question(), s);
  await act('quiz.saveQuestion', question({ text: 'Capital of France?', choices: ['Paris', 'Rome', 'Oslo', 'Bern'], right: 0 }), s);
  s.store.used.add(1);
  await act('quiz.deleteQuestion', { id: 1 }, s);
  expect((await act('quiz.questions', {}, s)).body).toMatchObject({ total: 1, perPage: 25 });
  expect((await act('quiz.questions', { showDeleted: true }, s)).body.total).toBe(2);
  expect((await act('quiz.questions', { search: 'France', categoryId: 1 }, s)).body.total).toBe(1);
  expect(await act('quiz.questions', { page: 0 }, s)).toMatchObject({ status: 400 });
});

it('hides a used question and deletes an unused one', async () => {
  const s = setUp();
  await act('quiz.saveQuestion', question(), s);
  await act('quiz.saveQuestion', question({ text: 'Second?' }), s);
  s.store.used.add(1);
  expect((await act('quiz.deleteQuestion', { id: 1 }, s)).body).toMatchObject({ ok: true, result: 'hidden' });
  expect((await act('quiz.deleteQuestion', { id: 2 }, s)).body).toMatchObject({ ok: true, result: 'deleted' });
  expect(s.store.qs).toHaveLength(1);
  expect(s.deps.store.log.at(-1)).toMatchObject({ action: 'quiz.deleteQuestion', result: 'ok' });
});

it('pages the events and retries the reward mails', async () => {
  const s = setUp();
  expect((await act('quiz.events', {}, s)).body).toMatchObject({ rows: [], total: 0, page: 1 });
  expect(await act('quiz.retryRewards', {}, s)).toMatchObject({ status: 200, body: { ok: true, sent: 2, busy: false } });
  s.setSent(undefined);
  expect((await act('quiz.retryRewards', {}, s)).body).toMatchObject({ sent: 0, busy: true });
  expect(s.deps.store.log.at(-1)).toMatchObject({ action: 'quiz.retryRewards', result: 'ok' });
});
