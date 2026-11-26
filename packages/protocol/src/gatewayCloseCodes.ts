/**
 * The WebSocket close codes the gateway ends a connection with (spec section 4.3). The browser client turns each
 * into a plain message. Codes below 4000 are the WebSocket protocol's own (a normal close, a vanished browser).
 */
export const CloseCode = {
  /** The TCP connection to the server failed or did not complete in time. */
  SERVER_UNREACHABLE: 4001,
  /** The server ended the TCP connection, even in the middle of a frame. */
  SERVER_CLOSED: 4002,
  /** The destination is not in the gateway's route table. */
  NOT_ALLOWED: 4003,
  /** A browser packet was too big, too frequent, or too many arrived before the server's protocol ID. */
  LIMIT: 4004,
  /** The server's bytes were not valid frames, or its first packet was not a protocol ID. */
  BAD_SERVER_DATA: 4005,
  /** The browser sent a packet only the gateway may send, or a text message. */
  FORBIDDEN_PACKET: 4006,
  /** Too many connections from one address. */
  TOO_MANY_CONNECTIONS: 4007,
  /** Too many new connections from one address in the last minute. */
  TOO_MANY_NEW_CONNECTIONS: 4008,
  /** The gateway already has as many open connections as it takes in all. */
  GATEWAY_FULL: 4009,
  /** The pre-registration lock is on and the account is not on its list. The gateway sends `PREREG_ONLY_TEXT` first. */
  PREREG_ONLY: 4010,
  /** 2026-11-26: the game is closed for maintenance and the account is not on the list. `MAINTENANCE_TEXT` comes first. */
  MAINTENANCE: 4011,
} as const;

export type CloseCode = (typeof CloseCode)[keyof typeof CloseCode];

/** What a player the pre-registration lock refuses is told in the login error box (ERROR_STRING, then close 4010). */
export const PREREG_ONLY_TEXT = "Pre-registration only: the server isn't open yet.";

/** What a player is told while the game is closed for maintenance (ERROR_STRING, then close 4011). */
export const MAINTENANCE_TEXT = 'The server is down for maintenance. Please try again in a little while.';
