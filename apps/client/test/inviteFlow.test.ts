// Invite Friends (2026-12-25): the panel's flow, shared by the game's window and the site's panel (invite/inviteFlow.ts),
// against a fake of the site API.

import { expect, it } from 'vitest';
import { INVITE_TEXTS, InviteFlow } from '../src/invite/inviteFlow';
import type { InviteApiLike, InviteFlowHost, InviteView } from '../src/invite/inviteFlow';
import { copyText, inviteLink, shareUrl } from '../src/invite/inviteShare';
import type { Answer, InviteClaimKind, InviteClaimView, InviteStatusView, VipError } from '../src/site/vipApi';

const ORIGIN = 'https://osflyff.online';
const STATUS: InviteStatusView = {
  on: true, code: 'K7M2QX', shareClaimed: false, welcome: 'none', invited: 4, reached: 2, paidThisWeek: 1, claimable: 1,
  perWeek: 5, level: 100, hasCharacter: true,
};
const LINK = inviteLink(ORIGIN, 'K7M2QX');

function setup(options: { status?: Partial<InviteStatusView>; player?: number | null; account?: string | null; session?: string | undefined } = {}) {
  let status: InviteStatusView = { ...STATUS, ...options.status };
  let session: string | undefined = 'session' in options ? options.session : 'hero';
  const calls: Array<[string, ...unknown[]]> = [];
  let nextStatus: Answer<InviteStatusView> | undefined;
  let nextClaim: Answer<InviteClaimView> | undefined;
  let claimGate: Promise<void> | undefined;
  let ids = 0;
  const api: InviteApiLike = {
    session: async () => { calls.push(['session']); return session; },
    inviteStatus: async () => {
      calls.push(['status']);
      const answer = nextStatus ?? { ok: true as const, value: status };
      nextStatus = undefined;
      return answer;
    },
    inviteClaim: async (kind: InviteClaimKind, character: number | null, requestId: string) => {
      calls.push(['claim', kind, character, requestId]);
      if (claimGate !== undefined) await claimGate;
      if (nextClaim !== undefined) {
        const answer = nextClaim;
        nextClaim = undefined;
        return answer;
      }
      // what the server does: the claim changes the state the next status call returns
      if (kind === 'share') status = { ...status, shareClaimed: true };
      if (kind === 'welcome') status = { ...status, welcome: 'claimed' };
      if (kind === 'friend') status = { ...status, claimable: status.claimable - 1, paidThisWeek: status.paidThisWeek + 1 };
      return { ok: true as const, value: { claimId: 70 + ++ids, repeat: false } };
    },
  };
  const opened: string[] = [];
  const copied: string[] = [];
  const expected: number[] = [];
  let openOk = true;
  let copyOk = true;
  const host: InviteFlowHost = {
    api,
    playerId: () => ('player' in options ? options.player! : 42),
    account: () => ('account' in options ? options.account! : 'Hero'),
    origin: () => ORIGIN,
    newRequestId: () => `req-${calls.length}`,
    openPage: (url) => { opened.push(url); return openOk; },
    copy: async (text) => { copied.push(text); return copyOk; },
    expectMails: (claimId) => { expected.push(claimId); },
  };
  const views: InviteView[] = [];
  const flow = new InviteFlow(host, (view) => views.push(view));
  return {
    flow, calls, opened, copied, expected, views,
    claims: () => calls.filter((c) => c[0] === 'claim'),
    refuseClaim: (error: VipError) => { nextClaim = { ok: false, error }; },
    refuseStatus: (error: VipError) => { nextStatus = { ok: false, error }; },
    setSession: (value: string | undefined) => { session = value; },
    blockPopups: () => { openOk = false; },
    blockCopy: () => { copyOk = false; },
    holdClaims: () => { let release!: () => void; claimGate = new Promise((resolve) => { release = resolve; }); return () => { claimGate = undefined; release(); }; },
  };
}

it('starts loading, then shows the link and the counts', async () => {
  const s = setup();
  expect(s.flow.view()).toMatchObject({ step: 'loading', status: null, link: '' });
  await s.flow.load();
  expect(s.flow.view()).toEqual({ step: 'shown', status: STATUS, link: LINK, note: '' });
  expect(s.calls.map((c) => c[0])).toEqual(['session', 'status']);
  expect(s.views.at(-1)).toEqual(s.flow.view());
});

it('shows closed while the feature is off, and unreachable with no answer', async () => {
  const off = setup({ status: { on: false, code: '' } });
  await off.flow.load();
  expect(off.flow.view()).toMatchObject({ step: 'off', link: '', note: INVITE_TEXTS.off });
  const down = setup();
  down.refuseStatus('unreachable');
  await down.flow.load();
  expect(down.flow.view()).toMatchObject({ step: 'unreachable', note: INVITE_TEXTS.unreachable });
  const service = setup();
  service.refuseStatus('off');
  await service.flow.load();
  expect(service.flow.view().step).toBe('off');
});

it('opens the share page, then claims the weekly reward for the playing character', async () => {
  const s = setup();
  await s.flow.load();
  await s.flow.share('facebook');
  expect(s.opened).toEqual([shareUrl('facebook', LINK)]);
  expect(s.claims()).toHaveLength(1);
  expect(s.claims()[0]!.slice(0, 3)).toEqual(['claim', 'share', 42]);
  expect(s.expected).toEqual([71]);
  expect(s.flow.view()).toMatchObject({ step: 'shown', note: INVITE_TEXTS.sharePaid });
  expect(s.flow.view().status!.shareClaimed).toBe(true);
});

it('only opens the page when this week\'s reward is claimed already', async () => {
  const s = setup({ status: { shareClaimed: true } });
  await s.flow.load();
  await s.flow.share('x');
  expect(s.opened).toEqual([shareUrl('x', LINK)]);
  expect(s.claims()).toHaveLength(0);
  expect(s.flow.view().note).toBe('');
});

it('copies the link and a caption for TikTok, and claims as for the others', async () => {
  const s = setup();
  await s.flow.load();
  await s.flow.share('tiktok');
  expect(s.opened).toEqual([]);
  expect(s.copied).toEqual([copyText(LINK, true)]);
  expect(s.claims()).toHaveLength(1);
  expect(s.flow.view().note).toBe(`${INVITE_TEXTS.tiktokCopied} ${INVITE_TEXTS.sharePaid}`);
});

it('claims nothing when the browser blocked the new tab or the copy', async () => {
  const s = setup();
  await s.flow.load();
  s.blockPopups();
  await s.flow.share('threads');
  expect(s.claims()).toHaveLength(0);
  expect(s.flow.view().note).toBe(INVITE_TEXTS.blocked);
  s.blockCopy();
  await s.flow.share('tiktok');
  expect(s.claims()).toHaveLength(0);
  expect(s.flow.view().note).toBe(INVITE_TEXTS.copyFailed);
});

it('copies the link alone with the Copy button', async () => {
  const s = setup();
  await s.flow.load();
  await s.flow.copyLink();
  expect(s.copied).toEqual([LINK]);
  expect(s.claims()).toHaveLength(0);
  expect(s.flow.view().note).toBe(INVITE_TEXTS.copied);
});

it('claims a friend reward and reads the counts again', async () => {
  const s = setup();
  await s.flow.load();
  await s.flow.claim('friend');
  expect(s.claims()[0]!.slice(0, 3)).toEqual(['claim', 'friend', 42]);
  expect(s.expected).toEqual([71]);
  expect(s.flow.view()).toMatchObject({ step: 'shown', note: INVITE_TEXTS.claimed });
  expect(s.flow.view().status).toMatchObject({ claimable: 0, paidThisWeek: 2 });
});

it.each([['limit', INVITE_TEXTS.limit], ['nothing', INVITE_TEXTS.nothing], ['no_character', INVITE_TEXTS.noCharacter],
  ['too_many', INVITE_TEXTS.tooMany], ['unreachable', INVITE_TEXTS.unreachable], ['server', INVITE_TEXTS.unreachable]] as const)(
  'says why a claim was refused: %s', async (error, text) => {
    const s = setup();
    await s.flow.load();
    s.refuseClaim(error);
    await s.flow.claim('friend');
    expect(s.flow.view()).toMatchObject({ step: 'shown', note: text });
    expect(s.expected).toEqual([]);
  });

it('sends no character from the site, and says where the reward goes', async () => {
  const s = setup({ player: null, account: null, status: { welcome: 'open' } });
  await s.flow.load();
  await s.flow.claim('welcome');
  expect(s.claims()[0]!.slice(0, 3)).toEqual(['claim', 'welcome', null]);
  expect(s.flow.view().note).toBe(`${INVITE_TEXTS.claimed} ${INVITE_TEXTS.siteWhere}`);
  expect(s.flow.view().status!.welcome).toBe('claimed');
});

it('does one thing at a time', async () => {
  const s = setup();
  await s.flow.load();
  const release = s.holdClaims();
  const first = s.flow.share('facebook');
  await Promise.resolve();
  await Promise.resolve();
  expect(s.flow.view().step).toBe('busy');
  await s.flow.share('x');
  await s.flow.claim('friend');
  release();
  await first;
  expect(s.opened).toHaveLength(1);
  expect(s.claims()).toHaveLength(1);
});

it('asks to log in again without a session of the game\'s own account, and never claims', async () => {
  const none = setup({ session: undefined });
  await none.flow.load();
  expect(none.flow.view()).toMatchObject({ step: 'session', note: INVITE_TEXTS.sessionGame });
  await none.flow.share('facebook');
  await none.flow.claim('friend');
  expect(none.opened).toEqual([]);
  expect(none.claims()).toHaveLength(0);

  const other = setup({ session: 'someone_else' });
  await other.flow.load();
  expect(other.flow.view().step).toBe('session');
  expect(other.calls.some((c) => c[0] === 'status')).toBe(false);

  const site = setup({ player: null, account: null, session: undefined });
  await site.flow.load();
  expect(site.flow.view()).toMatchObject({ step: 'session', note: INVITE_TEXTS.sessionSite });
});

it('gets a fresh session once when a call is refused for it, then gives up', async () => {
  const s = setup();
  await s.flow.load();
  s.refuseClaim('forbidden');
  await s.flow.claim('friend'); // the token was stale: a new session, then the same claim again
  expect(s.claims()).toHaveLength(2);
  expect(s.flow.view()).toMatchObject({ step: 'shown', note: INVITE_TEXTS.claimed });

  const lost = setup();
  await lost.flow.load();
  lost.setSession(undefined);
  lost.refuseClaim('session');
  await lost.flow.claim('friend');
  expect(lost.claims()).toHaveLength(1);
  expect(lost.flow.view().step).toBe('session');
});
