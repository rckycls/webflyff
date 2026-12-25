import { watchTouch } from '@flyffweb/scene';
import { clientConfig } from './config';
import { skipSameHiddenWrites } from './domWrites';
import { installFloatingKeyboard } from './keyboard/floatingKeyboard';
import { installLandscape } from './landscape';
import { installTurnedFrame } from './turn/turnedFrame';
import type { TurnedFrame } from './turn/turnedFrame';
import { autoPlayLimit } from './world/autoplay/usageLimit';
import { LobbyApp } from './lobby/LobbyApp';
import { LoginFlow, systemClock } from './lobby/LoginFlow';
import { newPageId, openWebSocketChannel } from './net/webSocketChannel';
import { installDiagnostics } from './diag/pageDiag';
import { browserSignals } from './net/pageSignals';
import { loginKeeper, pageWasReloaded } from './lobby/storedLogin';
import { installTestHooks } from './testHooks';
import { WorldScreen } from './world/WorldScreen';
import { discardedNote } from './world/backgroundAwake';
import { loadAudio } from './audio/audioCatalog';
import { installClickSound } from './audio/clickSound';
import { GameAudio } from './audio/gameAudio';
import { PREFETCHED } from './audio/soundIds';
import { lobbyAssets } from './lobby/skin';
import { pageGameData } from './pageAssets';
import { pageSessionStorage, takeSignUpAccount } from './site/handoff';
import './lobby/lobby.css';

// 2026-11-27 (owner: fps drops): `element.hidden = x` of the value it has is skipped, before any of the page is made
skipSameHiddenWrites();

const root = document.getElementById('app');
if (root === null) throw new Error('index.html has no #app');

// `window.__client` (src/testHooks.ts) is for the dev server, which the Playwright tests run against, and for a build made
// on purpose with `VITE_TEST_HOOKS=1`. A page built for the public does not get it: its `pause()` and `step(n)` run the
// game's rules at will (ten seconds of them in one frame), and `movers()` and `own()` read its state, which no player needs.
if (import.meta.env.DEV || import.meta.env.VITE_TEST_HOOKS === '1') installTestHooks();

// The whole game is landscape (spec §3.10). 2026-11-24 (owner: "phones should only have landscape mode. no way to go
// portrait"): a touch screen held upright draws the game turned on its side (turn/turnedFrame.ts), its rotation lock on or
// not; installed before the rest of the game, which then reads the turned frame's size and points. A PC's window taller
// than wide gets the cover (landscape.ts); the taps that log in and enter the world still ask for the landscape lock,
// which turns a phone that allows it for real. A touch screen is told by the one touch rule, the joystick's (`watchTouch`).
let turnedFrame: TurnedFrame | undefined;
const touch = watchTouch(window, () => turnedFrame?.update());
turnedFrame = installTurnedFrame(window, touch);
const landscape = installLandscape(root, touch);

// 2026-11-14 (owner): on a touch screen every text box of the game, from the login to the chat, types on the game's own
// floating keyboard, never the phone's (keyboard/floatingKeyboard.ts); a PC's page is as it was.
installFloatingKeyboard(document, { touch, art: lobbyAssets });

// The game's music and sound (Piece 6 M2), one for the lobby and the world: it starts with the first tap or key, and
// every button under the page plays Neuz's click. The audio catalog is read from the lobby's asset store; without it the
// game is silent.
const audio = new GameAudio({
  context: () => (typeof AudioContext === 'undefined' ? null : new AudioContext()),
  media: () => new Audio(),
  doc: document,
  storage: (() => { try { return window.localStorage; } catch { return null; } })(),
  report: (error) => console.warn(error.message),
});
installClickSound(root, (id) => audio.play(id));
// the game data loads as the page does (2026-11-04 loading audit: it waited for the character list); a failure is said
// where the world needs it
void pageGameData().catch(() => {});
void lobbyAssets().then(async (store) => {
  audio.setCatalog(await loadAudio(store, (error) => console.warn(error.message)), store);
  audio.prefetch(PREFETCHED);
}).catch(() => {});

// One gateway for the lobby and the world: the world screen opens the cache-server connection through it.
// 2026-12-25 (diagnostics): the page's reports to the website (diag/clientDiag.ts) carry the start of the same page id
// as its gateway connections, so the two can be read side by side.
const pageId = newPageId();
const diag = installDiagnostics(window, document, pageId);
const openChannel = openWebSocketChannel(clientConfig.gatewayUrl, pageId);

// The flow reports to the page and the page drives the flow, so each is made before the other can be asked for.
let app: LobbyApp | undefined;
const flow = new LoginFlow(openChannel, clientConfig.certifierAddress, (event) => app?.handle(event));
// Entering opens the world screen over the page; when the world is over, `done` brings the login form back with its message.
// The name just made at /sign-up fills the login form once (website spec §3.3).
app = new LobbyApp(root, flow, (entry, done, onDrop, reconnected) => {
  // 2026-12-25 (diagnostics): the world's entering, its drop and its end are reported; nothing of them is changed
  diag.worldOpening(entry.account, reconnected);
  WorldScreen.open(root, entry, openChannel, (message) => {
    diag.worldEnded(message);
    done(message);
  }, audio, (drop) => {
    if (drop.channelMove !== true) diag.dropped(drop.message); // an Arena channel move is no drop (2026-12-25 review)
    onDrop(drop);
  }, reconnected);
}, () => void landscape.requestLock(), audio, systemClock, takeSignUpAccount(pageSessionStorage()),
  // custom (owner 2026-11-17): Auto Play's weekly hours: the site session with the login the game accepted
  (account, password) => void autoPlayLimit.signIn(account, password),
  // 2026-12-07 (mobile-fixes-1207): the browser closed the hidden tab to save memory, and this is its reload
  discardedNote(document as Document & { wasDiscarded?: boolean }),
  // 2026-12-12 (lag batch 1): the automatic reconnect's page, and the login kept across a reload (storedLogin.ts)
  browserSignals(window, document),
  loginKeeper(pageSessionStorage(), systemClock, pageWasReloaded(window, document), window),
  (account) => void autoPlayLimit.resume(account));
