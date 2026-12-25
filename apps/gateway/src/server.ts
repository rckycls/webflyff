import http from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Duplex } from 'node:stream';
import { WebSocketServer, type WebSocket } from 'ws';
import { CloseCode, deviceClass } from '@flyffweb/protocol';
import { resolveClientAddress, shownAddress } from './clientAddress';
import type { GatewayConfig } from './config';
import { AddressCounter, AddressRate } from './limits';
import { consoleLogger, type Logger } from './log';
import { RefusalLog, type RefusalReason } from './refusalLog';
import { startRelay, type RelayResult } from './relay';

/** The window of `maxNewConnectionsPerAddressPerMinute`. */
const NEW_CONNECTIONS_WINDOW_MS = 60000;

export interface Gateway {
  /** The port the gateway listens on; the one the system picked when the config asked for 0. */
  port: number;
  /**
   * Stops listening, cuts every open connection, TCP side included, and resolves once all of them are gone.
   * Browsers see a connection that broke (1006), not a close. Safe to call twice.
   */
  close(): Promise<void>;
}

/**
 * What a browser asks for: `/connect/<address>:<port>` of the server it wants, as the servers advertise it. The
 * address may only be letters, digits, dots and hyphens (the servers hand out dotted IPv4): the route is written into
 * the log as the browser asked for it, so it must not be able to hold a space or a line break.
 */
const CONNECT_PATH = /^\/connect\/([A-Za-z0-9.-]{1,253}:\d{1,5})$/;

/** The `address:port` a request URL names (URI-decoded; a query string is ignored), or `undefined` for any other URL. */
function requestedRoute(url: string | undefined): string | undefined {
  if (url === undefined) return undefined;
  let path: string;
  try {
    path = decodeURIComponent(url.split('?', 1)[0]!);
  } catch {
    return undefined; // not valid percent-encoding
  }
  return CONNECT_PATH.exec(path)?.[1];
}

/**
 * Which page a connection belongs to (2026-12-14, lag and reconnect batch 2), from the query the client adds:
 * `s` a random id the page made when it loaded, `n` the number of this connection of the page, `k` the numbers of the
 * older ones it still uses. A phone that loses its network leaves connections the gateway would hold until the pong
 * timeout, and the account server refuses the login again while they are there; the page says itself which are over.
 * The id is random, so nobody can end another player's connections. A client without it works as before.
 */
export interface PageConnection {
  page: string;
  number: number;
  inUse: ReadonlySet<number>;
}

export function pageConnection(url: string | undefined): PageConnection | undefined {
  const query = /^[^?]*\?s=([0-9a-f]{32})&n=(\d{1,6})&k=((?:\d{1,6}(?:\.\d{1,6}){0,15})?)$/.exec(url ?? '');
  if (query === null) return undefined;
  const inUse = query[3] === '' ? [] : query[3]!.split('.').map(Number);
  return { page: query[1]!, number: Number(query[2]), inUse: new Set(inUse) };
}

/** Answers an upgrade request with an HTTP error and hangs up, so the connection never becomes a WebSocket. */
function refuse(socket: Duplex, status: 400 | 403 | 404): void {
  socket.on('error', () => {}); // the browser may be gone already; nothing is left to tell
  socket.once('finish', () => socket.destroy());
  socket.end(`HTTP/1.1 ${status} ${http.STATUS_CODES[status]}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
}

/**
 * 2026-12-25 (diagnostics): what a connection's lines say besides its address and route: the first 8 characters of its
 * page's random id (`pageConnection`; enough to tell a page's connections, too few to end another page's) and the
 * browser's kind (`deviceClass`, a word from fixed lists, never the header). Each is left out when the browser sent none.
 */
const tagsOf = (from: PageConnection | undefined, device: string | undefined): string =>
  (from === undefined ? '' : ` page=${from.page.slice(0, 8)}`) + (device === undefined ? '' : ` dev=${device}`);

const closeLine = (address: string, routeKey: string, result: RelayResult, ms: number, tags: string): string =>
  `close ${address} ${routeKey} code=${result.closeCode} up=${result.bytesUp} down=${result.bytesDown} why=${result.why}` +
  Object.entries(result.detail ?? {}).map(([name, value]) => ` ${name}=${value}`).join('') +
  ` ms=${ms}${tags}${result.account === undefined ? '' : ` account=${result.account}`}`;

/**
 * Starts the gateway: an HTTP server whose WebSocket upgrades are relayed to FlyFF servers (spec section 4.2).
 *
 * An upgrade request is refused before the upgrade when its `Origin` is missing or not in `allowedOrigins` (403),
 * when the path is not `/connect/<address>:<port>` (404) or when the player's address cannot be told (400). Past
 * that the WebSocket opens, and is closed again, in this order of checks, with:
 * - 4003 when `<address>:<port>` is not in the route table;
 * - 4009 when the gateway already has `maxConnections` open connections;
 * - 4007 when the player's address already has `maxConnectionsPerAddress` of them;
 * - 4008 when the player's address has made `maxNewConnectionsPerAddressPerMinute` in the last 60 seconds.
 * 2026-12-14: before those counts, the older connections the same page no longer uses are ended (`pageConnection`,
 * `why=replaced`).
 * Anything else is relayed (`startRelay`), and only such a connection counts towards those limits: a refused one
 * never reaches a server.
 *
 * Writes to `log` one line when a relay starts, `open <address> <routeKey>`, and one when it ends,
 * `close <address> <routeKey> code=<code> up=<bytes> down=<bytes> why=<reason>`, the reason (`CloseReason`) followed
 * by its numbers when it has some: `why=rate run=<packets> runMs=<ms> pause=<ms>`, `why=too-big bytes=<bytes>`, `why=slow-link unsent=<bytes>`
 * (2026-12-10). 2026-12-25 (diagnostics): the open line ends with ` page=<8 characters> dev=<system>-<browser>` when the
 * browser sent them (`tagsOf`); the close line with ` ms=<how long it was open>`, the same two, and on a certifier route
 * ` account=<name>` of the login passed on; a rate cut also says ` types=<type>:<count>,...`, the packet types of its run.
 * Every refusal goes to a `RefusalLog`, which
 * writes `refused <address> <reason>` once per address and reason a minute and sums the rest. Nothing a packet
 * holds is ever logged, because the password hash is in those, and nothing else a browser sent either: not its
 * origin, path or route (the page id and the device word above are checked or made here). The exceptions are an account
 * the certifier takes (above) and the account the pre-registration lock refuses (`allowAccount`):
 * `prereg-refused <address> account=<name>` (`maintenance-refused` while the game is closed for maintenance), one line
 * for every attempt. The certifier allow-list has checked the name before (1 to 32 printable characters, no space),
 * so it cannot break the line.
 */
export async function startGateway(
  config: GatewayConfig,
  log: Logger = consoleLogger,
  options: { allowAccount?: (account: string) => boolean | 'maintenance' } = {},
): Promise<Gateway> {
  const { limits } = config;
  const counter = new AddressCounter(limits.maxConnectionsPerAddress);
  const rate = new AddressRate(limits.maxNewConnectionsPerAddressPerMinute, NEW_CONNECTIONS_WINDOW_MS);
  const refusals = new RefusalLog(log);
  /** Connections that passed every check, until their relay is over. */
  let open = 0;
  // One byte of room over the largest packet: a packet that is one byte too big reaches the relay, which answers it
  // with 4004; anything longer is cut by `ws` itself, which closes with 1009.
  const wss = new WebSocketServer({ noServer: true, maxPayload: limits.maxPacketBytes + 1 });
  /** Every relay, from its start until its close line is written and its slot given back. */
  const relays = new Set<Promise<void>>();
  /** The relays of each page that names itself (`pageConnection`), by connection number. */
  const pages = new Map<string, Map<number, () => void>>();

  const server = http.createServer((_request, response) => {
    response.writeHead(404, { Connection: 'close', 'Content-Length': 0 }).end();
  });

  const onConnection = (ws: WebSocket, routeKey: string, address: string, from: PageConnection | undefined, device: string | undefined): void => {
    ws.on('error', () => {}); // `ws` closes the connection after an error by itself; this keeps it from throwing
    const refuseWith = (code: number, reason: RefusalReason): void => {
      refusals.refused(address, reason);
      ws.close(code);
    };
    if (!Object.hasOwn(config.routes, routeKey)) return refuseWith(CloseCode.NOT_ALLOWED, 'route');
    if (from !== undefined) {
      for (const [number, replace] of [...pages.get(from.page) ?? []]) {
        if (number < from.number && !from.inUse.has(number)) replace();
      }
    }
    if (open >= limits.maxConnections) return refuseWith(CloseCode.GATEWAY_FULL, 'full');
    if (!counter.acquire(address)) return refuseWith(CloseCode.TOO_MANY_CONNECTIONS, 'per-address');
    if (!rate.allow(address)) {
      counter.release(address);
      return refuseWith(CloseCode.TOO_MANY_NEW_CONNECTIONS, 'rate');
    }
    open++;
    const giveBack = (): void => {
      open--;
      counter.release(address);
    };

    let relay: ReturnType<typeof startRelay>;
    try {
      relay = startRelay(ws, {
        route: config.routes[routeKey]!,
        clientAddress: address,
        sendClientAddr: config.sendClientAddr,
        limits,
        ...(options.allowAccount !== undefined ? { allowAccount: options.allowAccount } : {}),
      });
    } catch (error) {
      // Not a case a browser can cause, but it must not leave the slots taken or throw out of the upgrade listener.
      giveBack();
      console.error(`gateway: could not start a relay for ${address} ${routeKey}: ${(error as Error).message}`);
      ws.close(1011); // internal error
      return;
    }
    const tags = tagsOf(from, device);
    const openedAt = Date.now();
    log.info(`open ${address} ${routeKey}${tags}`);
    if (from !== undefined) {
      const mine = pages.get(from.page) ?? new Map<number, () => void>();
      pages.set(from.page, mine.set(from.number, relay.replace));
    }
    const life = relay.done.then((result) => {
      giveBack();
      const mine = from === undefined ? undefined : pages.get(from.page);
      if (mine?.get(from!.number) === relay.replace) mine.delete(from!.number);
      if (mine?.size === 0) pages.delete(from!.page);
      // the certifier allow-list's reason (website spec §3.5): a word, never what the packet held
      if (result.refused !== undefined) log.info(`forbidden ${address} ${routeKey} ${result.refused}`);
      if (result.preregRefused !== undefined) log.info(`prereg-refused ${address} account=${result.preregRefused}`);
      if (result.maintenanceRefused !== undefined) log.info(`maintenance-refused ${address} account=${result.maintenanceRefused}`);
      log.info(closeLine(address, routeKey, result, Date.now() - openedAt, tags));
      relays.delete(life);
    });
    relays.add(life);
  };

  server.on('upgrade', (request, socket, head) => {
    // Worked out first, so that a refusal before the upgrade can name it too.
    const address = resolveClientAddress(request.socket.remoteAddress, request.headers['x-forwarded-for'], config.trustedProxies);
    const refuseUpgrade = (status: 400 | 403 | 404, reason: RefusalReason): void => {
      refusals.refused(shownAddress(address, request.socket.remoteAddress), reason);
      refuse(socket, status);
    };
    const origin = request.headers.origin;
    if (origin === undefined || !config.allowedOrigins.includes(origin)) return refuseUpgrade(403, 'origin');
    const routeKey = requestedRoute(request.url);
    if (routeKey === undefined) return refuseUpgrade(404, 'path');
    if (address === undefined) return refuseUpgrade(400, 'address');
    const device = deviceClass(request.headers['user-agent']);
    wss.handleUpgrade(request, socket, head, (ws) => onConnection(ws, routeKey, address, pageConnection(request.url), device));
  });

  try {
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(config.listen.port, config.listen.host, () => {
        server.off('error', reject);
        // Once listening, an error (an accept that fails for lack of file handles, say) is no reason to stop serving.
        server.on('error', (error) => console.error(`gateway: server error: ${error.message}`));
        resolve();
      });
    });
  } catch (error) {
    refusals.close(); // its period timer would outlive a gateway that never started
    throw error;
  }

  let closing: Promise<void> | undefined;
  return {
    port: (server.address() as AddressInfo).port,
    close() {
      closing ??= (async () => {
        const stopped = new Promise<void>((resolve) => server.close(() => resolve())); // calls back once every connection is gone
        server.closeAllConnections(); // requests that are not upgrades, idle ones included
        for (const ws of wss.clients) ws.terminate(); // each one ends its relay, which destroys the TCP side
        wss.close();
        await Promise.all(relays);
        await stopped;
        refusals.close(); // writes the repeat lines still pending
      })();
      return closing;
    },
  };
}
