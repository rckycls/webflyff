// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { chatLine } from '../src/world/hud/chatRules';
import { ClearBanner, CLEAR_BANNER_MS } from '../src/world/hud/clearBanner';
import { clearNoticeText, parseClearNotice, parsePlatinumNotice, platinumNoticeText } from '../src/world/hud/clearNotice';

// custom (owner 2026-12-17): the World's announcement of a clear with the grade S, SS or SSS
describe('clear notice', () => {
  it('parses the World text and words it', () => {
    const notice = parseClearNotice('!GRD|SSS|Ann,Bo,Cy|Dark Ivillis|Hard|754');
    expect(notice).toEqual({ grade: 'sss', names: ['Ann', 'Bo', 'Cy'], dungeon: 'Dark Ivillis', difficulty: 'Hard', seconds: 754 });
    expect(clearNoticeText(notice!)).toBe('\u2605 SSS \u2605 Ann, Bo and Cy cleared Dark Ivillis (Hard) in 12:34');
  });
  it('words one name, a grade S and no difficulty', () => {
    expect(clearNoticeText(parseClearNotice('!GRD|S|Ann|Frozen Kebaras||65')!)).toBe('\u2605 S \u2605 Ann cleared Frozen Kebaras in 1:05');
  });
  it('leaves any other system notice alone', () => {
    expect(parseClearNotice('Server restart in 5 minutes')).toBeNull();
    expect(parseClearNotice('!GRD|A|Ann|Dark Ivillis|Hard|10')).toBeNull();
    expect(parseClearNotice('!GRD|SS|Ann|Dark Ivillis|Hard')).toBeNull();
    expect(parseClearNotice('!GRD|SS||Dark Ivillis|Hard|10')).toBeNull();
    expect(parseClearNotice('!GRD|SS|Ann|Dark Ivillis|Hard|x')).toBeNull();
  });
  it('is a system line with the grade as its tone', () => {
    const line = chatLine({ kind: 'highlight', text: 'x', tone: 'ss' }, 'Me');
    expect(line.tone).toBe('ss');
    expect(line.text).toBe('x');
  });
  it('shows the names, the dungeon and the grade highlighted, one notice after the other', () => {
    const banner = new ClearBanner();
    const a = parseClearNotice('!GRD|SSS|Ann,Bo|Dark Ivillis|Hard|754')!;
    const b = parseClearNotice('!GRD|S|Cy|Dark Ivillis|Easy|300')!;
    banner.show(a);
    banner.show(b);
    expect(banner.isShown).toBe(true);
    expect(banner.element.dataset.grade).toBe('sss');
    expect(banner.element.querySelector('.hud-clear-banner-names')?.textContent).toBe('Ann and Bo');
    expect(banner.element.querySelector('.hud-clear-banner-place')?.textContent).toBe('Dark Ivillis (Hard)');
    expect(banner.element.querySelector('.hud-clear-banner-grade')?.textContent).toBe('SSS');
    expect(CLEAR_BANNER_MS).toBeGreaterThan(0);
    banner.dispose();
  });
  it('words a Platinum chest and leaves other notices alone', () => {
    const notice = parsePlatinumNotice('!PLT|Ann|Frozen Kebaras|20554|1|7');
    expect(notice).toEqual({ player: 'Ann', dungeon: 'Frozen Kebaras', itemId: 20554, count: 1, upgrade: 7 });
    expect(platinumNoticeText(notice!, 'Iced Vampire Sword')).toBe('\u25C6 PLATINUM \u25C6 Ann got Iced Vampire Sword +7 from Frozen Kebaras');
    expect(platinumNoticeText({ ...notice!, count: 3, upgrade: 0 }, 'Pet Egg')).toBe('\u25C6 PLATINUM \u25C6 Ann got Pet Egg x3 from Frozen Kebaras');
    expect(parsePlatinumNotice('!PLT|Ann|Frozen Kebaras|x|1|7')).toBeNull();
    expect(parsePlatinumNotice('!PLT|Ann|Frozen Kebaras|1|1')).toBeNull();
    expect(parseClearNotice('!PLT|Ann|Frozen Kebaras|1|1|0')).toBeNull();
  });
  it('shows one at a time: a clear at the same moment waits until the one showing is done', () => {
    vi.useFakeTimers();
    const banner = new ClearBanner();
    banner.show(parseClearNotice('!GRD|SSS|Ann|Dark Ivillis|Hard|754')!);
    banner.show(parseClearNotice('!GRD|SS|Bo|Dark Ivillis|Easy|300')!);
    banner.show(parseClearNotice('!GRD|S|Cy|Frozen Kebaras|Hard|900')!);
    const names = () => banner.element.querySelector('.hud-clear-banner-names')?.textContent;
    expect(names()).toBe('Ann');
    vi.advanceTimersByTime(CLEAR_BANNER_MS - 1);
    expect(names()).toBe('Ann');
    vi.advanceTimersByTime(1);
    expect(names()).toBe('Bo');
    expect(banner.element.dataset.grade).toBe('ss');
    vi.advanceTimersByTime(CLEAR_BANNER_MS);
    expect(names()).toBe('Cy');
    vi.advanceTimersByTime(CLEAR_BANNER_MS);
    expect(banner.isShown).toBe(false);
    banner.dispose();
    vi.useRealTimers();
  });
});
