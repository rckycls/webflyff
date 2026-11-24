import { describe, expect, it } from 'vitest';
import { fightsPlain, keyHash, typeLine, typingStyle } from '../src/persona';

const keys = Array.from({ length: 120 }, (_, i) => `bot${String(i + 1).padStart(3, '0')}`);

describe('a bot\'s own habits (owner 2026-11-24: hunters and chats that do not all look alike)', () => {
  it('keyHash is the same for a key every time, and spreads keys', () => {
    expect(keyHash('bot001')).toBe(keyHash('bot001'));
    expect(new Set(keys.map((k) => keyHash(k) % 10)).size).toBeGreaterThan(6);
  });

  it('some hunters fight with Auto Play\'s plain attacks only, the rest with their skills too: about 4 in 10, each for good', () => {
    const plain = keys.filter(fightsPlain).length;
    expect(plain).toBeGreaterThanOrEqual(36);
    expect(plain).toBeLessThanOrEqual(60);
    expect(keys.map(fightsPlain)).toEqual(keys.map(fightsPlain));
  });

  it('a typing style each: a third start with a capital, endings of their own', () => {
    const styles = keys.map(typingStyle);
    const capital = styles.filter((s) => s.capital).length;
    expect(capital).toBeGreaterThanOrEqual(25);
    expect(capital).toBeLessThanOrEqual(55);
    expect(new Set(styles.map((s) => s.mark)).size).toBeGreaterThanOrEqual(5);
    expect(typingStyle('bot007')).toEqual(typingStyle('bot007'));
  });

  it('types a line its way: maybe a capital first letter and an ending, never a capital anywhere else', () => {
    const line = 'selling stones cheap here';
    for (const key of keys) {
      for (const r of [0, 0.3, 0.6, 0.99]) {
        const out = typeLine(line, typingStyle(key), () => r);
        expect(out.slice(1, line.length)).toBe(line.slice(1));
        expect(out[0]!.toLowerCase()).toBe('s');
        expect(out.slice(line.length)).toMatch(/^(|!|!!|!!!|\.\.\.|~| :\)| xD| haha)$/);
      }
    }
  });

  it('capitalises only a first small letter, keeps an ending a line has, and stays within 100 characters', () => {
    const capital = { capital: true, mark: '!!', markChance: 1 };
    expect(typeLine('lf party here', capital, () => 0)).toBe('Lf party here!!');
    expect(typeLine('S> stones 10k ea', capital, () => 0)).toBe('S> stones 10k ea!!');
    expect(typeLine('may tao ba dito?', capital, () => 0)).toBe('May tao ba dito?');
    expect(typeLine('Buying>>>> scrolls', { capital: false, mark: '!', markChance: 1 }, () => 0)).toBe('Buying>>>> scrolls!');
    expect(typeLine('a'.repeat(99), capital, () => 0)).toHaveLength(99);
    expect(typeLine('plain line', { capital: false, mark: '!', markChance: 0.5 }, () => 0.9)).toBe('plain line');
  });
});
