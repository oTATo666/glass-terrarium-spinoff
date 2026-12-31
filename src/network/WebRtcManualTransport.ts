import type { IMultiplayerTransport, LockstepWireMessage } from '@/types';
import { decodeSignalToken, encodeSignalToken } from './InviteCode';

interface SdpSignalPayload {
  readonly kind: 'offer' | 'answer';
  readonly code: string;
  readonly sdp: string;
}

const DEFAULT_ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
];

function waitForIceComplete(pc: RTCPeerConnection, timeoutMs = 2800): Promise<void> {
  if (pc.iceGatheringState === 'complete') {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    let settled = false;
    let timerId: number | null = null;
    const finish = (): void => {
      if (settled) return;
      settled = true;
      if (timerId !== null && typeof window !== 'undefined' && typeof window.clearTimeout === 'function') {
        window.clearTimeout(timerId);
        timerId = null;
      }
      pc.removeEventListener('icegatheringstatechange', onChange);
      resolve();
    };
    const onChange = (): void => {
      if (pc.iceGatheringState === 'complete') finish();
    };
    pc.addEventListener('icegatheringstatechange', onChange);
    if (typeof window !== 'undefined' && typeof window.setTimeout === 'function') {
      timerId = window.setTimeout(finish, timeoutMs);
    } else {
      finish();
    }
  });
}

/**
 * 纯静态网站可用的无服务器 WebRTC DataChannel 点对点传输：
 * 房主与受邀方复制/粘贴紧凑 base64url 口令即可跨网直连，无需自建后端。
 */
export class WebRtcManualTransport implements IMultiplayerTransport {
  readonly mode = 'WEBRTC_P2P' as const;
  private readonly inviteCode: string;
  private readonly pc: RTCPeerConnection | null;
  private channel: RTCDataChannel | null = null;
  private messageHandler: ((msg: LockstepWireMessage) => void) | null = null;
  private openHandler: (() => void) | null = null;
  private closeHandler: ((reason: string) => void) | null = null;
  private closed = false;

  constructor(inviteCode: string) {
    this.inviteCode = inviteCode;
    if (typeof RTCPeerConnection !== 'undefined') {
      this.pc = new RTCPeerConnection({ iceServers: DEFAULT_ICE_SERVERS });
      this.pc.ondatachannel = (event) => {
        this.bindChannel(event.channel);
      };
      this.pc.onconnectionstatechange = () => {
        if (!this.pc || this.closed) return;
        if (this.pc.connectionState === 'failed' || this.pc.connectionState === 'closed') {
          this.closed = true;
          try {
            this.channel?.close();
            this.pc?.close();
          } catch {
            // 忽略关闭异常
          }
          this.closeHandler?.('P2P 直连已中断');
        }
      };
    } else {
      this.pc = null;
    }
  }

  private bindChannel(ch: RTCDataChannel): void {
    this.channel = ch;
    ch.onopen = () => {
      if (!this.closed) this.openHandler?.();
    };
    ch.onmessage = (event: MessageEvent<unknown>) => {
      if (this.closed || typeof event.data !== 'string') return;
      try {
        const parsed: unknown = JSON.parse(event.data);
        if (typeof parsed === 'object' && parsed !== null && 'type' in parsed) {
          this.messageHandler?.(parsed as LockstepWireMessage);
        }
      } catch {
        // 忽略无效帧
      }
    };
    ch.onclose = () => {
      if (!this.closed) {
        this.closed = true;
        this.closeHandler?.('P2P 数据通道已关闭');
      }
    };
  }

  /** 房主：生成 P2P 邀请口令（内含完整 ICE Offer） */
  async createOfferToken(): Promise<string> {
    if (!this.pc) throw new Error('当前浏览器不支持 WebRTC');
    const dc = this.pc.createDataChannel('lockstep', { ordered: true });
    this.bindChannel(dc);
    const offer = await this.pc.createOffer();
    await this.pc.setLocalDescription(offer);
    await waitForIceComplete(this.pc);
    const localSdp = this.pc.localDescription?.sdp ?? '';
    const payload: SdpSignalPayload = { kind: 'offer', code: this.inviteCode, sdp: localSdp };
    return encodeSignalToken(payload);
  }

  /** 受邀方：解析房主口令并生成回执口令（Answer） */
  async acceptOfferAndCreateAnswer(offerToken: string): Promise<{
    readonly inviteCode: string;
    readonly answerToken: string;
  }> {
    if (!this.pc) throw new Error('当前浏览器不支持 WebRTC');
    const payload = decodeSignalToken<SdpSignalPayload>(offerToken);
    if (!payload || payload.kind !== 'offer' || typeof payload.sdp !== 'string') {
      throw new Error('无效的 P2P 邀请口令');
    }
    await this.pc.setRemoteDescription({ type: 'offer', sdp: payload.sdp });
    const answer = await this.pc.createAnswer();
    await this.pc.setLocalDescription(answer);
    await waitForIceComplete(this.pc);
    const localSdp = this.pc.localDescription?.sdp ?? '';
    const answerPayload: SdpSignalPayload = {
      kind: 'answer',
      code: payload.code,
      sdp: localSdp,
    };
    return {
      inviteCode: payload.code,
      answerToken: encodeSignalToken(answerPayload),
    };
  }

  /** 房主：填入受邀方回执口令完成直连握手 */
  async acceptAnswerToken(answerToken: string): Promise<void> {
    if (!this.pc) throw new Error('当前浏览器不支持 WebRTC');
    const payload = decodeSignalToken<SdpSignalPayload>(answerToken);
    if (!payload || payload.kind !== 'answer' || typeof payload.sdp !== 'string') {
      throw new Error('无效的 P2P 回执口令');
    }
    if (this.inviteCode && payload.code && payload.code.toUpperCase() !== this.inviteCode.toUpperCase()) {
      throw new Error('回执口令与当前房间邀请码不匹配');
    }
    await this.pc.setRemoteDescription({ type: 'answer', sdp: payload.sdp });
  }

  send(msg: LockstepWireMessage): void {
    if (this.closed || !this.channel || this.channel.readyState !== 'open') return;
    this.channel.send(JSON.stringify(msg));
  }

  onMessage(handler: (msg: LockstepWireMessage) => void): void {
    this.messageHandler = handler;
  }

  onOpen(handler: () => void): void {
    this.openHandler = handler;
    if (this.channel && this.channel.readyState === 'open' && !this.closed) {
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
      this.pc?.close();
    } catch {
      // 忽略关闭异常
    }
    this.closeHandler?.('已退出 P2P 对战');
  }
}
