import { describe, expect, it } from 'vitest';
import { pickQuestions } from '../src/quiz/quizPick';
import { endText } from '../src/quiz/quizTexts';
import { DEFAULT_QUIZ_SETTINGS, publicOf, validateSettings } from '../src/quiz/quizTypes';
import type { ChoiceIndex, Choices, PoolQuestion } from '../src/quiz/quizTypes';

// A small seeded random (mulberry32) so the runs repeat.
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Ids above `notRecentUpTo` count as recently used.
function pool(total: number, notRecentUpTo = total): PoolQuestion[] {
  const out: PoolQuestion[] = [];
  for (let i = 1; i <= total; i++) {
    out.push({
      id: i, categoryId: 1, text: `Question ${i}`,
      choices: [`a${i}`, `b${i}`, `c${i}`, `d${i}`] as Choices,
      right: (i % 4) as ChoiceIndex, explanation: `Because ${i}`, recent: i > notRecentUpTo,
    });
  }
  return out;
}

describe('pickQuestions', () => {
  it('returns null when the pool is too small', () => {
    expect(pickQuestions(pool(9), 10, seeded(1))).toBeNull();
  });

  it('picks distinct questions with positions 1..count', () => {
    const picked = pickQuestions(pool(30), 10, seeded(2))!;
    expect(picked).toHaveLength(10);
    expect(new Set(picked.map((q) => q.questionId)).size).toBe(10);
    expect(picked.map((q) => q.position)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });

  it('takes only non-recent questions when there are enough', () => {
    const picked = pickQuestions(pool(32, 12), 10, seeded(3))!; // ids 1-12 not recent, 13-32 recent
    expect(picked.every((q) => q.questionId <= 12)).toBe(true);
  });

  it('fills with recent ones when non-recent run short', () => {
    const picked = pickQuestions(pool(30, 4), 10, seeded(4))!;
    const ids = picked.map((q) => q.questionId);
    for (const id of [1, 2, 3, 4]) expect(ids).toContain(id);
    expect(ids.filter((id) => id > 4)).toHaveLength(6);
    expect(new Set(ids).size).toBe(10);
  });

  it('keeps the right answer on the right text and uses every shown index', () => {
    const source = pool(30);
    const byId = new Map(source.map((q) => [q.id, q]));
    const seen = new Set<number>();
    for (let seed = 1; seed <= 200; seed++) {
      for (const q of pickQuestions(source, 10, seeded(seed))!) {
        const orig = byId.get(q.questionId)!;
        expect(q.choices[q.right]).toBe(orig.choices[orig.right]);
        expect([...q.choices].sort()).toEqual([...orig.choices].sort());
        expect(q.text).toBe(orig.text);
        expect(q.explanation).toBe(orig.explanation);
        seen.add(q.right);
      }
    }
    expect([...seen].sort()).toEqual([0, 1, 2, 3]);
  });
});

describe('quiz texts and types', () => {
  it('words the three end texts as the owner did', () => {
    expect(endText(0)).toBe('📢 [FLYFF QUIZ EVENT] The event has ended! Unfortunately, there are 0 winners this round. Better luck next time, Madrigalians!');
    expect(endText(1)).toBe('🏆 [FLYFF QUIZ EVENT] Congratulations! We have 1 winner who successfully completed all 10 questions! See you at the next Quiz Event!');
    expect(endText(5)).toBe('🏆 [FLYFF QUIZ EVENT] The event has officially ended! Congratulations to our 5 winners who successfully answered all 10 questions! Thank you for participating!');
  });

  it('drops the answer from a public question', () => {
    const q = pickQuestions(pool(10), 1, seeded(5))![0];
    expect(Object.keys(publicOf(q)).sort()).toEqual(['choices', 'position', 'text']);
  });

  it('accepts the defaults and rejects out-of-range settings', () => {
    expect(validateSettings(DEFAULT_QUIZ_SETTINGS)).toEqual(DEFAULT_QUIZ_SETTINGS);
    const bad = (patch: object) => validateSettings({ ...DEFAULT_QUIZ_SETTINGS, ...patch });
    expect(bad({ questionSec: 4 })).toMatchObject({ field: 'questionSec' });
    expect(bad({ botsMin: 9 })).toMatchObject({ field: 'botsMin' });
    expect(bad({ botDelayMaxMs: 10_000 })).toMatchObject({ field: 'botDelayMaxMs' });
    // the slowest bot must answer in time: at most the question time minus the 1 s tick and the 500 ms grace (F6)
    expect(bad({ botDelayMaxMs: 8500 })).toMatchObject({ botDelayMaxMs: 8500 });
    expect(bad({ botDelayMaxMs: 8501 })).toEqual({ field: 'botDelayMaxMs', error: 'botDelayMaxMs must be at most the question time minus 1.5 s (8500).' });
    expect(bad({ questionSec: 5 })).toMatchObject({ field: 'botDelayMaxMs' }); // the default 7000 is over 3500
    expect(bad({ questionSec: 5, botDelayMaxMs: 3500 })).toMatchObject({ questionSec: 5, botDelayMaxMs: 3500 });
    expect(bad({ slots: [] })).toMatchObject({ field: 'slots' });
    const s = DEFAULT_QUIZ_SETTINGS.slots;
    expect(bad({ slots: [s[0], { ...s[1], time: '07:00' }] })).toMatchObject({ field: 'slots' });
    expect(bad({ slots: [{ ...s[0], time: '24:00' }] })).toMatchObject({ field: 'slots' });
    expect(bad({ reward: [{ itemId: 0, count: 1 }] })).toMatchObject({ field: 'reward' });
    expect(validateSettings(null)).toMatchObject({ field: 'settings' });
  });
});
