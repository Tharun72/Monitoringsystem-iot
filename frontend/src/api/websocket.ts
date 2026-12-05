import type { WsEnvelope } from '../types/api';

export type WsStatus = 'connecting' | 'connected' | 'reconnecting' | 'disconnected';

interface WsClientOptions {
  onMessage: (msg: WsEnvelope) => void;
  onStatusChange: (status: WsStatus, reconnected: boolean) => void;
}

export class ReconnectingWebSocket {
  private ws: WebSocket | null = null;
  private stopped = false;
  private attempt = 0;
  private hasConnectedOnce = false;
  private timer: number | null = null;
  private readonly opts: WsClientOptions;

  constructor(opts: WsClientOptions) {
    this.opts = opts;
  }

  connect(): void {
    this.stopped = false;
    this.openSocket();
  }

  close(): void {
    this.stopped = true;
    if (this.timer !== null) {
      window.clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.opts.onStatusChange('disconnected', false);
  }

  private openSocket(): void {
    if (this.stopped) return;
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${protocol}//${window.location.host}/ws`;

    this.opts.onStatusChange(this.hasConnectedOnce ? 'reconnecting' : 'connecting', false);

    try {
      const ws = new WebSocket(url);
      this.ws = ws;

      ws.onopen = () => {
        const wasReconnect = this.hasConnectedOnce;
        this.hasConnectedOnce = true;
        this.attempt = 0;
        this.opts.onStatusChange('connected', wasReconnect);
      };

      ws.onmessage = (ev) => {
        try {
          const parsed = JSON.parse(String(ev.data)) as WsEnvelope;
          if (parsed && typeof parsed.type === 'string') {
            this.opts.onMessage(parsed);
          }
        } catch {
          // Ignore malformed frame
        }
      };

      ws.onclose = () => {
        this.ws = null;
        if (!this.stopped) {
          this.scheduleReconnect();
        }
      };

      ws.onerror = () => {
        // onclose handles backoff reconnect
      };
    } catch {
      this.scheduleReconnect();
    }
  }

  private scheduleReconnect(): void {
    if (this.stopped) return;
    const delays = [1000, 2000, 4000, 8000, 15000];
    const delay = delays[Math.min(this.attempt, delays.length - 1)];
    this.attempt += 1;
    this.opts.onStatusChange('reconnecting', false);
    this.timer = window.setTimeout(() => this.openSocket(), delay);
  }
}
