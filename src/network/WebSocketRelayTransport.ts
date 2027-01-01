import type {
  IMultiplayerTransport,
  InviteRoomRole,
  LockstepWireMessage,
} from '@/types';
import { normalizeInviteCode } from './InviteCode';

function parseWireMessage(raw: string): LockstepWireMessage | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return null;
    const obj = parsed as Record<string, unknown>;
    if (typeof obj.type !== 'string') return null;
    return obj as unknown as LockstepWireMessage;
  } catch {
    return null;
  }
}

export const DEFAULT_PAGES_RELAY_ORIGIN = 'wss://relay.puppygo.dpdns.org';

export interface RelayLocationLike {
  readonly protocol: string;
  readonly host: string;
  readonly hostname?: string;
}

function isDefaultPagesRelayHost(hostname: string): boolean {
  const normalized = hostname.trim().toLowerCase().replace(/\.$/, '');
  if (normalized.length === 0) return false;
  return (
    normalized === 'play.puppygo.dpdns.org' ||
    (normalized.endsWith('.pages.dev') && normalized.length > '.pages.dev'.length)
  );
}

export function resolveRelayWebSocketUrl(
  relayUrl: string,
  inviteCode: string,
  role: InviteRoomRole,
  locationOverride?: RelayLocationLike | null,
): string {
  const safeCode = normalizeInviteCode(inviteCode);
  const rawTrimmed = relayUrl.trim();
  const trimmed = rawTrimmed.replace(/\/+$/, '');
  if (trimmed.startsWith('ws://') || trimmed.startsWith('wss://')) {
    return `${trimmed}/api/room/${safeCode}?role=${role}`;
  }
  if (trimmed.startsWith('https://')) {
    return `wss://${trimmed.slice('https://'.length)}/api/room/${safeCode}?role=${role}`;
  }
  if (trimmed.startsWith('http://')) {
    return `ws://${trimmed.slice('http://'.length)}/api/room/${safeCode}?role=${role}`;
  }
  if (trimmed.length > 0 && !trimmed.startsWith('/')) {
    return `wss://${trimmed}/api/room/${safeCode}?role=${role}`;
  }

  const loc =
    locationOverride !== undefined
      ? locationOverride
      : typeof window !== 'undefined' && window.location
        ? window.location
        : null;

  if (loc) {
    const rawHostname =
      loc.hostname && loc.hostname.trim().length > 0
        ? loc.hostname
        : loc.host.startsWith('[')
          ? loc.host
          : (loc.host.split(':')[0] ?? '');
    if (rawTrimmed.length === 0 && isDefaultPagesRelayHost(rawHostname)) {
      return `${DEFAULT_PAGES_RELAY_ORIGIN}/api/room/${safeCode}?role=${role}`;
    }
    const proto = loc.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${loc.host}/api/room/${safeCode}?role=${role}`;
  }
  return `ws://127.0.0.1:8787/api/room/${safeCode}?role=${role}`;
}

/**
 * Cloudflare Workers + Durable Objects WebSocket 中继传输实现。
 */
export class WebSocketRelayTransport implements IMultiplayerTransport {
  readonly mode = 'WS_RELAY' as const;
  private readonly socket: WebSocket | null;
  private messageHandler: ((msg: LockstepWireMessage) => void) | null = null;
  private openHandler: (() => void) | null = null;
  private closeHandler: ((reason: string) => void) | null = null;
  private closed = false;
  private hadError = false;

  constructor(relayUrl: string, inviteCode: string, role: InviteRoomRole) {
    if (typeof WebSocket === 'undefined') {
      this.socket = null;
      return;
    }
    const wsUrl = resolveRelayWebSocketUrl(relayUrl, inviteCode, role);
    this.socket = new WebSocket(wsUrl);
    this.socket.addEventListener('open', () => {
      if (!this.closed) this.openHandler?.();
    });
    this.socket.addEventListener('message', (event) => {
      if (this.closed || typeof event.data !== 'string') return;
      const msg = parseWireMessage(event.data);
      if (msg) this.messageHandler?.(msg);
    });
    this.socket.addEventListener('close', (event) => {
      if (this.closed) return;
      this.closed = true;
      this.closeHandler?.(
        this.hadError
          ? '无法连接联机中继服务器（可切换同机双开或无服务器 P2P）'
          : event.reason || '中继连接已断开',
      );
    });
    this.socket.addEventListener('error', () => {
      if (this.closed) return;
      this.hadError = true;
      try {
        this.socket?.close();
      } catch {
        // 忽略关闭异常
      }
      this.closed = true;
      this.closeHandler?.('无法连接联机中继服务器（可切换同机双开或无服务器 P2P）');
    });
  }

  send(msg: LockstepWireMessage): void {
    if (this.closed || !this.socket || this.socket.readyState !== WebSocket.OPEN) return;
    this.socket.send(JSON.stringify(msg));
  }

  onMessage(handler: (msg: LockstepWireMessage) => void): void {
    this.messageHandler = handler;
  }

  onOpen(handler: () => void): void {
    this.openHandler = handler;
    if (this.socket && this.socket.readyState === WebSocket.OPEN && !this.closed) {
      queueMicrotask(() => {
        if (!this.closed) this.openHandler?.();
      });
    }
  }

  onClose(handler: (reason: string) => void): void {
    this.closeHandler = handler;
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    try {
      this.socket?.close(1000, 'leave');
    } catch {
      // 忽略关闭异常
    }
    this.closeHandler?.('已退出联机房间');
  }
}
