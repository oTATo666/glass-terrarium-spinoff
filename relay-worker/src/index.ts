import { DurableObject } from 'cloudflare:workers';

interface Env {
  ASSETS: Fetcher;
  INVITE_ROOMS: DurableObjectNamespace<InviteRoomDO>;
}

const ROOM_CODE_PATTERN = /^[A-Z0-9]{4,8}$/;
const MAX_MESSAGE_BYTES = 32768;

/**
 * 邀请制 1v1 联机中继 Durable Object（一房一实例，严格 1 房主 + 1 访客座位）
 * - 采用 Hibernatable WebSocket API 降低空闲计费；
 * - 拒绝重复角色占位与第 3 个连接（ROOM_FULL），并自动清理异常/僵尸连接。
 */
export class InviteRoomDO extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
  }

  async fetch(request: Request): Promise<Response> {
    if ((request.headers.get('Upgrade') ?? '').toLowerCase() !== 'websocket') {
      return new Response('Expected WebSocket upgrade', { status: 426 });
    }

    const url = new URL(request.url);
    const role = url.searchParams.get('role') === 'HOST' ? 'HOST' : 'GUEST';
    const existing = this.ctx.getWebSockets();
    const roleTaken = existing.some((sock) => this.ctx.getTags(sock).includes(role));

    if (existing.length >= 2 || roleTaken) {
      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);
      server.accept();
      server.send(
        JSON.stringify({
          type: 'REJECT',
          reason: 'ROOM_FULL',
          message: roleTaken
            ? `该身份 (${role === 'HOST' ? '房主' : '受邀方'}) 已被占用。`
            : '房间已满（仅限 1v1 两人受邀对战）。',
        }),
      );
      server.close(1008, 'room_full');
      return new Response(null, { status: 101, webSocket: client });
    }

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server, [role]);
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    if (typeof message !== 'string') return;
    if (message.length > MAX_MESSAGE_BYTES) return;
    try {
      const parsed: unknown = JSON.parse(message);
      if (typeof parsed !== 'object' || parsed === null || !('type' in parsed)) return;
    } catch {
      return;
    }

    const peers = this.ctx.getWebSockets();
    for (const peer of peers) {
      if (peer === ws) continue;
      try {
        peer.send(message);
      } catch {
        try {
          peer.close(1011, 'send_failed');
        } catch {
          // 忽略僵尸连接关闭异常
        }
      }
    }
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    this.notifyPeerLeave(ws, '对方已断开中继连接');
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    this.notifyPeerLeave(ws, '对方中继连接异常中断');
  }

  private notifyPeerLeave(ws: WebSocket, reason: string): void {
    const peers = this.ctx.getWebSockets();
    const tags = this.ctx.getTags(ws);
    const role = tags[0] === 'HOST' ? 'HOST' : 'GUEST';
    try {
      ws.close(1000, 'closed');
    } catch {
      // 忽略已关闭连接
    }
    for (const peer of peers) {
      if (peer === ws) continue;
      try {
        peer.send(
          JSON.stringify({
            type: 'LEAVE',
            role,
            reason,
          }),
        );
      } catch {
        // 忽略已断开的对端
      }
    }
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    // 邀请制 WebSocket 房间路由：/api/room/<INVITE_CODE>?role=HOST|GUEST
    const roomMatch = /^\/api\/room\/([A-Za-z0-9]+)$/.exec(url.pathname);
    if (roomMatch) {
      const code = roomMatch[1].toUpperCase();
      if (!ROOM_CODE_PATTERN.test(code)) {
        return Response.json({ error: '无效邀请码' }, { status: 400 });
      }
      const stub = env.INVITE_ROOMS.getByName(code);
      return stub.fetch(request);
    }

    // 健康检查端点
    if (url.pathname === '/api/health') {
      return Response.json({ ok: true, service: 'glass-terrarium-relay' });
    }

    // 其余静态资源（含 /version.json）直出 dist/
    return env.ASSETS.fetch(request);
  },
};
