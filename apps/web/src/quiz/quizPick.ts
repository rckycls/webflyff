// Quiz Event: picking the questions for one event (spec "Question picking").

import type { Choices, ChoiceIndex, EventQuestion, PoolQuestion } from './quizTypes';

/** Fisher-Yates shuffle of a copy, using the given random (0 <= r < 1). */
function shuffle<T>(items: readonly T[], random: () => number): T[] {
  const a = items.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.min(i, Math.floor(random() * (i + 1)));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * `count` questions: those not used lately first (random order), then lately used ones at random. Never one id twice.
 * Each question's 4 choices are shuffled and `right` points at the right one's shown place. Null when the pool is
 * smaller than `count`.
 */
export function pickQuestions(pool: PoolQuestion[], count: number, random: () => number): EventQuestion[] | null {
  if (pool.length < count) return null;
  const seen = new Set<number>();
  const unique = pool.filter((q) => (seen.has(q.id) ? false : (seen.add(q.id), true)));
  if (unique.length < count) return null;
  const fresh = shuffle(unique.filter((q) => !q.recent), random);
  const used = shuffle(unique.filter((q) => q.recent), random);
  return fresh.concat(used).slice(0, count).map((q, i) => {
    const order = shuffle([0, 1, 2, 3], random);
    return {
      position: i + 1,
      questionId: q.id,
      text: q.text,
      choices: order.map((o) => q.choices[o]) as Choices,
      right: order.indexOf(q.right) as ChoiceIndex,
      explanation: q.explanation,
    };
  });
}
