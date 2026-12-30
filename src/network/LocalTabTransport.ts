import type {
  IMultiplayerTransport,
  InviteRoomRole,
  LockstepWireMessage,
} from '@/types';
import { normalizeInviteCode } from './InviteCode';

interface LocalEnvelope {
  readonly senderRole: InviteRoomRole;
  readonly payload: LockstepWireMessage;
}

/**
 * 同机双标签页 BroadcastChannel 传输实现（零服务器，打开两个同源页面即可秒连测试）。
 */
export class LocalTabTransport implements IMultiplayerTransport {
  readonly mode = 'LOCAL_TAB' as const;
  private readonly channel: BroadcastChannel | null;
  private readonly role: InviteRoomRole;
  private messageHandler: ((msg: LockstepWireMessage) => void) | null = null;
  private openHandler: (() => void) | null = null;
  private closeHandler: ((reason: string) => void) | null = null;
  private closed = false;

  constructor(inviteCode: string, role: InviteRoomRole) {
    this.role = role;
    const safeCode = normalizeInviteCode(inviteCode);
    if (typeof BroadcastChannel !== 'undefined') {
      this.channel = new BroadcastChannel(`glass-terrarium-invite:${safeCode}`);
      this.channel.onmessage = (event: MessageEvent<unknown>) => {
        if (this.closed) return;
        const data = event.data;
        if (typeof data !== 'object' || data === null) return;
        const env = data as Partial<LocalEnvelope>;
        if (!env.senderRole || env.senderRole === this.role || !env.payload) return;
        this.messageHandler?.(env.payload);
      };
    } else {
      this.channel = null;
    }
  }

  send(msg: LockstepWireMessage): void {
    if (this.closed || !this.channel) return;
    const envelope: LocalEnvelope = {
      senderRole: this.role,
      payload: msg,
    };
    this.channel.postMessage(envelope);
  }

  onMessage(handler: (msg: LockstepWireMessage) => void): void {
    this.messageHandler = handler;
  }

  onOpen(handler: () => void): void {
    this.openHandler = handler;
    if (this.channel && !this.closed) {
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
      this.channel?.close();
    } catch {
      // 忽略关闭异常
    }
    this.closeHandler?.('已退出本地双开房间');
  }
}
