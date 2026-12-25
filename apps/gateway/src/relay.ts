import net from 'node:net';
import type { WebSocket } from 'ws';
import {
  ArWriter, CloseCode, DPID_UNKNOWN, MAINTENANCE_TEXT, PREREG_ONLY_TEXT, PacketType, ProtocolError, ServerFrameReader, encodeClientFrame,
  encodeErrorString, encodeGatewayClientAddr, encodePing, encodeWorldKeepAlive, readProtocolId,
} from '@flyffweb/protocol';
import { certifierAccount, checkCertifierPacket, type CertifierRefusal } from './certifierFilter';
import { normalizeIPv4 } from './clientAddress';
import type { Limits, RouteTarget } from './config';
import { PacketBudget } from './limits';

/** The close code for a connection that ended without a close frame. */
const ABNORMAL_CLOSURE = 1006;

export interface RelayOptions {
  route: RouteTarget;
  /**
   * The player's real IPv4 address (dotted, no IPv6 form), sent to certifier and cache routes when `sendClientAddr`
   * is on.
   */
  clientAddress: string;
  sendClientAddr: boolean;
  limits: Limits;
  /**
   * The pre-registration lock: whether an account may log in. Asked on a certifier route for the account of each
   * CERTIFY and CLOSE_EXISTING_CONNECTION; without it every account may. 2026-11-26: `'maintenance'` refuses it too,
   * with `MAINTENANCE_TEXT` and 4011 (the game is closed for maintenance; prereg.ts `verdict`).
   */
  allowAccount?: (account: string) => boolean | 'maintenance';
}

/**
 * Why a connection ended, one word for the log (2026-12-10, so that a 1006 or a 4004 says what it was):
 * - `browser`: the browser closed it, or its connection broke without a close (1006); the code tells which;
 * - `bad-frame`: `ws` cut a message it could not take (1002, 1007, 1009);
 * - `pong-timeout`: no pong came within `pongTimeoutMs` (1006);
 * - `replaced`: the same page opened a newer connection and no longer uses this one (1006; 2026-12-14, server.ts);
 * - `slow-link`: the browser is more than `maxUnsentBytes` behind (1006; 2026-12-14);
 * - `server-closed` (4002); `unreachable`: the TCP connection failed (4001); `connect-timeout`: no protocol ID within
 *   `connectTimeoutMs` (4001); `bad-server-data` (4005);
 * - `rate`: over the packet budget; `too-big`: a packet over `maxPacketBytes`; `too-early`: more than `maxHeldPackets`
 *   before the protocol ID (all 4004);
 * - `text-message`, `forbidden-packet` (the client-address packet), `certifier-refused` (all 4006);
 * - `prereg` (4010), `maintenance` (4011).
 */
export type CloseReason =
  | 'browser' | 'bad-frame' | 'pong-timeout' | 'replaced' | 'slow-link' | 'server-closed' | 'unreachable' | 'connect-timeout' | 'bad-server-data'
  | 'rate' | 'too-big' | 'too-early' | 'text-message' | 'forbidden-packet' | 'certifier-refused' | 'prereg' | 'maintenance';

export interface RelayResult {
  /**
   * The code the connection ended with: one of `CloseCode` when the gateway ended it, otherwise the code the
   * browser closed with (1005 when it gave none), or the one `ws` closed it with after a message it could not take
   * (1007, 1009), or 1006 when the browser vanished or stopped answering pings.
   */
  closeCode: number;
  /** Why it ended (`CloseReason`). */
  why: CloseReason;
  /**
   * Numbers that go with `why` in the log: for `rate` the run that went over the budget (`run` packets in `runMs`,
   * after a quiet spell of `pause` ms; `PacketBudget`), for `too-big` the packet's `bytes`, for `slow-link` the
   * `unsent` bytes. 2026-12-25 (diagnostics): `rate` also has `types`, the run's most sent packet types with their counts
   * (`runTypes`), so that the log says what was sent too fast.
   */
  detail?: Readonly<Record<string, number | string>>;
  /**
   * 2026-12-25 (diagnostics): the account of the last CERTIFY (or CLOSE_EXISTING_CONNECTION) passed on to the certifier:
   * the close line names it, so a player's drops and returns can be followed across addresses and page loads.
   */
  account?: string;
  /** Packet body bytes passed from the browser to the server. Not counted: frame headers, the client address. */
  bytesUp: number;
  /** Packet body bytes passed from the server to the browser. Not counted: frame headers, the protocol ID. */
  bytesDown: number;
  /** Why the certifier allow-list ended the connection (website spec §3.5), when it did. */
  refused?: CertifierRefusal;
  /** The account the pre-registration lock refused, when it did (the connection then ends with 4010). */
  preregRefused?: string;
  /** The account refused while the game is closed for maintenance, when it was (the connection then ends with 4011). */
  maintenanceRefused?: string;
}

/**
 * True for a body whose packet type is the one only the gateway may send (`GATEWAY_CLIENT_ADDR`). Certifier
 * packets start with the type; login-server packets start with `DPID_UNKNOWN` and then the type, so both
 * positions are looked at, on every route.
 */
/** How many packet types a rate cut's `types` names. */
const RUN_TYPES_SHOWN = 4;
/**
 * Different packet types counted a run (2026-12-25 review). The game's own are a fixed handful; a made-up client's endless
 * new types are not kept, so a connection that never pauses cannot grow the gateway's memory. Their packets still count
 * against the budget.
 */
export const MAX_RUN_TYPES = 32;

/** Counts one packet of `type` in a run's `counts`; a new type past `MAX_RUN_TYPES` is not kept. */
export function countRunType(counts: Map<number, number>, type: number): void {
  if (counts.size < MAX_RUN_TYPES || counts.has(type)) counts.set(type, (counts.get(type) ?? 0) + 1);
}

/**
 * 2026-12-25 (diagnostics): the packet types of a budget run, most sent first, as `<type in hex>:<count>` joined by
 * commas (`ff00a1:612,ff0014:203`). Only the type's number is ever written, never what a packet holds.
 */
export function runTypes(counts: ReadonlyMap<number, number>): string {
  return [...counts].sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, RUN_TYPES_SHOWN)
    .map(([type, count]) => `${type.toString(16)}:${count}`).join(',');
}

/**
 * The type of a browser body: its first `u32` on a certifier route, the one after the sender ID on a login or cache
 * route (`clientAddrPacket`); 0 for a body too short to have one.
 */
function packetTypeOf(body: Uint8Array, role: RouteTarget['role']): number {
  const offset = role === 'certifier' ? 0 : 4;
  if (body.byteLength < offset + 4) return 0;
  return new DataView(body.buffer, body.byteOffset, body.byteLength).getUint32(offset, true);
}

function isClientAddrPacket(body: Uint8Array): boolean {
  const view = new DataView(body.buffer, body.byteOffset, body.byteLength);
  const typeAt = (offset: number): boolean =>
    body.byteLength >= offset + 4 && view.getUint32(offset, true) === PacketType.GATEWAY_CLIENT_ADDR;
  return typeAt(0) || typeAt(4);
}

/**
 * The client-address packet as the route's server reads it. The certifier reads the type first
 * (`CDPCertifier::UserMessageHandler`, Source/CERTIFIER/DPCertifier.cpp:170). The cache server skips a sender ID
 * before the type (`CDPCacheSrvr::UserMessageHandler`, Source/CACHESERVER/DPCacheSrvr.cpp:82), so there it goes
 * after `DPID_UNKNOWN`, like every packet Neuz sends it (`BEFORESENDSOLE`).
 */
function clientAddrPacket(role: 'certifier' | 'cache', address: string): Uint8Array {
  const packet = encodeGatewayClientAddr(address);
  return role === 'cache' ? new ArWriter().u32(DPID_UNKNOWN).bytes(packet).toBytes() : packet;
}

/**
 * The code `ws` closes the connection with after an error in what it received (1002 protocol error, 1007 text that
 * is not UTF-8, 1009 message too big). `ws` keeps it in a symbol property of the error. Its 'close' event cannot
 * tell: it reports the code of a close frame it received, and after such an error that is 1006.
 */
function closeCodeOfWsError(error: Error): number {
  for (const key of Object.getOwnPropertySymbols(error)) {
    const value = (error as unknown as Record<symbol, unknown>)[key];
    if (key.description === 'status-code' && typeof value === 'number') return value;
  }
  return ABNORMAL_CLOSURE;
}

/**
 * Pairs one open WebSocket with one new TCP connection to a FlyFF server and relays packets between them. Each
 * binary WebSocket message is one packet body, framed for the server on the way out; each server frame is
 * unframed into one message on the way back.
 *
 * - The server's first body is its protocol ID, which the client frames' checksums need. The relay reads it and
 *   never passes it on. Browser packets that arrive earlier are held (`maxHeldPackets`) and sent after it.
 * - On a certifier or cache route with `sendClientAddr`, the first packet sent is the client address (spec section
 *   5; the cache server's in the piece 3 spec, section 3.3).
 * - The connection ends, with the matching `CloseCode`, when the TCP connection fails or the server's protocol ID
 *   has not arrived `connectTimeoutMs` after the call (4001; the real servers send it as soon as they accept), the
 *   server ends it (4002), the server sends bytes that are not frames or a first packet that is not a protocol ID
 *   (4005), or the browser sends a text message or a client-address packet (4006), a packet over `maxPacketBytes`,
 *   more packets than its budget holds (`maxPacketsPerSecond` a second, up to `maxPacketBurst` at once after a quiet
 *   spell; `PacketBudget`), or too many before the protocol ID (4004). When the browser leaves first, the TCP
 *   connection is destroyed.
 * - On a certifier route with `allowAccount`, a CERTIFY or CLOSE_EXISTING_CONNECTION whose account it refuses is
 *   never passed on: the browser gets an ERROR_STRING with `PREREG_ONLY_TEXT`, and the connection ends with 4010
 *   (for maintenance, `MAINTENANCE_TEXT` and 4011).
 * - A browser that sleeps leaves a WebSocket that never closes: every `pingIntervalMs` the relay pings it, and if no
 *   pong comes within `pongTimeoutMs` of the first unanswered ping, the WebSocket is terminated and, with it, the
 *   TCP connection, so the server does not keep the session.
 * - 2026-12-14 (lag and reconnect batch 2): a browser more than `maxUnsentBytes` behind is cut: it would see the world of
 *   a minute ago, and its login again starts fresh. Nothing is left out before that: the World puts moves, deaths and
 *   drops of one turn in the same packet. A server that does not read makes the relay stop reading the browser.
 * - Login PINGs and cache KEEP_ALIVE replies run here so background-tab timer throttling does not expire a live
 *   browser connection. Closing the WebSocket still destroys the TCP connection and all its timers.
 *
 * Throws, before anything is opened, when `clientAddress` is not a dotted IPv4 address. It writes no log: the
 * caller knows the address and the route and, from `done`, the code, why it ended and the byte counts.
 *
 * `done` resolves once the connection is over and the TCP socket is gone. `replace` ends it at once because the page
 * has a newer connection instead (`replaced`).
 */
export function startRelay(ws: WebSocket, opts: RelayOptions): { done: Promise<RelayResult>; replace(): void } {
  const { route, limits } = opts;
  if (normalizeIPv4(opts.clientAddress) !== opts.clientAddress) {
    // It goes into a packet when the protocol ID arrives; a bad value must not wait to throw inside a socket listener.
    throw new Error(`clientAddress must be a dotted IPv4 address, not ${JSON.stringify(opts.clientAddress)}`);
  }
  const reader = new ServerFrameReader(limits.maxServerBodyBytes);
  const budget = new PacketBudget(limits.maxPacketsPerSecond, limits.maxPacketBurst);
  /** Browser bodies that came before the protocol ID, oldest first. */
  const held: Uint8Array[] = [];
  let protocolId: number | undefined;
  let connected = false;
  let finished = false;
  let closeCode: number = CloseCode.SERVER_CLOSED;
  let why: CloseReason = 'server-closed';
  let detail: Readonly<Record<string, number | string>> | undefined;
  /** The packet types of the budget's current run, with their counts (`runTypes`). */
  const typesOfRun = new Map<number, number>();
  let account: string | undefined;
  let bytesUp = 0;
  let bytesDown = 0;
  let refused: CertifierRefusal | undefined;
  let preregRefused: string | undefined;
  let maintenanceRefused: string | undefined;

  ws.binaryType = 'nodebuffer';
  const tcp = net.connect({ host: route.host, port: route.port });
  tcp.setNoDelay(true); // small packets in both directions; a game does not wait for Nagle

  let resolveDone!: (result: RelayResult) => void;
  const done = new Promise<RelayResult>((resolve) => { resolveDone = resolve; });

  // The timers are made before `finish`, which clears them, so that it never reads one that is not made yet. They
  // only fire later, when `finish` exists too.
  /** Runs until the server's protocol ID has arrived. */
  const connectTimer = setTimeout(() => finish(CloseCode.SERVER_UNREACHABLE, 'connect-timeout'), limits.connectTimeoutMs);
  let pongTimer: NodeJS.Timeout | undefined;
  let loginPingTimer: NodeJS.Timeout | undefined;
  const pingTimer = setInterval(() => {
    if (ws.readyState !== ws.OPEN) return;
    ws.ping();
    // Runs from the first ping that gets no answer, and is cancelled by any pong.
    pongTimer ??= setTimeout(() => cut('pong-timeout'), limits.pongTimeoutMs);
  }, limits.pingIntervalMs);

  /**
   * Ends the connection with `code`, for the reason `reason` (with the numbers `numbers` for the log): the TCP socket
   * is destroyed, and the WebSocket is closed with `code` unless the browser's side is the one that already ended.
   * Only the first call has any effect.
   */
  const finish = (code: number, reason: CloseReason, closeWebSocket = true, numbers?: Record<string, number | string>): void => {
    if (finished) return;
    finished = true;
    closeCode = code;
    why = reason;
    detail = numbers;
    clearTimeout(connectTimer);
    clearInterval(pingTimer);
    clearInterval(loginPingTimer);
    clearTimeout(pongTimer);
    held.length = 0;
    tcp.destroy();
    if (ws.isPaused) ws.resume(); // it must still read the browser's own close
    if (closeWebSocket && ws.readyState === ws.OPEN) ws.close(code);
  };

  /** Ends the connection of a browser that cannot be told: a close frame would wait behind what it never read. */
  const cut = (reason: CloseReason, numbers?: Record<string, number>): void => {
    if (finished) return;
    finish(ABNORMAL_CLOSURE, reason, false, numbers);
    ws.terminate();
  };

  /**
   * How the lock refuses the account this body names, with the account kept for the log: `'prereg'` or
   * `'maintenance'`; undefined when it may log in or the body names none. Only `true` lets it in (the string
   * 'maintenance' is truthy).
   */
  const refusedByLock = (body: Uint8Array): 'prereg' | 'maintenance' | undefined => {
    const account = certifierAccount(body);
    if (account === undefined) return undefined;
    const verdict = opts.allowAccount!(account);
    if (verdict === true) return undefined;
    if (verdict === 'maintenance') {
      maintenanceRefused = account;
      return 'maintenance';
    }
    preregRefused = account;
    return 'prereg';
  };
  let lockRefusal: 'prereg' | 'maintenance' | undefined;

  /** 2026-12-25 (diagnostics): keeps the account a certifier body names, once the allow-list and the lock let it pass. */
  const noteAccount = (body: Uint8Array): void => {
    if (route.role === 'certifier') account = certifierAccount(body) ?? account;
  };

  /** Passes a browser body to the server. Only once the protocol ID is known. */
  const forward = (body: Uint8Array): void => {
    if (!tcp.write(encodeClientFrame(body, protocolId!)) && !ws.isPaused) {
      ws.pause(); // the server is behind: what the browser sends waits in its own connection, not here
      tcp.once('drain', () => ws.resume());
    }
    bytesUp += body.byteLength;
  };

  const onServerBody = (body: Uint8Array): void => {
    if (protocolId !== undefined) {
      if (route.role === 'cache' && body.byteLength === 4 &&
        new DataView(body.buffer, body.byteOffset, body.byteLength).getUint32(0, true) === PacketType.KEEP_ALIVE) {
        if (ws.readyState === ws.OPEN) tcp.write(encodeClientFrame(encodeWorldKeepAlive(), protocolId));
        return; // the browser must not send a duplicate reply after resuming
      }
      ws.send(body, { binary: true });
      bytesDown += body.byteLength;
      if (ws.bufferedAmount > limits.maxUnsentBytes) cut('slow-link', { unsent: ws.bufferedAmount });
      return;
    }
    // The first body of a connection: the protocol ID, which is not for the browser.
    protocolId = readProtocolId(body);
    if (protocolId === undefined) {
      finish(CloseCode.BAD_SERVER_DATA, 'bad-server-data');
      return;
    }
    clearTimeout(connectTimer);
    if (opts.sendClientAddr && (route.role === 'certifier' || route.role === 'cache')) {
      tcp.write(encodeClientFrame(clientAddrPacket(route.role, opts.clientAddress), protocolId));
    }
    for (const early of held.splice(0)) forward(early);
    if (route.role === 'login') {
      // Neuz's 10s heartbeat; the login server expires clients after 90s without one.
      loginPingTimer = setInterval(() => {
        if (!finished && ws.readyState === ws.OPEN) tcp.write(encodeClientFrame(encodePing(Date.now()), protocolId!));
      }, 10_000);
    }
  };

  tcp.once('connect', () => { connected = true; });
  tcp.on('data', (chunk: Buffer) => {
    if (finished) return;
    let bodies: Uint8Array[];
    try {
      bodies = reader.push(chunk);
    } catch (error) {
      if (!(error instanceof ProtocolError)) throw error;
      finish(CloseCode.BAD_SERVER_DATA, 'bad-server-data');
      return;
    }
    for (const body of bodies) {
      if (finished) return;
      onServerBody(body);
    }
  });
  // Whatever way the server's side ends (an error, a clean end, even in the middle of a frame), that is the end:
  // a socket that cannot connect says so with an error, any other end shows as 'close'.
  tcp.on('error', () => finish(
    connected ? CloseCode.SERVER_CLOSED : CloseCode.SERVER_UNREACHABLE, connected ? 'server-closed' : 'unreachable',
  ));
  tcp.on('close', () => {
    finish(CloseCode.SERVER_CLOSED, 'server-closed');
    resolveDone({
      closeCode, why, bytesUp, bytesDown,
      ...(detail !== undefined ? { detail } : {}),
      ...(account !== undefined ? { account } : {}),
      ...(refused !== undefined ? { refused } : {}),
      ...(preregRefused !== undefined ? { preregRefused } : {}),
      ...(maintenanceRefused !== undefined ? { maintenanceRefused } : {}),
    });
  });

  ws.on('message', (data, isBinary) => {
    if (finished) return;
    const allowed = budget.allow();
    // 2026-12-25 (diagnostics): the run's packet types, counted with the budget's own run (a new run starts at 1)
    if (budget.run.packets === 1) typesOfRun.clear();
    if (isBinary) {
      const type = packetTypeOf(data as Buffer, route.role);
      countRunType(typesOfRun, type);
    }
    if (!allowed) {
      const run = budget.run;
      finish(CloseCode.LIMIT, 'rate', true, { run: run.packets, runMs: run.ms, pause: run.pauseMs, types: runTypes(typesOfRun) });
      return;
    }
    if (!isBinary) {
      finish(CloseCode.FORBIDDEN_PACKET, 'text-message');
      return;
    }
    const body = data as Buffer; // `binaryType` is 'nodebuffer'
    if (body.byteLength > limits.maxPacketBytes) {
      finish(CloseCode.LIMIT, 'too-big', true, { bytes: body.byteLength });
    } else if (isClientAddrPacket(body)) {
      finish(CloseCode.FORBIDDEN_PACKET, 'forbidden-packet');
    } else if (route.role === 'certifier' && (refused = checkCertifierPacket(body)) !== undefined) {
      // the certifier allow-list (website spec §3.5): only the browser's four packets, with checked names and hashes
      finish(CloseCode.FORBIDDEN_PACKET, 'certifier-refused');
    } else if (route.role === 'certifier' && opts.allowAccount !== undefined && (lockRefusal = refusedByLock(body)) !== undefined) {
      // the pre-registration lock, or maintenance: the certifier never sees the account; the player reads why in the
      // login box
      const closed = lockRefusal === 'maintenance';
      if (ws.readyState === ws.OPEN) ws.send(encodeErrorString(closed ? MAINTENANCE_TEXT : PREREG_ONLY_TEXT), { binary: true });
      finish(closed ? CloseCode.MAINTENANCE : CloseCode.PREREG_ONLY, lockRefusal);
    } else if (protocolId !== undefined) {
      noteAccount(body);
      forward(body);
    } else if (held.length < limits.maxHeldPackets) {
      noteAccount(body);
      held.push(new Uint8Array(body)); // a copy, so nothing else keeps the whole network chunk alive
    } else {
      finish(CloseCode.LIMIT, 'too-early');
    }
  });
  ws.on('pong', () => {
    clearTimeout(pongTimer);
    pongTimer = undefined;
  });
  // The browser left, or its connection broke or sent what `ws` will not take: the server side goes too. After an
  // error `ws` has sent its own close code and then reports 1006, so the code is taken from the error.
  ws.on('error', (error) => finish(closeCodeOfWsError(error), 'bad-frame', false));
  ws.on('close', (code) => finish(code, 'browser', false));

  return { done, replace: () => cut('replaced') };
}
