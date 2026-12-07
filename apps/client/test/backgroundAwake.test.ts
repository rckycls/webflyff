import { describe, expect, it } from 'vitest';
import { AWAKE_GAIN, AWAKE_HZ, BackgroundAwake, HiddenSpell, LONG_HIDDEN_MS, SEEN_AGAIN_MS, isAndroid } from '../src/world/backgroundAwake';
import type { AwakeContext } from '../src/world/backgroundAwake';

/** A document stand-in whose visibility the test sets. */
function fakeDoc(state: DocumentVisibilityState = 'visible') {
  const listeners = new Set<() => void>();
  const doc = {
    visibilityState: state,
    addEventListener: (_: string, fn: () => void) => { listeners.add(fn); },
    removeEventListener: (_: string, fn: () => void) => { listeners.delete(fn); },
  };
  const set = (next: DocumentVisibilityState) => { doc.visibilityState = next; for (const fn of [...listeners]) fn(); };
  return { doc: doc as unknown as Pick<Document, 'visibilityState' | 'addEventListener' | 'removeEventListener'>, set, listeners };
}

/** An `AudioContext` stand-in that records what was made and asked. */
function fakeContext() {
  const log = { frequency: 0, gain: 0, started: 0, wired: [] as string[], resumes: 0, suspends: 0, closes: 0 };
  const context = {
    state: 'suspended',
    destination: { name: 'destination', connect: () => {} },
    createOscillator: () => {
      const tone = {
        name: 'tone',
        frequency: { value: 440 },
        connect: (next: { name: string }) => { log.wired.push(`tone>${next.name}`); },
        start: () => { log.started++; log.frequency = tone.frequency.value; },
      };
      return tone;
    },
    createGain: () => {
      const gain = {
        name: 'gain',
        gain: { value: 1 },
        connect: (next: { name: string }) => { log.wired.push(`gain>${next.name}`); log.gain = gain.gain.value; },
      };
      return gain;
    },
    resume: async () => { log.resumes++; context.state = 'running'; },
    suspend: async () => { log.suspends++; context.state = 'suspended'; },
    close: async () => { log.closes++; context.state = 'closed'; },
  };
  return { context: context as unknown as AwakeContext, log };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

describe('BackgroundAwake (custom, owner 2026-12-03, two-accounts-sync)', () => {
  it('makes nothing while the page is seen', () => {
    let made = 0;
    const awake = new BackgroundAwake(fakeDoc().doc, () => { made++; return fakeContext().context; });
    expect(made).toBe(0);
    expect(awake.state).toBe('off');
  });

  it('plays the silent tone once the page is hidden', async () => {
    const page = fakeDoc();
    const { context, log } = fakeContext();
    const awake = new BackgroundAwake(page.doc, () => context);
    page.set('hidden');
    await flush();
    expect(log.frequency).toBe(AWAKE_HZ);
    expect(log.gain).toBe(AWAKE_GAIN);
    expect(log.wired).toEqual(['tone>gain', 'gain>destination']);
    expect(log.started).toBe(1);
    expect(awake.state).toBe('running');
  });

  it('starts at once on a page already hidden', async () => {
    const { context } = fakeContext();
    const awake = new BackgroundAwake(fakeDoc('hidden').doc, () => context);
    await flush();
    expect(awake.state).toBe('running');
  });

  it('stops when the page is seen again and plays the same tone when hidden again', async () => {
    const page = fakeDoc();
    let made = 0;
    const { context, log } = fakeContext();
    const awake = new BackgroundAwake(page.doc, () => { made++; return context; });
    page.set('hidden');
    await flush();
    page.set('visible');
    await flush();
    expect(awake.state).toBe('suspended');
    expect(log.suspends).toBe(1);
    page.set('hidden');
    await flush();
    expect(awake.state).toBe('running');
    expect(made).toBe(1);
    expect(log.started).toBe(1);
  });

  it('a browser that cannot make the context changes nothing, and is not asked again', async () => {
    const page = fakeDoc();
    let tries = 0;
    const awake = new BackgroundAwake(page.doc, () => { tries++; throw new Error('NotSupportedError'); });
    page.set('hidden');
    page.set('visible');
    page.set('hidden');
    await flush();
    expect(tries).toBe(1);
    expect(awake.state).toBe('off');
  });

  it('a refused resume (no gesture yet) leaves it stopped, without a failure', async () => {
    const page = fakeDoc();
    const { context } = fakeContext();
    (context as unknown as { resume: () => Promise<void> }).resume = async () => { throw new Error('NotAllowedError'); };
    const awake = new BackgroundAwake(page.doc, () => context);
    page.set('hidden');
    await flush();
    expect(awake.state).toBe('suspended');
  });

  it('dispose closes the context and stops listening', async () => {
    const page = fakeDoc();
    let made = 0;
    const { context, log } = fakeContext();
    const awake = new BackgroundAwake(page.doc, () => { made++; return context; });
    page.set('hidden');
    await flush();
    awake.dispose();
    awake.dispose();
    await flush();
    expect(log.closes).toBe(1);
    expect(page.listeners.size).toBe(0);
    expect(awake.state).toBe('off');
    page.set('visible');
    page.set('hidden');
    expect(made).toBe(1);
  });

  describe('forPage', () => {
    const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0 Mobile/15E148 Safari/604.1';
    const ANDROID = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
    function page(coarse: boolean, withAudio: boolean, userAgent = IPHONE) {
      const view: Record<string, unknown> = {
        matchMedia: (query: string) => ({ matches: query === '(pointer: coarse)' && coarse }),
        navigator: { userAgent },
      };
      if (withAudio) view.AudioContext = class { };
      const { doc } = fakeDoc();
      return Object.assign(doc, { defaultView: view }) as unknown as Document;
    }

    it('is made on a computer with Web Audio', () => {
      const awake = BackgroundAwake.forPage(page(false, true));
      expect(awake).not.toBeNull();
      expect(awake?.state).toBe('off');
    });

    it('is none where the pointer is a finger, on an iPhone or iPad', () => {
      expect(BackgroundAwake.forPage(page(true, true))).toBeNull();
    });

    // 2026-12-07 (mobile-fixes-1207): Chrome on Android freezes a silent hidden page after a minute (StopInBackground),
    // and the alt in the other tab dropped; a page playing sound is not frozen
    it('2026-12-07: is made on an Android phone (Chrome there freezes a silent hidden tab)', () => {
      const awake = BackgroundAwake.forPage(page(true, true, ANDROID));
      expect(awake).not.toBeNull();
      expect(awake?.state).toBe('off');
      expect(BackgroundAwake.forPage(page(true, false, ANDROID))).toBeNull();
    });

    it('2026-12-07: isAndroid reads Client Hints first, else the user agent', () => {
      expect(isAndroid({ userAgent: ANDROID })).toBe(true);
      expect(isAndroid({ userAgent: IPHONE })).toBe(false);
      expect(isAndroid({ userAgent: ANDROID, userAgentData: { platform: 'Windows' } })).toBe(false);
      expect(isAndroid({ userAgent: '', userAgentData: { platform: 'Android' } })).toBe(true);
      expect(isAndroid(undefined)).toBe(false);
    });

    it('is none without Web Audio', () => {
      expect(BackgroundAwake.forPage(page(false, false))).toBeNull();
    });
  });
});

// 2026-12-07 (mobile-fixes-1207): the drop box says a plain loss likely came from a long time in the background
describe('HiddenSpell', () => {
  function clock(start = 1000) {
    let t = start;
    return { now: () => t, pass: (ms: number) => { t += ms; } };
  }

  it('a page seen all along explains nothing', () => {
    const c = clock();
    const spell = new HiddenSpell(c.now, false);
    c.pass(10 * 60_000);
    expect(spell.explainsDrop()).toBe(false);
  });

  it('hidden a minute or more, now or seen again just before, explains the loss', () => {
    const c = clock();
    const spell = new HiddenSpell(c.now, false);
    spell.change(true);
    c.pass(LONG_HIDDEN_MS - 1);
    expect(spell.explainsDrop()).toBe(false);
    c.pass(1);
    expect(spell.explainsDrop()).toBe(true);
    spell.change(true); // a second hidden word keeps the first time
    c.pass(30_000);
    spell.change(false);
    expect(spell.explainsDrop()).toBe(true); // the frozen page hears of its loss as it is seen
    c.pass(SEEN_AGAIN_MS);
    expect(spell.explainsDrop()).toBe(true);
    c.pass(1);
    expect(spell.explainsDrop()).toBe(false); // seen a while: a later loss is not the background's
  });

  it('a short time hidden explains nothing; a page that starts hidden counts from its start', () => {
    const c = clock();
    const spell = new HiddenSpell(c.now, false);
    spell.change(true);
    c.pass(20_000);
    spell.change(false);
    expect(spell.explainsDrop()).toBe(false);
    const hidden = new HiddenSpell(c.now, true);
    c.pass(LONG_HIDDEN_MS);
    expect(hidden.explainsDrop()).toBe(true);
  });
});
