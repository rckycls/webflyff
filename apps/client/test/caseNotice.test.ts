// @vitest-environment jsdom
// custom (owner 2026-12-19): a Mythical or Legendary case prize is told to everyone and highlighted, like a dungeon's S clear:
// a line in the chat in its tier's design and the box in the middle of the screen.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { chatLine, toneOf } from '../src/world/hud/chatRules';
import { ClearBanner, CLEAR_BANNER_MS } from '../src/world/hud/clearBanner';
import { MessageLines } from '../src/world/hud/messages';
import { caseNoticeText, parseCaseNotice, parseClearNotice } from '../src/world/hud/clearNotice';

describe('case win notice', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('reads the World\'s text and words it', () => {
    const notice = parseCaseNotice('!CSE|legendary|Ann|20766|1|0|Black Case');
    expect(notice).toEqual({ tier: 'legendary', player: 'Ann', itemId: 20766, count: 1, upgrade: 0, caseName: 'Black Case' });
    expect(caseNoticeText(notice!, 'Black Sword')).toBe('\u2605 LEGENDARY \u2605 Ann won Black Sword from the Black Case');
    // a case's name may hold a "|": it is the last field
    expect(caseNoticeText(parseCaseNotice('!CSE|mythical|Bo|20761|3|9|A|B')!, 'Gauntlet'))
      .toBe('\u25C6 MYTHICAL \u25C6 Bo won Gauntlet +9 x3 from the A|B');
  });

  it('leaves any other system notice alone', () => {
    expect(parseCaseNotice('Server restart in 5 minutes')).toBeNull();
    expect(parseCaseNotice('!CSE|rare|Ann|20766|1|0|Black Case')).toBeNull();
    expect(parseCaseNotice('!CSE|legendary||20766|1|0|Black Case')).toBeNull();
    expect(parseCaseNotice('!CSE|legendary|Ann|x|1|0|Black Case')).toBeNull();
    expect(parseCaseNotice('!CSE|legendary|Ann|20766|1|0')).toBeNull();
    expect(parseClearNotice('!CSE|legendary|Ann|20766|1|0|Black Case')).toBeNull();
  });

  it('has a chat design of its own for each tier', () => {
    expect(toneOf('mythical')).toBe('mythical');
    expect(toneOf('legendary')).toBe('legendary');
    const mythical = chatLine({ kind: 'highlight', text: 'x', tone: 'mythical' }, 'Me');
    const legendary = chatLine({ kind: 'highlight', text: 'x', tone: 'legendary' }, 'Me');
    expect(mythical.tone).toBe('mythical');
    expect(mythical.color).not.toBe(legendary.color);
  });

  it('marks a highlighted line on the screen with its tier, a plain one not', () => {
    const lines = new MessageLines();
    lines.add('You got Black Sword (Legendary).', 0xffffc83d, 'legendary');
    lines.add('plain', 0xffffffff);
    expect([...lines.element.children].map((line) => (line as HTMLElement).dataset.tone)).toEqual(['legendary', undefined]);
  });

  it('shows in the box, a clear at the same moment waiting its turn', () => {
    const banner = new ClearBanner();
    banner.showCase(parseCaseNotice('!CSE|legendary|Ann|20766|1|0|Black Case')!, 'Black Sword');
    banner.show(parseClearNotice('!GRD|SSS|Cy|Dark Ivillis|Hard|754')!);
    const text = (name: string) => banner.element.querySelector(`.hud-clear-banner-${name}`)?.textContent;
    expect(banner.element.dataset.grade).toBe('legendary');
    expect([text('names'), text('grade'), text('item'), text('place')]).toEqual(['Ann', 'LEGENDARY', 'Black Sword', 'Black Case']);
    expect(banner.element.querySelector('.hud-clear-banner-line')?.textContent).toBe('Ann won LEGENDARY Black Sword from the Black Case');
    vi.advanceTimersByTime(CLEAR_BANNER_MS);
    expect(banner.element.dataset.grade).toBe('sss');
    banner.dispose();
  });
});
