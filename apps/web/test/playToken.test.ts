// custom (owner bug 2026-12-27): the game tab's own pass for Auto Play's hours (vip/playToken.ts).
import { expect, it } from 'vitest';
import { PLAY_TOKEN_MS, PlayTokens } from '../src/vip/playToken';

const SECRET = 'a-test-secret-of-at-least-32-characters';

it('reads back the account it was made for, until it runs out', () => {
  let now = 1_000_000;
  const tokens = new PlayTokens(SECRET, () => now);
  const token = tokens.issue('Tester1');
  expect(tokens.read(token)).toBe('Tester1');
  now += PLAY_TOKEN_MS - 1;
  expect(tokens.read(token)).toBe('Tester1');
  now += 1;
  expect(tokens.read(token)).toBeUndefined();
});

it('lives through a restart of the service (the same secret), not a change of the secret', () => {
  const token = new PlayTokens(SECRET, () => 5).issue('tester1');
  expect(new PlayTokens(SECRET, () => 6).read(token)).toBe('tester1');
  expect(new PlayTokens(`${SECRET}!`, () => 6).read(token)).toBeUndefined();
});

it('refuses a changed account, a changed time, and anything that is not a token', () => {
  const tokens = new PlayTokens(SECRET, () => 5);
  const [account, until, mark] = tokens.issue('tester1').split('.') as [string, string, string];
  const other = Buffer.from('tester2', 'utf8').toString('base64url');
  expect(tokens.read(`${other}.${until}.${mark}`)).toBeUndefined();
  expect(tokens.read(`${account}.zzzzzzzzzz.${mark}`)).toBeUndefined();
  expect(tokens.read(`${account}.${until}`)).toBeUndefined();
  expect(tokens.read(`${account}.${until}.`)).toBeUndefined();
  expect(tokens.read('')).toBeUndefined();
  expect(tokens.read('x'.repeat(5000))).toBeUndefined();
});
