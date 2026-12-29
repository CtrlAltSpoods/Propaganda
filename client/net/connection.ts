/** The WebSocket to the game server: hello, pings, and reconnecting. */
import { PROTOCOL_VERSION, type ClientMsg, type ServerMsg } from '../../shared/protocol.ts';
import type { ServerClock } from './clock.ts';

export type ConnectionState = 'online' | 'connecting' | 'offline';

export interface ConnectionOptions {
  clock: ServerClock;
  onMessage(msg: ServerMsg): void;
  /** A binary frame: voice. */
  onBinary?(data: ArrayBuffer): void;
  onState(state: ConnectionState): void;
}

export interface Connection {
  readonly state: ConnectionState;
  /** Opens the socket and keeps it open. */
  start(): void;
  /** Closes it and stops reconnecting. */
  stop(): void;
  /** False when the message could not be sent. */
  send(msg: ClientMsg): boolean;
  /** Sends a binary frame: voice. Dropped while the socket is busy, as late sound is worth nothing. */
  sendBinary(data: Uint8Array): boolean;
}

const PING_MS = 2000;
/** About two seconds of one voice. */
const MAX_VOICE_BACKLOG = 8192;

export function createConnection(opts: ConnectionOptions): Connection {
  let ws: WebSocket | null = null;
  let state: ConnectionState = 'offline';
  let wanted = false;
  let retry = 0;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let pingTimer: ReturnType<typeof setInterval> | undefined;

  const setState = (s: ConnectionState) => {
    if (s === state) return;
    state = s;
    opts.onState(s);
  };

  const raw = (msg: ClientMsg): boolean => {
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    ws.send(JSON.stringify(msg));
    return true;
  };

  const ping = () => raw({ t: 'ping', at: opts.clock.localNow() });

  function open(): void {
    clearTimeout(retryTimer);
    if (!wanted || ws) return;
    setState('connecting');
    const socket = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
    ws = socket;
    socket.binaryType = 'arraybuffer';
    socket.onopen = () => raw({ t: 'hello', v: PROTOCOL_VERSION });
    socket.onmessage = (ev) => {
      if (socket !== ws) return;
      if (typeof ev.data !== 'string') {
        if (ev.data instanceof ArrayBuffer) opts.onBinary?.(ev.data);
        return;
      }
      let msg: ServerMsg;
      try {
        msg = JSON.parse(ev.data) as ServerMsg;
      } catch {
        return;
      }
      if (msg.t === 'welcome') {
        retry = 0;
        opts.clock.welcome(msg.now);
        setState('online');
        // A few quick pings settle the clock; then a slow beat keeps it right.
        clearInterval(pingTimer);
        ping();
        setTimeout(ping, 250);
        setTimeout(ping, 600);
        pingTimer = setInterval(ping, PING_MS);
      } else if (msg.t === 'pong') {
        opts.clock.pong(msg.at, msg.now);
      }
      opts.onMessage(msg);
    };
    socket.onclose = () => {
      if (socket !== ws) return;
      ws = null;
      clearInterval(pingTimer);
      if (!wanted) return setState('offline');
      setState('connecting');
      const wait = Math.min(8000, 500 * 2 ** retry++) * (0.75 + Math.random() * 0.5);
      retryTimer = setTimeout(open, wait);
    };
    socket.onerror = () => socket.close();
  }

  return {
    get state() {
      return state;
    },
    start() {
      wanted = true;
      open();
    },
    stop() {
      wanted = false;
      clearTimeout(retryTimer);
      clearInterval(pingTimer);
      const socket = ws;
      ws = null;
      socket?.close();
      setState('offline');
    },
    send(msg) {
      return state === 'online' && raw(msg);
    },
    sendBinary(data) {
      if (state !== 'online' || !ws || ws.readyState !== WebSocket.OPEN || ws.bufferedAmount > MAX_VOICE_BACKLOG) return false;
      ws.send(data as Uint8Array<ArrayBuffer>);
      return true;
    },
  };
}
