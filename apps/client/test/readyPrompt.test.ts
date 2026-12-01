// @vitest-environment jsdom
// custom (owner 2026-12-01): the ready check's Yes / No prompt (world/dungeon/readyPrompt.ts).

import { afterEach, describe, expect, it, vi } from 'vitest';
import type { UiArt } from '../src/world/hud/art';
import { ReadyPrompt } from '../src/world/dungeon/readyPrompt';
import type { ReadyOpen } from '../src/world/dungeon/readyPrompt';

const art: UiArt = { url: (key) => `/assets/${key}`, sheets: null };
const READY: ReadyOpen = { leaderName: 'Lead', worldId: 245, secondsLeft: 3 };

function make(): { prompt: ReadyPrompt; answers: boolean[] } {
  const answers: boolean[] = [];
  const prompt = new ReadyPrompt(art, (ready) => answers.push(ready), (id) => (id === 245 ? 'Ivillis Dungeon' : `World ${id}`));
  document.body.append(prompt.window.element);
  return { prompt, answers };
}
const button = (p: ReadyPrompt, id: string) => p.window.element.querySelector<HTMLButtonElement>(`[data-control="${id}"]`)!;

afterEach(() => {
  vi.useRealTimers();
  document.body.replaceChildren();
});

describe('ReadyPrompt (custom, owner 2026-12-01)', () => {
  it('asks "<leader> wants to enter <dungeon>. Are you ready?"', () => {
    const { prompt } = make();
    prompt.open(READY);
    expect(prompt.window.isOpen).toBe(true);
    expect(prompt.window.element.textContent).toContain('Lead wants to enter Ivillis Dungeon. Are you ready?');
  });

  it('Yes answers ready, No and the close box answer not ready, each once', () => {
    let m = make();
    m.prompt.open(READY);
    button(m.prompt, 'WIDC_YES').click();
    expect(m.answers).toEqual([true]);
    expect(m.prompt.window.isOpen).toBe(false);
    document.body.replaceChildren();
    m = make();
    m.prompt.open(READY);
    button(m.prompt, 'WIDC_NO').click();
    expect(m.answers).toEqual([false]);
    document.body.replaceChildren();
    m = make();
    m.prompt.open(READY);
    m.prompt.window.close();
    expect(m.answers).toEqual([false]);
  });

  it('at 0 seconds it closes without answering', () => {
    vi.useFakeTimers();
    const { prompt, answers } = make();
    prompt.open(READY);
    vi.advanceTimersByTime(2000);
    expect(prompt.window.isOpen).toBe(true);
    expect(prompt.window.element.textContent).toContain('1 s');
    vi.advanceTimersByTime(1000);
    expect(prompt.window.isOpen).toBe(false);
    expect(answers).toEqual([]);
    vi.advanceTimersByTime(10000);
    expect(answers).toEqual([]);
  });

  it('close() (the World closed the check) answers nothing', () => {
    const { prompt, answers } = make();
    prompt.open(READY);
    prompt.close();
    expect(prompt.window.isOpen).toBe(false);
    expect(answers).toEqual([]);
  });
});
