// The panel's Quiz tab (2026-11-28, Quiz Event): the settings (slots, rewards, bots), the questions and their
// categories, the history of events, and "mail the waiting rewards now". Reads need no request id; every change is
// audited like the Codes view's. Without the quiz (no SQL, no admin section) every action answers 503 `off`.

import type { ChoiceIndex, Choices } from '../../quiz/quizTypes';
import { validateSettings } from '../../quiz/quizTypes';
import type { HttpAnswer } from '../../signUpHandler';
import type { ActionHandler, AdminDeps } from '../adminServer';
import { runAudited } from '../audit';
import { intField, invalid, okReply, pageField, reply, textField } from './fields';

export const QUIZ_PER_PAGE = 25;
const MAX_ID = 2_147_483_647;

const off = (): HttpAnswer => reply(503, { error: 'off', message: 'Quiz is off on this server.' });

type Quiz = NonNullable<AdminDeps['quiz']>;
const withQuiz = (handler: (body: Record<string, unknown>, ctx: Parameters<ActionHandler>[1], deps: AdminDeps, quiz: Quiz) => Promise<HttpAnswer>): ActionHandler =>
  async (body, ctx, deps) => (deps.quiz === undefined ? off() : handler(body, ctx, deps, deps.quiz));

const isGiven = (v: unknown): boolean => v !== undefined && v !== null && v !== '';

const get = withQuiz(async (_body, _ctx, deps, quiz) => {
  const settings = await quiz.store.settings();
  const names = new Map(deps.catalog.map((i) => [i.id, i.name]));
  return reply(200, { settings, itemNames: Object.fromEntries(settings.reward.map((r) => [r.itemId, names.get(r.itemId) ?? null])) });
});

const save = withQuiz(async (body, ctx, deps, quiz) => {
  const checked = validateSettings(body.settings);
  if ('error' in checked) return invalid(checked.field, checked.error);
  for (const r of checked.reward) {
    const item = deps.catalog.find((i) => i.id === r.itemId);
    if (item === undefined && deps.catalog.length > 0) return invalid('reward', `Item ${r.itemId} is not in the item list: pick each item from the search.`);
    if (item !== undefined && r.count > item.packMax) return invalid('reward', `${item.name} stacks to ${item.packMax}: one stack holds at most that many.`);
  }
  const before = await quiz.store.settings();
  return runAudited(deps, ctx, { action: 'quiz.save', before }, async () => {
    await quiz.store.saveSettings(checked);
    return { answer: okReply(), result: 'ok', after: checked };
  });
});

const categories = withQuiz(async (_body, _ctx, _deps, quiz) => reply(200, { rows: await quiz.store.categories() }));

const saveCategory = withQuiz(async (body, ctx, deps, quiz) => {
  const id = body.id === undefined ? undefined : intField(body, 'id', 1, MAX_ID);
  if (body.id !== undefined && id === undefined) return invalid('id');
  const name = textField(body, 'name', 60);
  if (name === undefined) return invalid('name', 'A category name is 1 to 60 characters.');
  if (typeof body.enabled !== 'boolean') return invalid('enabled');
  const enabled = body.enabled;
  return runAudited(deps, ctx, { action: 'quiz.saveCategory', before: { id: id ?? null, name, enabled } }, async () => {
    const made = await quiz.store.saveCategory({ ...(id === undefined ? {} : { id }), name, enabled });
    return { answer: okReply({ id: made }), result: 'ok', after: { id: made } };
  });
});

const questions = withQuiz(async (body, _ctx, _deps, quiz) => {
  const page = pageField(body);
  if (page === undefined) return invalid('page');
  const categoryId = isGiven(body.categoryId) ? intField(body, 'categoryId', 1, MAX_ID) : undefined;
  if (isGiven(body.categoryId) && categoryId === undefined) return invalid('categoryId');
  let search: string | undefined;
  if (isGiven(body.search)) {
    search = textField(body, 'search', 100);
    if (search === undefined) return invalid('search', 'The search is up to 100 characters.');
  }
  if (body.showDeleted !== undefined && typeof body.showDeleted !== 'boolean') return invalid('showDeleted');
  const result = await quiz.store.questions({
    page, perPage: QUIZ_PER_PAGE, ...(categoryId === undefined ? {} : { categoryId }), ...(search === undefined ? {} : { search }),
    showDeleted: body.showDeleted === true,
  });
  return reply(200, { ...result, page, perPage: QUIZ_PER_PAGE });
});

const saveQuestion = withQuiz(async (body, ctx, deps, quiz) => {
  const id = body.id === undefined ? undefined : intField(body, 'id', 1, MAX_ID);
  if (body.id !== undefined && id === undefined) return invalid('id');
  const categoryId = intField(body, 'categoryId', 1, MAX_ID);
  if (categoryId === undefined) return invalid('categoryId', 'Pick a category.');
  const text = textField(body, 'text', 200);
  if (text === undefined) return invalid('text', 'The question is 1 to 200 characters.');
  const raw = body.choices;
  if (!Array.isArray(raw) || raw.length !== 4) return invalid('choices', 'A question has 4 choices.');
  const choices: string[] = [];
  for (const c of raw as unknown[]) {
    const t = typeof c === 'string' ? c.trim() : '';
    if (t === '' || t.length > 60) return invalid('choices', 'Each choice is 1 to 60 characters.');
    choices.push(t);
  }
  if (new Set(choices.map((c) => c.toLowerCase())).size !== 4) return invalid('choices', 'The 4 choices must all be different.');
  const right = intField(body, 'right', 0, 3);
  if (right === undefined) return invalid('right', 'Pick the right answer, A to D.');
  const explanation = textField(body, 'explanation', 300);
  if (explanation === undefined) return invalid('explanation', 'The explanation is 1 to 300 characters.');
  if (typeof body.enabled !== 'boolean') return invalid('enabled');
  const q = { categoryId, text, choices: choices as Choices, right: right as ChoiceIndex, explanation, enabled: body.enabled };
  return runAudited(deps, ctx, { action: 'quiz.saveQuestion', before: { id: id ?? null, ...q } }, async () => {
    const made = await quiz.store.saveQuestion({ ...(id === undefined ? {} : { id }), ...q });
    if (made === 'duplicate') {
      return { answer: invalid('text', 'That question is already there.'), result: 'refused', after: { refused: 'duplicate' } };
    }
    return { answer: okReply({ id: made }), result: 'ok', after: { id: made } };
  });
});

const deleteQuestion = withQuiz(async (body, ctx, deps, quiz) => {
  const id = intField(body, 'id', 1, MAX_ID);
  if (id === undefined) return invalid('id');
  return runAudited(deps, ctx, { action: 'quiz.deleteQuestion', before: { id } }, async () => {
    const done = await quiz.store.deleteQuestion(id);
    return { answer: okReply({ result: done }), result: 'ok', after: { id, result: done } };
  });
});

const events = withQuiz(async (body, _ctx, _deps, quiz) => {
  const page = pageField(body);
  if (page === undefined) return invalid('page');
  return reply(200, { ...(await quiz.store.events(page, QUIZ_PER_PAGE)), page, perPage: QUIZ_PER_PAGE });
});

const retryRewards = withQuiz(async (_body, ctx, deps, quiz) =>
  runAudited(deps, ctx, { action: 'quiz.retryRewards', before: {} }, async () => {
    const sent = await quiz.runRewards();
    return { answer: okReply({ sent: sent ?? 0, busy: sent === undefined }), result: 'ok', after: { sent: sent ?? null } };
  }));

export const QUIZ_ACTIONS = {
  'quiz.get': get,
  'quiz.save': save,
  'quiz.categories': categories,
  'quiz.saveCategory': saveCategory,
  'quiz.questions': questions,
  'quiz.saveQuestion': saveQuestion,
  'quiz.deleteQuestion': deleteQuestion,
  'quiz.events': events,
  'quiz.retryRewards': retryRewards,
} satisfies Record<string, ActionHandler>;
