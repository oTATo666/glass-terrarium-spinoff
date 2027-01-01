import type {
  IMultiplayerTransport,
  InviteRoomRole,
  LockstepWireMessage,
} from '@/types';
import { generateInviteCode, normalizeInviteCode } from './InviteCode';

interface LocalEnvelope {
  readonly senderRole: InviteRoomRole;
  readonly senderId: string;
  readonly targetId?: string;
  readonly payload: LockstepWireMessage;
}

/**
 * 同机双标签页 BroadcastChannel 传输实现（零服务器，打开两个同源页面即可秒连测试）。
 * 使用每标签页唯一 senderId，避免第 3 个标签页挤房或关闭时误踢已连接的房主/访客。
 */
export class LocalTabTransport implements IMultiplayerTransport {
  readonly mode = 'LOCAL_TAB' as const;
  private readonly channel: BroadcastChannel | null;
  private readonly role: InviteRoomRole;
  private readonly clientId: string;
  private boundPeerId: string | null = null;
  private messageHandler: ((msg: LockstepWireMessage) => void) | null = null;
  private openHandler: (() => void) | null = null;
  private closeHandler: ((reason: string) => void) | null = null;
  private closed = false;

  constructor(inviteCode: string, role: InviteRoomRole) {
    this.role = role;
    this.clientId = `${role}-${generateInviteCode()}`;
    const safeCode = normalizeInviteCode(inviteCode);
    if (typeof BroadcastChannel !== 'undefined') {
      this.channel = new BroadcastChannel(`glass-terrarium-invite:${safeCode}`);
      this.channel.onmessage = (event: MessageEvent<unknown>) => {
        if (this.closed) return;
        const data = event.data;
        if (typeof data !== 'object' || data === null) return;
        const env = data as Partial<LocalEnvelope>;
        if (!env.senderRole || !env.senderId || env.senderId === this.clientId || !env.payload) {
          return;
        }
        if (env.senderRole === this.role) return;
        if (env.targetId && env.targetId !== this.clientId) return;

        // 房主若已绑定访客，仅将第 3 个访客的 HELLO 单独回发 REJECT（不影响正常访客）
        if (
          this.role === 'HOST' &&
          this.boundPeerId !== null &&
          env.senderId !== this.boundPeerId
        ) {
          if (env.payload.type === 'HELLO') {
            this.channel?.postMessage({
              senderRole: this.role,
              senderId: this.clientId,
              targetId: env.senderId,
              payload: {
                type: 'REJECT',
                reason: 'ROOM_FULL',
                message: '房间已满（仅限 1v1 两人受邀对战）。',
              },
            } satisfies LocalEnvelope);
          }
          return;
        }

        if (env.payload.type === 'LEAVE' && env.senderId === this.boundPeerId) {
          this.boundPeerId = null;
        } else if (env.payload.type === 'HELLO' || env.payload.type === 'WELCOME') {
          this.boundPeerId = env.senderId;
        }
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
      senderId: this.clientId,
      targetId: this.boundPeerId ?? undefined,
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
