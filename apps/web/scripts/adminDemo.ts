// `npm run admin:demo`: the admin panel on http://127.0.0.1:8099 with made-up accounts and characters kept in memory,
// no SQL Server and no game servers. For trying the page and for the browser check (apps/web/e2e/admin.spec.ts).
//
//   --port 8099      the port
//   --running        act as if every game server runs (character edits locked); by default they are all stopped
//   --assets <dir>   a converted assets folder for the item list (default: the test fixture's five items)
//   --site-port 8098 also serve the site's Support / VIP API there (players tester1 / demo-password-1 and
//                    tester2 / demo-password-2), on the same VIP rows as the panel's VIP tab. Then run the client with
//                    WEB_API=http://127.0.0.1:8098 and open /vip/ (see apps/web/README.md, Support / VIP)
//   --site-origin    the site's address the API takes POSTs from (default http://localhost:5174)
//
// Log in as Poreotix / demo-password-1 with the code it prints (it changes every 30 seconds).

import { mkdtempSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { hashPassword, PREREG_OFF } from '@flyffweb/protocol';
import { ADMIN_ACTIONS } from '../src/admin/actions';
import { createAdminServer } from '../src/admin/adminServer';
import { loadItemCatalog } from '../src/admin/itemCatalog';
import { LoginGuard } from '../src/admin/loginGuard';
import { PageCache } from '../src/admin/pageCache';
import { hashAdminPassword } from '../src/admin/password';
import { SessionBook } from '../src/admin/sessions';
import { totpCode, totpStep } from '../src/admin/totp';
import { HourlyLimit } from '../src/hourlyLimit';
import { deliverOne } from '../src/codes/codeDelivery';
import { newKey } from '../src/codes/codeKeys';
import { CODE_FAILS_PER_ADDRESS_HOUR, CODE_FAILS_PER_HOUR, CODE_REDEEMS_PER_HOUR, codeRoutes } from '../src/codes/siteCodes';
import { RefusalLog } from '../src/refusalLog';
import { createWebServer } from '../src/server';
import { SiegeCache } from '../src/siege';
import { SignUpBook } from '../src/signUpBook';
import { OnlinePeaks } from '../src/onlinePeak';
import { StatusCache } from '../src/status';
import { TicketBook } from '../src/ticket';
import { siteVipRoutes } from '../src/vip/siteVip';
import { LOGIN_FAILS_PER_HOUR, LOGINS_PER_HOUR, PLAYER_SESSION_IDLE_MS, PLAYER_SESSION_MAX_MS, REQUESTS_PER_HOUR } from '../src/vip/startVip';
import { VipFiles } from '../src/vip/vipFiles';
import { testConfig } from '../test/support/adminDeps';
import { FakeControl } from '../test/support/fakeControl';
import { Watcher } from '../src/admin/watch';
import type { StoredReport } from '../src/diag/clientReports';
import { MemoryAdminStore, memoryAccount, memoryCharacter } from '../test/support/memoryAdminStore';
import { MemoryCodeStore } from '../test/support/memoryCodeStore';
import { MemoryVipStore, siteView } from '../test/support/memoryVipStore';
import { PNG_BASE64 } from '../test/support/vipPictures';
import { DEMO_PASSWORD, DEMO_SECRET, DEMO_USER } from './adminDemoLogin';

const { values } = parseArgs({
  options: {
    port: { type: 'string', default: '8099' }, running: { type: 'boolean', default: false }, assets: { type: 'string' },
    'site-port': { type: 'string' }, 'site-origin': { type: 'string', default: 'http://localhost:5174' },
  },
});
const port = Number(values.port);
const origin = `http://127.0.0.1:${port}`;
const assets = values.assets ?? fileURLToPath(new URL('../test/fixtures/assets', import.meta.url));

const now = () => Date.now();
// 2026-11-17: 30 more players, so that the lists have pages (VIP 1-4 and a GM among them). Their names start with
// "player" and "Walker", which no e2e search for Poreotix, tester, Alt or Hero also finds.
const VIP_LETTERS = ['A', 'B', 'C', 'E'];
const players = Array.from({ length: 30 }, (_, i) => `player${String(i + 1).padStart(2, '0')}`);
const store = new MemoryAdminStore({
  accounts: [
    memoryAccount('Poreotix', { email: 'owner@example.com', authority: 'P' }),
    memoryAccount('tester1', { email: '<img src=x onerror=alert(1)>' }),
    memoryAccount('tester2'),
    ...players.map((name, i) => memoryAccount(name, { email: `${name}@example.com`, authority: i % 7 === 3 ? VIP_LETTERS[(i / 7) | 0]! : i === 12 ? 'L' : i === 26 ? 'K' : 'F' })),
  ],
  characters: [
    memoryCharacter('0000001', 'Hero', 'Poreotix', { level: 60, gold: 1_500_000 }),
    memoryCharacter('0000002', 'Alt', 'tester1', { slot: 0 }),
    memoryCharacter('0000003', 'Busy', 'tester2', { online: true, level: 33 }),
    ...players.map((name, i) => memoryCharacter(String(i + 10).padStart(7, '0'), `Walker${String(i + 1).padStart(2, '0')}`, name, {
      level: 1 + ((i * 7) % 120), job: i % 9, online: i % 5 === 0, authority: i === 20 ? 'B' : i === 26 ? 'K' : 'F',
    })),
  ],
  // 2026-12-10: the Event GM Walker27 (player27): two logged lines and a trade an hour ago
  gmLines: [
    { idPlayer: '0000036', at: new Date(now() - 70 * 60_000).toISOString(), words: '[EventGM] /createitem 21 1' },
    { idPlayer: '0000036', at: new Date(now() - 65 * 60_000).toISOString(), words: '[EventGM] system Welcome to the event' },
    { idPlayer: '0000036', at: new Date(now() - 64 * 60_000).toISOString(), words: 'plain chat, not shown' },
  ],
  trades: [{
    tradeId: 1001, at: new Date(now() - 60 * 60_000).toISOString(), from: '0000036', toId: '0000002', penya: 0,
    items: [{ itemId: 21, count: 1, upgrade: 10, element: 1, elementLevel: 5, randomOpt: '0' }],
  }],
}, now);

// Support / VIP: two requests waiting (tester1's with a reference that holds markup, to show it stays text), one QR
const vipStore = new MemoryVipStore([
  { account: 'tester1', passwordHash: hashPassword('demo-password-1') },
  { account: 'tester2', passwordHash: hashPassword('demo-password-2') },
  // the browser check's players (apps/web/e2e/vip.spec.ts), so that its runs stay under each account's limits
  ...[1, 2, 3, 4, 5, 6].map((n) => ({ account: `e2e${n}`, passwordHash: hashPassword('demo-password-e2e') })),
], now);
const vipFiles = new VipFiles(mkdtempSync(path.join(os.tmpdir(), 'flyffweb-admin-demo-vip-')));
const picture = Buffer.from(PNG_BASE64, 'base64');
for (const [account, level, reference, currency] of [['tester1', 2, 'GC-1001-2002', 'PHP'], ['tester2', 4, 'MAYA 7788 9900', 'USD']] as const) {
  await vipStore.addRequest({
    account, level, currency, reference, referenceKey: reference.replace(/[^A-Za-z0-9]/g, '').toUpperCase(),
    receiptFile: await vipFiles.save('receipts', picture, 'png'), address: '203.0.113.5', maxPending: 3,
  });
}
await vipStore.addQr({ label: 'GCash', accountName: 'R. C.', note: 'Send the exact amount.', imageFile: await vipFiles.save('qr', picture, 'png'), on: true, order: 1 });

// 2026-11-20 (redeem codes): an everyone VIP 2 code with an item, and a batch of 3 one-use item codes
const codeStore = new MemoryCodeStore(vipStore, [
  { account: 'tester1', idPlayer: '0000002', name: 'Alt' }, { account: 'tester2', idPlayer: '0000003', name: 'Busy' },
], now);
const inAWeek = new Date(Date.now() + 7 * 86_400_000).toISOString();
await codeStore.add({
  label: 'Discord launch', kind: 'E', vipLevel: 2, vipDays: 7, maxUses: 100, expiresAt: inAWeek, items: [{ itemId: 21, count: 1 }],
  keys: ['WELCOME2026'], accounts: [], admin: 'Poreotix',
});
await codeStore.add({
  label: 'Stream winners', kind: 'K', vipLevel: 0, vipDays: 0, maxUses: null, expiresAt: inAWeek, items: [{ itemId: 21, count: 1 }],
  keys: [newKey(), newKey(), newKey()], accounts: [], admin: 'Poreotix',
});

const log = { info: (line: string) => console.log(line), warn: (line: string) => console.warn(line) };
const config = { ...testConfig, admin: { ...testConfig.admin, origin, listen: { host: '127.0.0.1', port } } };
// 2026-12-03: a made-up week of online peaks (memory only) for the Status tab and the site's status line
let peakShift = -6 * 86_400_000;
const peaks = OnlinePeaks.open(undefined, log, () => Date.now() + peakShift);
for (const [players, site] of [[18, 41], [25, 52], [61, 88], [33, 60], [29, 55], [40, 71], [22, 47]]) {
  peaks.note('players', players);
  peaks.note('site', site);
  peakShift += 86_400_000;
}
peakShift = 0;
// 2026-12-25: made-up server buttons (a job takes 6 seconds and runs nothing) and a made-up error file
const control = new FakeControl(now, 6000);
// 2026-12-25: made-up numbers for the Economy and Reports tabs and an account's history
{
  const day = (back: number) => { const d = new Date(now() - back * 86_400_000); return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`; };
  store.characters.forEach((c, i) => { c.gold = 400_000 + ((i * 7919) % 23) * 9_000_000; c.bankPenya = ((i * 31) % 5) * 20_000_000; });
  store.goldDays.set(day(1), new Map(store.characters.map((c, i) => [c.idPlayer, Math.max(0, c.gold + (c.bankPenya ?? 0) - (i % 4 === 0 ? 150_000_000 : i % 3 === 0 ? 4_000_000 : 0))])));
  // 2026-12-28: made-up Perins and Red Chips; since yesterday every fifth character got 6 Perins and every third 1,200 Red Chips
  store.characters.forEach((c, i) => { c.perins = (i * 5) % 9; c.chips = ((i * 37) % 11) * 150; });
  store.currencyDays.set(day(1), new Map(store.characters.map((c, i) => [c.idPlayer, { perins: Math.max(0, (c.perins ?? 0) - (i % 5 === 0 ? 6 : 0)), chips: Math.max(0, (c.chips ?? 0) - (i % 3 === 0 ? 1200 : 0)) }])));
  store.loosePerins = 14;
  store.looseChips = 900;
  store.holders = [
    { place: 'bag', owner: '0000001', name: 'Hero', account: 'Poreotix', items: '0,500,0,0,,3,0,0,0,0,0,0,0,0,0,0,0/4,500,0,0,,40,0,0,0,0,0,0,0,0,0,0,0/$', num: 0 },
    { place: 'bank', owner: '0000003', name: 'Busy', account: 'tester2', items: '2,500,0,0,,12,0,0,0,0,0,0,0,0,0,0,0/$', num: 0 },
    { place: 'mail', owner: '0000002', name: 'Alt', account: 'tester1', items: null, num: 5 },
  ];
  store.stats = {
    days: Array.from({ length: 30 }, (_, i) => ({ day: day(29 - i), accounts: 20 + ((i * 13) % 17) + i })),
    hours: Array.from({ length: 24 }, (_, h) => ({ hour: h, sessions: Math.round(30 + 60 * Math.sin(((h - 6) / 24) * Math.PI) ** 2 + (h * 7) % 11) })),
  };
  store.newAccounts = Array.from({ length: 30 }, (_, i) => ({ day: day(29 - i), made: 2 + ((i * 5) % 9) }));
  store.histories.set('tester1', {
    sessions: [{ startTime: `${day(0)}013000`, endTime: `${day(0)}021500`, ip: '203.0.113.9', idPlayer: '0000002', level: 15, seconds: 2700 }],
    addresses: [{ ip: '203.0.113.9', times: 14, last: `${day(0)}013000` }],
    sameAddress: [{ account: 'tester2', ip: '203.0.113.9', times: 6, last: `${day(1)}220000` }],
  });
}
// 2026-12-25: made-up trades, item log lines and shared addresses for the Trail and Watch tabs; the watch looks once at the start
{
  const ago = (minutes: number) => new Date(now() - minutes * 60_000).toISOString();
  store.tradesOf.set('0000001', [
    { tradeId: 9002, at: ago(40), ip: '203.0.113.9', otherId: '0000002', otherIp: '203.0.113.9', gavePenya: 1_500_000_000, gotPenya: 0, gave: [], got: [] },
    { tradeId: 9001, at: ago(300), ip: '203.0.113.9', otherId: '0000003', otherIp: '198.51.100.20', gavePenya: 0, gotPenya: 2_000_000, gave: [{ itemId: 500, count: 1, upgrade: 3 }], got: [] },
  ]);
  store.tradesOf.set('0000002', [{ tradeId: 9002, at: ago(40), ip: '203.0.113.9', otherId: '0000001', otherIp: '203.0.113.9', gavePenya: 0, gotPenya: 1_500_000_000, gave: [], got: [] }]);
  store.itemTradeRows = [{ itemId: 500, tradeId: 9001, at: ago(300), giverId: '0000001', otherId: '0000003', count: 1, upgrade: 3, gotPenya: 2_000_000 }];
  store.itemLogLines = [
    { at: '20261225011000', state: 'T', name: 'Hero', other: 'Busy', item: '500', count: 1, upgrade: 3, gold: 1_000_000, goldAfter: 3_000_000 },
    { at: '20261224230000', state: 'S', name: 'Hero', other: '', item: '500', count: 2, upgrade: 0, gold: 990_000, goldAfter: 1_000_000 },
  ];
  store.sharedAddresses = [{ ip: '203.0.113.9', accounts: ['player01', 'player02', 'player03', 'tester1', 'tester2'] }];
  store.bigTrades = [
    { tradeId: 9002, at: ago(40), giverId: '0000001', otherId: '0000002', penya: 1_500_000_000, penyaBack: 0, itemsBack: 0, perins: 0, chips: 0, perinsBack: 0, chipsBack: 0 },
    // 2026-12-28: Perins and Red Chips given for one item
    { tradeId: 9003, at: ago(25), giverId: '0000003', otherId: '0000001', penya: 200_000_000, penyaBack: 0, itemsBack: 1, perins: 12, chips: 2500, perinsBack: 0, chipsBack: 0 },
  ];
}
const watch = new Watcher(undefined, () => store, (id) => `item ${id}`, { info: () => {}, warn: (line) => console.warn(line) }, undefined, now);
void watch.check();
const server = createAdminServer({
  config,
  credentials: { user: DEMO_USER, passwordHash: hashAdminPassword(DEMO_PASSWORD), totpSecret: DEMO_SECRET },
  store,
  sessions: new SessionBook(now, 30 * 60_000, 12 * 3_600_000),
  guard: new LoginGuard(now),
  log,
  now,
  probe: async () => (values.running === true ? 'open' : 'closed'),
  catalog: loadItemCatalog(assets, (line) => console.warn(line)),
  actions: ADMIN_ACTIONS,
  pages: new PageCache(now),
  vip: { store: vipStore, files: vipFiles, codes: codeStore },
  // 2026-12-01: a made-up Discord #codes: every post is only written to the console (no webhook, nothing leaves)
  discordCodes: {
    on: () => true,
    post: async (message) => {
      console.log(`demo: Discord #codes post ${JSON.stringify(message)}`);
      return { posted: true };
    },
  },
  peaks,
  control,
  watch,
  // 2026-12-25 (Invite Friends): made-up rows for the Invites tab
  invites: { top: async () => [
    { inviter: 'player3', friends: 6, sameOrigin: 0, reached: 3, paid: 2 },
    { inviter: 'player9', friends: 1, sameOrigin: 4, reached: 0, paid: 0 },
  ] },
  backups: async () => [
    { name: 'made-up-today', at: new Date(now() - 5 * 3_600_000).toISOString(), bytes: 812_000_000, files: 4 },
    { name: 'made-up-yesterday', at: new Date(now() - 29 * 3_600_000).toISOString(), bytes: 806_000_000, files: 4 },
  ],
  // 2026-12-25 (diagnostics): made-up game reports for the Health tab: a phone that drops and once ended badly, and a PC
  clientReports: () => {
    const row = (k: StoredReport['k'], p: string, dev: string, d: StoredReport['d']): StoredReport =>
      ({ at: new Date(now() - 3_600_000).toISOString(), ip: '10.0.0.1', dev, k, p, a: p === 'aaaaaaaa' ? 'player3' : 'player9', n: 0, t: 0, d });
    return [
      row('start', 'aaaaaaaa', 'android-chrome', { gpu: 'ANGLE (ARM, Mali-G52, OpenGL ES 3.2)', touch: true, step: 2, last: 'shown', lastWorld: true }),
      row('start', 'bbbbbbbb', 'windows-chrome', { gpu: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0, D3D11)', touch: false, step: 4, last: 'clean' }),
      row('fps', 'aaaaaaaa', 'android-chrome', { sec: 300, frames: 9000, hist: [0, 0, 8100, 450, 400, 40, 8, 2], freezes: 2, step: 2 }),
      row('fps', 'bbbbbbbb', 'windows-chrome', { sec: 300, frames: 18000, hist: [18000, 0, 0, 0, 0, 0, 0, 0], freezes: 0, step: 4 }),
      row('drop', 'aaaaaaaa', 'android-chrome', { text: 'The connection to the game was lost.', hidden: true, online: true, sec: 400 }),
      row('drop', 'aaaaaaaa', 'android-chrome', { text: 'The world server did not answer.', early: true, hidden: false, online: true, sec: 8 }),
      row('back', 'aaaaaaaa', 'android-chrome', { ms: 4200 }),
      row('error', 'aaaaaaaa', 'android-chrome', { text: '(made up) <b>markup stays text</b>' }),
    ];
  },
  maintenance: () => control.maintenance,
  errorLogs: async () => [{
    file: 'error_20261225.txt', modifiedAt: new Date(now() - 20 * 60_000).toISOString(),
    lines: ['2026/12/25 01:52:10 (made up) query failed: CHARACTER_STR U1', '2026/12/25 01:52:11 (made up) <b>markup stays text</b>'],
  }],
});

server.listen(port, '127.0.0.1', () => {
  const at = (server.address() as AddressInfo).port;
  console.log(`admin demo on http://127.0.0.1:${at} — log in as ${DEMO_USER} / ${DEMO_PASSWORD}`);
  const show = () => console.log(`code now: ${totpCode(DEMO_SECRET, totpStep(Date.now()))}`);
  show();
  setInterval(show, 30_000);
});

if (values['site-port'] !== undefined) {
  const siteConfig = { ...testConfig, siteOrigin: values['site-origin']! };
  const accounts = {
    create: async () => 1, onlineCount: async () => 0, siegeRanking: async () => [],
    siegeWeekly: async () => ({ champion: null, mvp: null, endedAt: null, expiresAt: null }),
  };
  const site = createWebServer({
    config: siteConfig, store: accounts, log, refusals: new RefusalLog(log),
    tickets: new TicketBook(siteConfig.ticketSecret, now), attempts: new HourlyLimit(20, now), createdByAddress: new HourlyLimit(3, now),
    createdInAll: new HourlyLimit(60, now), ticketsByAddress: new HourlyLimit(60, now), siege: new SiegeCache(accounts, now),
    status: new StatusCache(async () => peaks.withSitePeak({ online: true, players: 0, checkedAt: new Date().toISOString() }), now),
    signUps: new SignUpBook(undefined, log), prereg: () => PREREG_OFF,
    vip: siteVipRoutes({
      config: siteConfig, vip: { uploadsDir: '', maxPendingPerAccount: 3, deleteRejectedAfterDays: 30 }, store: siteView(vipStore), files: vipFiles, log,
      sessions: new SessionBook(now, PLAYER_SESSION_IDLE_MS, PLAYER_SESSION_MAX_MS),
      loginFailsByAddress: new HourlyLimit(LOGIN_FAILS_PER_HOUR, now), loginFailsByAccount: new HourlyLimit(LOGIN_FAILS_PER_HOUR, now),
      loginsByAccount: new HourlyLimit(LOGINS_PER_HOUR, now),
      requestsByAccount: new HourlyLimit(REQUESTS_PER_HOUR, now),
      // 2026-11-20 (redeem codes): the game's Redeem Code window, on the same codes as the panel's Codes view
      codes: codeRoutes({
        store: codeStore, log, failsByAccount: new HourlyLimit(CODE_FAILS_PER_HOUR, now),
        failsByAddress: new HourlyLimit(CODE_FAILS_PER_ADDRESS_HOUR, now), redeemsByAccount: new HourlyLimit(CODE_REDEEMS_PER_HOUR, now),
        deliver: (useId) => deliverOne({ admin: codeStore, mail: codeStore }, log, useId),
      }),
    }),
  });
  site.listen(Number(values['site-port']), '127.0.0.1', () => {
    console.log(`site Support / VIP API on http://127.0.0.1:${(site.address() as AddressInfo).port} for ${siteConfig.siteOrigin} — players tester1 / demo-password-1, tester2 / demo-password-2`);
  });
}
