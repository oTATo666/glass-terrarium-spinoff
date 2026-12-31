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

export function resolveRelayWebSocketUrl(
  relayUrl: string,
  inviteCode: string,
  role: InviteRoomRole,
): string {
  const safeCode = normalizeInviteCode(inviteCode);
  const trimmed = relayUrl.trim().replace(/\/+$/, '');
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
  if (typeof window !== 'undefined' && window.location) {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${window.location.host}/api/room/${safeCode}?role=${role}`;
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
