// custom (owner 2026-12-23): Arena 6v6's open mic in the browser, with Chromium's own fake microphone (it beeps): a press
// opens it, the sound goes to the World as ARENA_VOICE, a teammate's is played and marks who talks, a press on the
// teammate mutes them, and the end of the match lets the microphone go. arena6v6Match.spec.ts has the screen.
import { expect, test } from '@playwright/test';
import { createWorldScript, newVagrantOwn, writeAddSelf, writeArenaRoster, writeArenaState, writeArenaVoice } from '@flyffweb/testkit';
import { PacketType, decodeWorldPacket } from '@flyffweb/protocol';
import { MADRIGAL, ON_FRAMES, SELF_ID, SELF_PLAYER, SQUARE, enterFlaris, playGateway, self, sentOf } from './worldHarness';

test.setTimeout(100_000);
test.use({
  permissions: ['microphone'],
  launchOptions: async ({ launchOptions }, use) => {
    await use({ ...launchOptions, args: [...(launchOptions.args ?? []), '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  },
});

const ALLY = 9001;
/** The sounds the page sent so far. */
const voicesOf = (gateway: Parameters<typeof sentOf>[0]) => sentOf(gateway, PacketType.ARENA_VOICE)
  .map((s) => (decodeWorldPacket(s.body) as { sound: Uint8Array }).sound);
const LIVE = { phase: 'live' as const, myTeam: 0 as const, score: [0, 0] as [number, number], swapped: false, sincePhaseMs: 0, sinceLiveMs: 0 };

test('the open mic: from a press to the team and back, muted, and let go at the end', async ({ page }, info) => {
  const script = createWorldScript({
    playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE, self: writeAddSelf(SELF_ID, { ...self, player: { ...SELF_PLAYER, own: newVagrantOwn() } }), others: [],
  });
  const gateway = await playGateway(page, script);
  // how many microphones the page holds
  await page.addInitScript(() => {
    const media = navigator.mediaDevices, ask = media.getUserMedia.bind(media);
    const tracks: MediaStreamTrack[] = (window as unknown as { micTracks: MediaStreamTrack[] }).micTracks = [];
    media.getUserMedia = async (want) => { const stream = await ask(want); tracks.push(...stream.getTracks()); return stream; };
  });
  const live = () => page.evaluate(() => (window as unknown as { micTracks: MediaStreamTrack[] }).micTracks.filter((t) => t.readyState === 'live').length);
  await enterFlaris(page);
  const push = (...messages: Parameters<typeof script.later>[0]) => gateway.pushCache(script.later(messages));
  const member = (playerId: number, name: string) => ({ playerId, name, status: 'here' as const, hp: 80, hpMax: 100, kills: 0, deaths: 0 });
  push(writeArenaState(SELF_ID, LIVE), writeArenaRoster(SELF_ID, { members: [member(SELF_PLAYER.playerId, 'Webby'), member(ALLY, 'Ally')] }));
  const mic = page.locator('.arena-team-mic'), ally = page.locator(`.arena-team-row[data-player="${ALLY}"]`), own = page.locator(`.arena-team-row[data-player="${SELF_PLAYER.playerId}"]`);
  await expect(mic).toHaveText('Open mic', ON_FRAMES);
  expect(await live()).toBe(0); // never by itself

  await mic.click();
  await expect(mic).toHaveText('Mic on');
  expect(await live()).toBe(1);
  await expect.poll(() => voicesOf(gateway).length, { timeout: 10_000 }).toBeGreaterThan(5);
  const voices = voicesOf(gateway);
  expect(new Set(voices.map((sound) => sound.byteLength))).toEqual(new Set([483]));
  await expect(own).toHaveAttribute('data-talking', '', { timeout: 10_000 });

  // the same sound from a teammate
  const talk = () => push(...voices.slice(0, 6).map((sound) => writeArenaVoice(SELF_ID, { playerId: ALLY, sound })));
  talk();
  await expect(ally).toHaveAttribute('data-talking', '');
  await page.addStyleTag({ content: '#overlay { visibility: hidden !important; }' }); // the developers' numbers, not in players' builds
  await page.screenshot({ path: info.outputPath('talking.png') });
  await expect(ally).not.toHaveAttribute('data-talking', '', { timeout: 5_000 }); // over with the sound
  await ally.getByRole('button', { name: 'Mute Ally' }).click();
  talk();
  await page.waitForTimeout(300);
  await expect(ally).not.toHaveAttribute('data-talking', '');

  push(writeArenaState(SELF_ID, { ...LIVE, phase: 'none' }));
  await expect(page.locator('.hud-arena-team')).toBeHidden(ON_FRAMES);
  expect(await live()).toBe(0);
  const after = voicesOf(gateway).length;
  await page.waitForTimeout(1_500);
  expect(voicesOf(gateway).length).toBe(after);
  expect((await page.evaluate(() => window.__client!.stats())).errors).toEqual([]);
});
