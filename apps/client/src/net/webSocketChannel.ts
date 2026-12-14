import type { OpenChannel, PacketChannel } from './PacketChannel';

/** 2026-12-12 (lag batch 1): how long a WebSocket has to open; a phone on a dead network can wait minutes otherwise. */
export const CONNECT_TIMEOUT_MS = 15_000;

/**
 * The browser's way to reach a game server: one WebSocket per server connection, at
 * `<gatewayUrl>/connect/<address>:<port>`, each binary message one packet body.
 */
export function openWebSocketChannel(gatewayUrl: string): OpenChannel {
  const base = gatewayUrl.replace(/\/+$/, '');
  return (target) => new Promise<PacketChannel>((resolve, reject) => {
    const socket = new WebSocket(`${base}/connect/${target}`);
    socket.binaryType = 'arraybuffer';
    const channel: PacketChannel = {
      // A send after the socket began closing has nowhere to go; the owner learns of the close through `onClose`.
      // `slice()` copies into a plain ArrayBuffer, the only kind `send` accepts; `body`'s type also allows a shared one.
      send(body) {
        if (socket.readyState === WebSocket.OPEN) socket.send(body.slice());
      },
      close() {
        socket.close();
      },
      onPacket: () => {},
      onClose: () => {},
    };
    let opened = false;
    const timer = setTimeout(() => {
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
      if (!opened) reject(new Error('the gateway could not be reached'));
    };
    socket.onclose = (event) => {
      clearTimeout(timer);
      // A socket that never opened is a gateway that could not be reached, or that refused the upgrade (an origin it
      // does not allow, a path it does not serve); the browser reports both as code 1006.
      if (opened) channel.onClose(event.code);
      else reject(new Error(`the gateway could not be reached (close code ${event.code})`));
    };
  });
}
