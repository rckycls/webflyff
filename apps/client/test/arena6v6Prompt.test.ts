// @vitest-environment jsdom
// custom (owner 2026-12-17): Arena 6v6's popups (world/arena/arenaPrompt.ts): the 15 s accept, the forfeit vote, the
// Return / Leave box after a reconnect, and the Leave question.

import { afterEach, describe, expect, it, vi } from 'vitest';
import type { UiArt } from '../src/world/hud/art';
import { ArenaPrompt } from '../src/world/arena/arenaPrompt';
import type { ArenaPromptKind } from '../src/world/arena/arenaPrompt';

const art: UiArt = { url: (key) => `/assets/${key}`, sheets: null };

function make(): { prompt: ArenaPrompt; answers: Array<[ArenaPromptKind, boolean]> } {
  const answers: Array<[ArenaPromptKind, boolean]> = [];
  const prompt = new ArenaPrompt(art, (kind, yes) => answers.push([kind, yes]));
  document.body.append(prompt.window.element);
  return { prompt, answers };
}
const press = (p: ArenaPrompt, which: 'yes' | 'no') => p.window.element.querySelector<HTMLButtonElement>(`[data-arena="${which}"]`)!.click();
const closeBox = (p: ArenaPrompt) => p.window.close();

afterEach(() => {
  vi.useRealTimers();
  document.body.replaceChildren();
});

describe('ArenaPrompt (custom, owner 2026-12-17)', () => {
  it('accept: Accept and Reject, the lock warned, the seconds counting down', () => {
    vi.useFakeTimers();
    const { prompt, answers } = make();
    prompt.open('accept', 15);
    const text = prompt.window.element.textContent!;
    expect(text).toContain('Accept');
    expect(text).toContain('Reject');
    expect(text).toContain('locks your equipment, skills and pets');
    expect(text).toContain('15 s');
    vi.advanceTimersByTime(3_000);
    expect(prompt.window.element.textContent).toContain('12 s');
    press(prompt, 'yes');
    expect(answers).toEqual([['accept', true]]);
    expect(prompt.isOpen).toBe(false);
  });

  it('accept: Reject and the close box answer no, once each', () => {
    let m = make();
    m.prompt.open('accept', 15);
    press(m.prompt, 'no');
    expect(m.answers).toEqual([['accept', false]]);
    document.body.replaceChildren();
    m = make();
    m.prompt.open('accept', 15);
    closeBox(m.prompt);
    expect(m.answers).toEqual([['accept', false]]);
  });

  it('vote: Forfeit or Stay; no answer when the time runs out (stay)', () => {
    vi.useFakeTimers();
    const { prompt, answers } = make();
    prompt.open('vote', 15);
    expect(prompt.window.element.textContent).toContain('Forfeit');
    expect(prompt.window.element.textContent).toContain('Stay');
    vi.advanceTimersByTime(15_000);
    expect(prompt.isOpen).toBe(false);
    expect(answers).toEqual([]);
    prompt.open('vote', 15);
    press(prompt, 'yes');
    expect(answers).toEqual([['vote', true]]);
  });

  it('return: Return or Leave; closed by the game: no answer', () => {
    const { prompt, answers } = make();
    prompt.open('return', 0);
    press(prompt, 'no');
    expect(answers).toEqual([['return', false]]);
    prompt.open('return', 0);
    prompt.close();
    expect(answers).toEqual([['return', false]]);
  });

  it('review 2026-12-17: the close box or Escape never leaves the match; only Leave does', () => {
    const { prompt, answers } = make();
    expect(prompt.window.frame.escapeCloses).toBe(false);
    prompt.open('return', 0);
    prompt.window.close();
    expect(answers).toEqual([]);
    prompt.open('leave', 0);
    prompt.window.close();
    expect(answers).toEqual([['leave', false]]);
  });

  it('leave: says it counts as a loss', () => {
    const { prompt, answers } = make();
    prompt.open('leave', 0);
    expect(prompt.window.element.textContent).toContain('counts as a loss');
    press(prompt, 'yes');
    expect(answers).toEqual([['leave', true]]);
  });

  it('a new popup replaces the open one without answering it', () => {
    const { prompt, answers } = make();
    prompt.open('accept', 15);
    prompt.open('vote', 15);
    expect(answers).toEqual([]);
    expect(prompt.kind).toBe('vote');
  });

  it('owner 2026-12-25: opened on a layer with no size yet (right after a re-login), it is centred once the layer has one', () => {
    const { prompt, answers } = make();
    const box = prompt.window.element;
    prompt.open('return', 0);
    prompt.frame(); // no width yet: it waits
    Object.defineProperty(document.body, 'clientWidth', { configurable: true, value: 1280 });
    try {
      prompt.frame();
      expect(box.style.left).toBe('496px'); // (1280 - 288) / 2
      // once: where the player then drags it is kept
      box.style.left = '10px';
      prompt.frame();
      expect(box.style.left).toBe('10px');
      // and one opened on a laid-out layer is put there at once, with nothing left for the frames
      prompt.close();
      prompt.open('leave', 0);
      expect(box.style.left).toBe('496px');
      box.style.left = '10px';
      prompt.frame();
      expect(box.style.left).toBe('10px');
    } finally {
      Reflect.deleteProperty(document.body, 'clientWidth');
    }
    expect([prompt.kind, answers]).toEqual(['leave', []]);
  });

  it('owner 2026-12-25: a popup closed before its layer had a size is not opened again by a later frame', () => {
    const { prompt } = make();
    prompt.open('return', 0);
    prompt.close();
    Object.defineProperty(document.body, 'clientWidth', { configurable: true, value: 1280 });
    try {
      prompt.frame();
      expect(prompt.isOpen).toBe(false);
    } finally {
      Reflect.deleteProperty(document.body, 'clientWidth');
    }
  });
});
