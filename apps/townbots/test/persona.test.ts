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
    const styles = keys.map((k) => typingStyle(k));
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

  describe('typing styles per language', () => {
    const base = { capital: false, mark: '', markChance: 0 };
    const line = 'hello there my friend';

    it('no lang or vi: same style and same output as before for a fixed random', () => {
      for (const key of keys) {
        expect(typingStyle(key, undefined)).toEqual(typingStyle(key));
        expect(typingStyle(key, 'vi')).toEqual(typingStyle(key));
      }
      expect(Object.keys(typingStyle('bot007')).sort()).toEqual(['capital', 'mark', 'markChance']);
      const calls: number[] = [];
      typeLine(line, typingStyle('bot007', 'vi'), () => (calls.push(0), 0.1));
      expect(calls.length).toBeLessThanOrEqual(1);
    });

    it('th lines get 555 sometimes and stretch', () => {
      const style = typingStyle('bot001', 'th');
      expect(style.lower).toBe(true);
      expect(style.laugh === '555' || style.laugh === '5555+').toBe(true);
      const laughing = typeLine('mai pen rai', { ...base, lower: true, laugh: '555', laughChance: 1 }, () => 0);
      expect(laughing.endsWith(' 555')).toBe(true);
      const stretched = typeLine('ok na ja', { ...base, lower: true, stretch: true, laughChance: 0 }, () => 0);
      expect(stretched).toMatch(/^ok na jaa{2,}$/);
      const plain = typeLine('ok na ja', { ...base, lower: true, stretch: true, laughChance: 0 }, () => 0.99);
      expect(plain).toBe('ok na ja');
      const seen = new Set<string>();
      for (const key of keys) seen.add(typingStyle(key, 'th').laugh ?? '');
      expect(seen.has('555') && seen.has('5555+')).toBe(true);
    });

    it('pt lower case and kkkk', () => {
      const style = typingStyle('bot002', 'pt');
      expect(style.lower).toBe(true);
      expect(style.laugh).toBe('kkkk');
      expect(style.capital).toBe(false);
      const out = typeLine('Vamos CACAR Aqui', { ...base, lower: true, laugh: 'kkkk', laughChance: 1 }, () => 0);
      expect(out).toBe('vamos cacar aqui kkkk');
    });

    it('en sometimes ALL CAPS', () => {
      const style = typingStyle('bot003', 'en');
      expect(style.lower).toBe(true);
      expect(style.caps).toBeGreaterThan(0);
      expect(typeLine('lets go guys', { ...base, lower: true, caps: 0.5 }, () => 0)).toBe('LETS GO GUYS');
      expect(typeLine('lets go guys', { ...base, lower: true, caps: 0.5 }, () => 0.9)).toBe('lets go guys');
      expect(style.laugh).toBe('lmao');
    });

    it('never longer than 100, always windows-1252 safe', () => {
      for (const lang of ['th', 'pt', 'en'] as const) {
        for (const key of keys) {
          const style = typingStyle(key, lang);
          for (const r of [0, 0.01, 0.3, 0.6, 0.99]) {
            for (const len of [1, 20, 90, 95, 99, 100]) {
              const out = typeLine('a'.repeat(len), style, () => r);
              expect(out.length).toBeLessThanOrEqual(100);
              expect(/^[\x20-\x7e]*$/.test(out)).toBe(true);
            }
          }
        }
      }
    });
  });
});
