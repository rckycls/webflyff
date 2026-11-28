import type { Lang } from './settings';

// A bot's own habits (2026-11-24, the owner: hunters of a field did the same things, and every chat line was small
// letters with no ! or ?): whether a hunter fights with Auto Play's plain attacks only or with its skills too, and how
// it types (a capital first letter or not, an ending of its own). Each habit comes from the bot's key, so it is the
// same bot after every restart; never random capitals inside a line.

/** A small stable hash of a bot's key (FNV-1a, 32 bits). */
export function keyHash(key: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/** About 4 hunters in 10 fight with Auto Play's plain attacks only (no ready skills; their buffs still). */
export function fightsPlain(key: string): boolean {
  return keyHash(`${key}:fight`) % 10 < 4;
}

/** How a bot types: a capital first letter or not, and the ending it puts after a line now and then. */
export interface TypingStyle {
  capital: boolean;
  /** One of `MARKS`: what it puts after a line that ends in a letter or a digit. */
  mark: string;
  /** How often it puts it (0-1). */
  markChance: number;
  /** A language's habit (th, pt, en, tl): small letters all through the line (2026-11-29: a line written all in capitals stays so). */
  lower?: boolean;
  /** A laugh put after a line now and then, in place of the ending (th 555 / 5555+, pt kkkk, en lmao, tl hahaha / HAHAHA). */
  laugh?: string;
  /** How often it puts the laugh (0-1). */
  laughChance?: number;
  /** th: stretches a last vowel ("jaaa") now and then. */
  stretch?: boolean;
  /** en: the chance of a whole line in capitals (0-1). */
  caps?: number;
}

const MARKS = ['', '!', '!!', '!!!', '...', '~', ' :)', ' xD', ' haha'] as const;
/** A chat line is at most this long (the settings check the written lines to it). */
const MAX_LINE = 100;

/** Endings by language (few question marks and no ! for th and pt: they type small letters, plain). */
const LANG_MARKS: Record<'th' | 'pt' | 'en' | 'tl', readonly string[]> = {
  th: ['', '', '', '~', '...'],
  pt: ['', '', '', '...', '!'],
  en: ['', '', '!', '!!', '...'],
  // 2026-11-29 (owner): Tagalog, typed as PH players type game chat
  tl: ['', '', '!', '...', ' po'],
};
const STRETCH_CHANCE = 0.4;

/** A line the settings wrote all in capitals (a WTS/WTB shout, owner 2026-11-29): it keeps them. */
const ALL_CAPS = /^[^a-z]*[A-Z][^a-z]*$/;

/** `lang` th, pt, en or tl types that language's way; none or vi types the old way. */
export function typingStyle(key: string, lang?: Lang): TypingStyle {
  const h = keyHash(`${key}:type`);
  if (lang === undefined || lang === 'vi') {
    return { capital: h % 3 === 0, mark: MARKS[(h >>> 4) % MARKS.length]!, markChance: 0.3 + ((h >>> 12) % 6) / 10 };
  }
  const marks = LANG_MARKS[lang];
  const base: TypingStyle = { capital: false, mark: marks[(h >>> 4) % marks.length]!, markChance: 0.2 + ((h >>> 12) % 4) / 10, lower: true };
  if (lang === 'th') return { ...base, laugh: (h >>> 16) % 2 === 0 ? '555' : '5555+', laughChance: 0.25, stretch: true };
  if (lang === 'pt') return { ...base, laugh: 'kkkk', laughChance: 0.25 };
  if (lang === 'tl') return { ...base, laugh: (h >>> 16) % 3 === 0 ? 'HAHAHAHA' : 'hahaha', laughChance: 0.25, caps: 0.05 };
  return { ...base, laugh: 'lmao', laughChance: 0.15, caps: 0.1 };
}

/**
 * `line` typed the bot's way: its first letter a capital when the style has one (only a small letter there; nothing
 * else changes case), and its ending after a line that ends in a letter or a digit, `markChance` of the time, when the
 * line stays within 100 characters. A line that ends with its own ? or ! keeps it as written.
 */
export function typeLine(line: string, style: TypingStyle, random: () => number): string {
  let out = line;
  if (style.lower === true && !ALL_CAPS.test(out)) out = out.toLowerCase();
  if (style.caps !== undefined && random() < style.caps) out = out.toUpperCase();
  if (style.stretch === true && /[aeiou]$/i.test(out) && random() < STRETCH_CHANCE) {
    const extra = 2 + Math.floor(random() * 3);
    out += out[out.length - 1]!.repeat(Math.max(0, Math.min(extra, MAX_LINE - out.length)));
  }
  if (style.laugh !== undefined && style.laugh !== '' && out.length + 1 + style.laugh.length <= MAX_LINE && random() < (style.laughChance ?? 0)) {
    return out + ' ' + style.laugh;
  }
  if (style.capital && /^[a-z]/.test(out)) out = out[0]!.toUpperCase() + out.slice(1);
  if (style.mark !== '' && /[A-Za-z0-9]$/.test(out) && out.length + style.mark.length <= MAX_LINE && random() < style.markChance) out += style.mark;
  return out;
}
