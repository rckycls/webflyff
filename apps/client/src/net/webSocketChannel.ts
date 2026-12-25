import type { OpenChannel, PacketChannel } from './PacketChannel';

/** 2026-12-12 (lag batch 1): how long a WebSocket has to open; a phone on a dead network can wait minutes otherwise. */
export const CONNECT_TIMEOUT_MS = 15_000;

/**
 * The browser's way to reach a game server: one WebSocket per server connection, at
 * `<gatewayUrl>/connect/<address>:<port>`, each binary message one packet body.
 *
 * 2026-12-14 (lag and reconnect batch 2): the address ends with `?s=<page>&n=<number>&k=<numbers in use>`, so that the
 * gateway ends at once what this page left behind on a dead network (the gateway's `pageConnection`); an older gateway
 * ignores it.
 */
/** A page's random id (32 hex characters): its gateway connections carry it, and its reports its first 8 (diag/). */
export function newPageId(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function openWebSocketChannel(gatewayUrl: string, page = newPageId()): OpenChannel {
  const base = gatewayUrl.replace(/\/+$/, '');
  // `page` is not kept for the next load: a copied tab would have the same id, and the two would end each other's connections.
  let opens = 0;
  const inUse = new Set<number>();
  return (target) => new Promise<PacketChannel>((resolve, reject) => {
    const number = ++opens;
    const socket = new WebSocket(`${base}/connect/${target}?s=${page}&n=${number}&k=${[...inUse].slice(-16).join('.')}`);
    inUse.add(number);
    socket.binaryType = 'arraybuffer';
    const channel: PacketChannel = {
      // A send after the socket began closing has nowhere to go; the owner learns of the close through `onClose`.
      // `slice()` copies into a plain ArrayBuffer, the only kind `send` accepts; `body`'s type also allows a shared one.
      send(body) {
        if (socket.readyState === WebSocket.OPEN) socket.send(body.slice());
      },
      waiting: () => socket.bufferedAmount,
      close() {
        inUse.delete(number);
        socket.close();
      },
      onPacket: () => {},
      onClose: () => {},
    };
    let opened = false;
    const timer = setTimeout(() => {
      inUse.delete(number);
      reject(new Error('the gateway did not answer in time'));
      socket.close();
    }, CONNECT_TIMEOUT_MS);
    socket.onopen = () => {
      opened = true;
      clearTimeout(timer);
      resolve(channel);
    };
    socket.onmessage = (event) => {
      // The gateway sends binary messages only.
      if (event.data instanceof ArrayBuffer) channel.onPacket(new Uint8Array(event.data));
    };
    // A socket that fails before it opens is over, so the wait ends at the error. A browser follows the error with a
    // close event, but WebKit on Windows (Playwright's WebKit build) never does; the promise settles once either way.
    socket.onerror = () => {
      clearTimeout(timer);
      if (opened) return;
      inUse.delete(number);
      reject(new Error('the gateway could not be reached'));
    };
    socket.onclose = (event) => {
      clearTimeout(timer);
      inUse.delete(number);
      // A socket that never opened is a gateway that could not be reached, or that refused the upgrade (an origin it
      // does not allow, a path it does not serve); the browser reports both as code 1006.
      if (opened) channel.onClose(event.code);
      else reject(new Error(`the gateway could not be reached (close code ${event.code})`));
    };
  });
}
