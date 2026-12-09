// 2026-12-09 (bot service part 2; owner: "more random"): each bot's own settings, the same every session (from its
// account), each inside its range of the behaviour; and the session's mood, which shifts its breaks and how social it is.
import { keyHash } from './persona';
import type { Behaviour, Range } from './settings';

export interface Traits {
  /** HP % it drinks at; below which it backs off from two or more monsters. */
  potionAt: number;
  backOffAt: number;
  /** The share of its attacks that are plain hits. */
  plainHits: number;
  /** How many monsters it gathers for an area skill. */
  gather: number;
  /** Hops a minute while running (0: never). */
  hopsPerMin: number;
  breaksPerHour: number;
  /** Odds of an emote after a level-up or a big kill. */
  social: number;
  /** Stops a minute on a walk. */
  pausesPerMin: number;
}

export type Mood = Behaviour['moods'][number];

/** From 0 to 1, fixed for `key` and `name`. */
function unit(key: string, name: string): number {
  return (keyHash(`${key}:${name}`) % 10_007) / 10_006;
}

function within(key: string, name: string, [lo, hi]: Range): number {
  return lo + unit(key, name) * (hi - lo);
}

/** The bot's own traits (`key`: its account). */
export function traitsOf(key: string, b: Behaviour): Traits {
  const { hunt, traits } = b;
  return {
    potionAt: within(key, 'potionAt', hunt.potionAt),
    backOffAt: within(key, 'backOffAt', hunt.backOffAt),
    plainHits: within(key, 'plainHits', hunt.plainHits),
    gather: Math.round(within(key, 'gather', hunt.gather)),
    hopsPerMin: unit(key, 'hopper') < traits.hopper ? within(key, 'hopsPerMin', traits.hopsPerMin) : 0,
    breaksPerHour: within(key, 'breaksPerHour', traits.breaksPerHour),
    social: within(key, 'social', traits.social),
    pausesPerMin: within(key, 'pausesPerMin', traits.pausesPerMin),
  };
}

/** A session's mood, by weight. */
export function moodOf(b: Behaviour, random: () => number): Mood {
  const total = b.moods.reduce((sum, m) => sum + m.weight, 0);
  let at = random() * total;
  for (const m of b.moods) {
    at -= m.weight;
    if (at < 0) return m;
  }
  return b.moods[b.moods.length - 1]!;
}

/** The traits in `mood`: breaks and social scaled (social stays odds, at most 1). */
export function withMood(t: Traits, mood: Mood): Traits {
  return { ...t, breaksPerHour: t.breaksPerHour * mood.breaks, social: Math.min(1, t.social * mood.social) };
}
