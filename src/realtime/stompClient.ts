/**
 * Minimal STOMP 1.2 client over the platform WebSocket (no SockJS) — just what the backend's `/ws` needs:
 * CONNECT with a bearer token, SUBSCRIBE / UNSUBSCRIBE, SEND, heart-beats, auto-reconnect with re-subscribe.
 *
 * Why not @stomp/stompjs: its parser needs `TextDecoder`, which React Native doesn't provide, and RN's WebSocket
 * mangles the NULL byte that ends a frame. Here outgoing frames are sent as UTF-8 binary (keeps the NULL) and every
 * incoming WebSocket message is parsed as one frame, trailing NULL optional (Spring sends one frame per message).
 */

export type SocketStatus = 'idle' | 'connecting' | 'connected' | 'offline';

type Frame = { command: string; headers: Record<string, string>; body: string };
type Handler = (body: unknown, headers: Record<string, string>) => void;
type Sub = { id: string; destination: string; handler: Handler };

/** Why the server refused / closed us for good (no reconnect): e.g. SESSION_REPLACED, TOKEN_INVALID. */
export type AuthFailure = { code: string; message: string };

const HEARTBEAT_MS = 10_000;
/** No frame (not even a heart-beat) for this long → the connection is dead. */
const SILENCE_MS = 25_000;
const BACKOFF_MS = [1_000, 2_000, 5_000, 10_000, 20_000, 30_000];
/** Close code the server uses after a session is replaced / ended. */
const CLOSE_SESSION_ENDED = 4001;

function utf8(s: string): ArrayBuffer {
  if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(s).buffer as ArrayBuffer;
  const out: number[] = [];
  for (let i = 0; i < s.length; i++) {
    let c = s.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length) c = 0x10000 + ((c - 0xd800) << 10) + (s.charCodeAt(++i) - 0xdc00);
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  return new Uint8Array(out).buffer;
}

function fromUtf8(buf: ArrayBuffer): string {
  if (typeof TextDecoder !== 'undefined') return new TextDecoder().decode(buf);
  const b = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < b.length; ) {
    const c = b[i++];
    let cp = c;
    if (c >= 0xf0) cp = ((c & 7) << 18) | ((b[i++] & 63) << 12) | ((b[i++] & 63) << 6) | (b[i++] & 63);
    else if (c >= 0xe0) cp = ((c & 15) << 12) | ((b[i++] & 63) << 6) | (b[i++] & 63);
    else if (c >= 0xc0) cp = ((c & 31) << 6) | (b[i++] & 63);
    s += String.fromCodePoint(cp);
  }
  return s;
}

const escapeHeader = (v: string) => v.replace(/\\/g, '\\\\').replace(/\r/g, '\\r').replace(/\n/g, '\\n').replace(/:/g, '\\c');
const unescapeHeader = (v: string) => v.replace(/\\(.)/g, (_, ch: string) => ({ r: '\r', n: '\n', c: ':', '\\': '\\' })[ch] ?? ch);

function encode(command: string, headers: Record<string, string>, body = ''): ArrayBuffer {
  const escape = command !== 'CONNECT'; // STOMP 1.2: no escaping in CONNECT / CONNECTED
  // each header line ends with \n, then ONE blank line; a frame without headers (DISCONNECT) must not get an extra
  // blank line — the server would read it as a body ("DISCONNECT shouldn't have a payload")
  const head = Object.entries(headers)
    .map(([k, v]) => `${k}:${escape ? escapeHeader(v) : v}\n`)
    .join('');
  return utf8(`${command}\n${head}\n${body}\0`);
}

/** One frame per WebSocket message; null for heart-beats (just EOLs). */
function parse(raw: string): Frame | null {
  const data = raw.replace(/^(\r?\n)+/, '');
  if (!data) return null;
  const end = data.indexOf('\0');
  const frame = end >= 0 ? data.slice(0, end) : data;
  const split = frame.search(/\r?\n\r?\n/);
  const head = split >= 0 ? frame.slice(0, split) : frame;
  const body = split >= 0 ? frame.slice(split).replace(/^\r?\n\r?\n/, '') : '';
  const [command, ...lines] = head.split(/\r?\n/);
  const headers: Record<string, string> = {};
  for (const line of lines) {
    const i = line.indexOf(':');
    if (i <= 0) continue;
    const k = line.slice(0, i);
    // first occurrence wins (STOMP 1.2)
    if (!(k in headers)) headers[k] = command === 'CONNECTED' ? line.slice(i + 1) : unescapeHeader(line.slice(i + 1));
  }
  return { command, headers, body };
}

export class StompClient {
  private ws: WebSocket | null = null;
  private url = '';
  private token: string | null = null;
  private subs = new Map<string, Sub>();
  private seq = 0;
  private attempt = 0;
  private stopped = true;
  private beat: ReturnType<typeof setInterval> | null = null;
  private watchdog: ReturnType<typeof setInterval> | null = null;
  private retry: ReturnType<typeof setTimeout> | null = null;
  private lastSeen = 0;
  private statusListeners = new Set<(s: SocketStatus) => void>();
  status: SocketStatus = 'idle';
  /** Called when the server refuses the token / ends the session (no reconnect after that). */
  onAuthFailure: ((f: AuthFailure) => void) | null = null;

  /** Connect (or reconnect with a new token). Subscriptions survive reconnects. */
  start(url: string, token: string) {
    if (!this.stopped && this.url === url && this.token === token) return;
    this.stop();
    this.url = url;
    this.token = token;
    this.stopped = false;
    this.attempt = 0;
    this.open();
  }

  /** Disconnect for good (sign out). Subscriptions are kept for the next start. */
  stop() {
    this.stopped = true;
    this.clearTimers();
    if (this.ws) {
      try {
        if (this.status === 'connected') this.ws.send(encode('DISCONNECT', {}));
        this.ws.close();
      } catch {
        // already closed
      }
    }
    this.ws = null;
    this.setStatus('idle');
  }

  /** App back in the foreground: reconnect now instead of waiting for the back-off. */
  wake() {
    if (this.stopped || this.status === 'connected' || this.status === 'connecting') return;
    if (this.retry) clearTimeout(this.retry);
    this.retry = null;
    this.attempt = 0;
    this.open();
  }

  /** Listen to a destination; returns the unsubscribe function. */
  subscribe(destination: string, handler: Handler): () => void {
    const id = `sub-${++this.seq}`;
    this.subs.set(id, { id, destination, handler });
    if (this.status === 'connected') this.write('SUBSCRIBE', { id, destination, ack: 'auto' });
    return () => {
      this.subs.delete(id);
      if (this.status === 'connected') this.write('UNSUBSCRIBE', { id });
    };
  }

  /** SEND a JSON body to an /app destination; dropped when not connected (callers send fresh data next time). */
  send(destination: string, body?: unknown): boolean {
    if (this.status !== 'connected') return false;
    return this.write('SEND', { destination, 'content-type': 'application/json' }, body === undefined ? '' : JSON.stringify(body));
  }

  onStatus(fn: (s: SocketStatus) => void): () => void {
    this.statusListeners.add(fn);
    return () => this.statusListeners.delete(fn);
  }

  // ------------------------------------------------------------------ internals

  private open() {
    if (this.stopped || !this.token) return;
    this.setStatus('connecting');
    let ws: WebSocket;
    try {
      ws = new WebSocket(this.url);
    } catch {
      this.scheduleReconnect();
      return;
    }
    ws.binaryType = 'arraybuffer';
    this.ws = ws;

    ws.onopen = () => {
      if (ws !== this.ws) return;
      this.lastSeen = Date.now();
      const host = this.url.replace(/^wss?:\/\//, '').split(/[/:]/)[0];
      ws.send(encode('CONNECT', { 'accept-version': '1.2', host, 'heart-beat': `${HEARTBEAT_MS},${HEARTBEAT_MS}`, Authorization: `Bearer ${this.token}` }));
    };
    ws.onmessage = (ev) => {
      if (ws !== this.ws) return;
      this.lastSeen = Date.now();
      const raw = typeof ev.data === 'string' ? ev.data : fromUtf8(ev.data as ArrayBuffer);
      const frame = parse(raw);
      if (frame) this.handle(frame);
    };
    ws.onclose = (ev) => {
      if (ws !== this.ws) return;
      this.ws = null;
      this.clearTimers();
      if (ev.code === CLOSE_SESSION_ENDED) {
        // the server already sent the reason on /user/queue/session; never reconnect with this token
        this.stopped = true;
        this.setStatus('idle');
        this.onAuthFailure?.({ code: ev.reason || 'SESSION_ENDED', message: '' });
        return;
      }
      this.scheduleReconnect();
    };
    ws.onerror = () => {
      // onclose follows
    };
  }

  private handle(frame: Frame) {
    switch (frame.command) {
      case 'CONNECTED':
        this.attempt = 0;
        this.setStatus('connected');
        this.startHeartbeats(frame.headers['heart-beat']);
        for (const s of this.subs.values()) this.write('SUBSCRIBE', { id: s.id, destination: s.destination, ack: 'auto' });
        return;
      case 'MESSAGE': {
        const sub = this.subs.get(frame.headers.subscription);
        if (!sub) return;
        let body: unknown = frame.body;
        try {
          body = frame.body ? JSON.parse(frame.body) : null;
        } catch {
          // plain text body
        }
        try {
          sub.handler(body, frame.headers);
        } catch (e) {
          console.warn('[ws] handler failed', sub.destination, e);
        }
        return;
      }
      case 'ERROR': {
        // e.g. "SESSION_REPLACED: …" / "TOKEN_INVALID: …" on CONNECT → stop; anything else → reconnect
        const msg = frame.headers.message ?? frame.body ?? '';
        const code = msg.split(':')[0].trim();
        const refused = /^FORBIDDEN: subscription to (\S+)/.exec(msg);
        if (refused) {
          // a destination this account may not read: forget it (else every reconnect would hit it again)
          console.warn('[ws] subscription refused', refused[1]);
          for (const [id, s] of this.subs) if (s.destination === refused[1]) this.subs.delete(id);
          this.ws?.close();
          return;
        }
        if (/^(SESSION_REPLACED|SESSION_ENDED|TOKEN_INVALID)/.test(code)) {
          this.stopped = true;
          this.ws?.close();
          this.setStatus('idle');
          this.onAuthFailure?.({ code, message: msg.slice(code.length + 1).trim() });
        } else {
          console.warn('[ws] server error', msg);
          this.ws?.close();
        }
        return;
      }
      default:
    }
  }

  private write(command: string, headers: Record<string, string>, body = ''): boolean {
    try {
      this.ws?.send(encode(command, headers, body));
      return true;
    } catch {
      return false;
    }
  }

  private startHeartbeats(serverBeat: string | undefined) {
    const [sx, sy] = (serverBeat ?? '0,0').split(',').map((n) => Number(n) || 0);
    if (sy > 0) {
      const every = Math.max(HEARTBEAT_MS, sy);
      this.beat = setInterval(() => {
        try {
          this.ws?.send('\n');
        } catch {
          // closed
        }
      }, every);
    }
    if (sx > 0) {
      this.watchdog = setInterval(() => {
        if (Date.now() - this.lastSeen > Math.max(SILENCE_MS, sx * 2.5)) this.ws?.close();
      }, 5_000);
    }
  }

  private scheduleReconnect() {
    if (this.stopped) return;
    this.setStatus('offline');
    const wait = BACKOFF_MS[Math.min(this.attempt++, BACKOFF_MS.length - 1)];
    this.retry = setTimeout(() => {
      this.retry = null;
      this.open();
    }, wait);
  }

  private clearTimers() {
    if (this.beat) clearInterval(this.beat);
    if (this.watchdog) clearInterval(this.watchdog);
    if (this.retry) clearTimeout(this.retry);
    this.beat = this.watchdog = this.retry = null;
  }

  private setStatus(s: SocketStatus) {
    if (this.status === s) return;
    this.status = s;
    for (const fn of this.statusListeners) fn(s);
  }
}
