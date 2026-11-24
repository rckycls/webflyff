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
}

const MARKS = ['', '!', '!!', '!!!', '...', '~', ' :)', ' xD', ' haha'] as const;
/** A chat line is at most this long (the settings check the written lines to it). */
const MAX_LINE = 100;

export function typingStyle(key: string): TypingStyle {
  const h = keyHash(`${key}:type`);
  return { capital: h % 3 === 0, mark: MARKS[(h >>> 4) % MARKS.length]!, markChance: 0.3 + ((h >>> 12) % 6) / 10 };
}

/**
 * `line` typed the bot's way: its first letter a capital when the style has one (only a small letter there; nothing
 * else changes case), and its ending after a line that ends in a letter or a digit, `markChance` of the time, when the
 * line stays within 100 characters. A line that ends with its own ? or ! keeps it as written.
 */
export function typeLine(line: string, style: TypingStyle, random: () => number): string {
  let out = line;
  if (style.capital && /^[a-z]/.test(out)) out = out[0]!.toUpperCase() + out.slice(1);
  if (style.mark !== '' && /[A-Za-z0-9]$/.test(out) && out.length + style.mark.length <= MAX_LINE && random() < style.markChance) out += style.mark;
  return out;
}
