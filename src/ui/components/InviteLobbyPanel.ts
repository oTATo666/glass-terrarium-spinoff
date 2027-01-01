import type { InviteRoomSnapshot, MultiplayerTransportMode } from '@/types';
import { PIXEL_FONT_FAMILY, PIXEL_UI_COLORS as C } from './pixelCanvas';

export interface InviteLobbyPanelOptions {
  readonly onCreateRoom: (params: {
    readonly mode: MultiplayerTransportMode;
    readonly nickname: string;
    readonly relayUrl: string;
  }) => void;
  readonly onJoinRoom: (params: {
    readonly mode: MultiplayerTransportMode;
    readonly nickname: string;
    readonly inviteCode: string;
    readonly relayUrl: string;
  }) => void;
  readonly onJoinWithOffer: (params: {
    readonly offerToken: string;
    readonly nickname: string;
  }) => void;
  readonly onAcceptAnswer: (answerToken: string) => void;
  readonly onToggleReady: () => void;
  readonly onStartMatch: () => void;
  readonly onLeaveRoom: () => void;
  readonly onClose: () => void;
}

const MODE_TABS: readonly {
  readonly id: MultiplayerTransportMode;
  readonly label: string;
  readonly hint: string;
}[] = [
  {
    id: 'LOCAL_TAB',
    label: '⚡ 同机双开',
    hint: '打开两个同源浏览器标签页（或用 ?invite= 链接），零服务器秒连实测 1v1 帧同步。',
  },
  {
    id: 'WS_RELAY',
    label: '☁ 云中继房',
    hint: '使用已部署的 Cloudflare Workers + Durable Objects 中继服务器，输入 6 位邀请码跨网对战。',
  },
  {
    id: 'WEBRTC_P2P',
    label: '🔗 无服务器 P2P',
    hint: '纯静态部署零后端直连：房主生成邀请口令发给好友，好友回传回执口令即可建立直连。',
  },
];

function createEl<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cssText: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.style.cssText = cssText;
  if (text !== undefined) node.textContent = text;
  return node;
}

function setText(node: HTMLElement, text: string): void {
  if (node.textContent !== text) node.textContent = text;
}

/**
 * 邀请制 1v1 联机大厅面板（暗调琉璃炼金终端风）：
 * 零 innerHTML / 零 backdrop-filter / 零 ctx.filter / 零原生随机与时间。
 */
export class InviteLobbyPanel {
  readonly element: HTMLDivElement;
  private readonly options: InviteLobbyPanelOptions;
  private selectedMode: MultiplayerTransportMode = 'LOCAL_TAB';

  private readonly modeTabBtns = new Map<MultiplayerTransportMode, HTMLButtonElement>();
  private readonly modeHintEl: HTMLDivElement;
  private readonly nicknameInput: HTMLInputElement;
  private readonly relayWrapEl: HTMLDivElement;
  private readonly relayInput: HTMLInputElement;

  private readonly idleBoxEl: HTMLDivElement;
  private readonly codeRowEl: HTMLDivElement;
  private readonly inviteInput: HTMLInputElement;
  private readonly p2pGuestInputWrap: HTMLDivElement;
  private readonly p2pOfferJoinInput: HTMLTextAreaElement;

  private readonly activeBoxEl: HTMLDivElement;
  private readonly codeDisplayEl: HTMLDivElement;
  private readonly copyLinkBtn: HTMLButtonElement;
  private readonly hostSeatEl: HTMLDivElement;
  private readonly guestSeatEl: HTMLDivElement;
  private readonly p2pHostBoxEl: HTMLDivElement;
  private readonly p2pOfferOutEl: HTMLTextAreaElement;
  private readonly p2pAnswerInEl: HTMLTextAreaElement;
  private readonly p2pGuestAnswerBoxEl: HTMLDivElement;
  private readonly p2pAnswerOutEl: HTMLTextAreaElement;
  private readonly statusBannerEl: HTMLDivElement;
  private readonly warningBannerEl: HTMLDivElement;
  private readonly readyBtn: HTMLButtonElement;
  private readonly startBtn: HTMLButtonElement;

  private latestSnap: InviteRoomSnapshot | null = null;
  private copiedFlash = false;

  constructor(options: InviteLobbyPanelOptions) {
    this.options = options;
    this.element = createEl(
      'div',
      `position:absolute;inset:0;display:none;flex-direction:column;gap:10px;box-sizing:border-box;padding:12px 12px 14px;background:radial-gradient(circle at 50% 10%,#2c184e 0%,#0c091a 62%,#06050e 100%);font-family:${PIXEL_FONT_FAMILY};color:${C.text};pointer-events:auto;z-index:75;overflow-y:auto;`,
    );
    this.element.className = 'invite-lobby-panel';

    // 顶栏
    const header = createEl(
      'div',
      `flex:none;display:flex;align-items:center;justify-content:space-between;gap:8px;padding-bottom:7px;border-bottom:1.5px solid ${C.goldDim};`,
    );
    const title = createEl(
      'div',
      `font-size:14px;font-weight:700;color:${C.gold};letter-spacing:0.8px;text-shadow:1px 0 ${C.crimson};`,
      '🌐 邀请制 1v1 联机对战',
    );
    const closeBtn = createEl(
      'button',
      `min-height:36px;min-width:60px;padding:4px 9px;border:1.5px solid ${C.crimson};background:${C.bgPanel};color:#ffd0d8;font-family:inherit;font-size:10.5px;font-weight:700;cursor:pointer;`,
      '✕ 关闭',
    );
    closeBtn.type = 'button';
    closeBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      this.options.onClose();
    });
    header.append(title, closeBtn);

    // 昵称输入
    const nickRow = createEl('div', 'flex:none;display:flex;align-items:center;gap:6px;');
    nickRow.append(createEl('span', `font-size:10.5px;color:${C.cyan};flex:none;`, '我的昵称'));
    this.nicknameInput = createEl(
      'input',
      `flex:1;min-width:0;min-height:36px;padding:5px 8px;background:${C.bgDeep};border:1.5px solid ${C.cyanDim};color:${C.text};font-family:inherit;font-size:11.5px;outline:none;`,
    );
    this.nicknameInput.type = 'text';
    this.nicknameInput.maxLength = 12;
    this.nicknameInput.value = '温室管理员';
    nickRow.append(this.nicknameInput);

    // 3 种连接方式页签
    const tabRow = createEl('div', 'flex:none;display:grid;grid-template-columns:1fr 1fr 1fr;gap:5px;');
    for (const tab of MODE_TABS) {
      const btn = createEl(
        'button',
        `min-height:40px;padding:6px 4px;border:1.5px solid ${C.purpleDim};background:${C.bgPanel};color:${C.textDim};font-family:inherit;font-size:10px;font-weight:700;cursor:pointer;white-space:nowrap;`,
        tab.label,
      );
      btn.type = 'button';
      btn.addEventListener('click', () => {
        this.selectedMode = tab.id;
        this.syncModeTabs();
      });
      this.modeTabBtns.set(tab.id, btn);
      tabRow.append(btn);
    }

    this.modeHintEl = createEl(
      'div',
      `flex:none;padding:6px 8px;background:rgba(11,10,24,0.92);border:1px solid ${C.cyanDim};font-size:9.5px;line-height:1.45;color:${C.textDim};`,
      MODE_TABS[0].hint,
    );

    // 云中继 WSS 地址（仅 WS_RELAY 显示）
    this.relayWrapEl = createEl('div', 'flex:none;display:none;flex-direction:column;gap:3px;');
    this.relayWrapEl.append(
      createEl('span', `font-size:9.5px;color:${C.gold};`, '中继服务器地址（留空则连接当前站点同源）'),
    );
    this.relayInput = createEl(
      'input',
      `min-height:36px;padding:5px 7px;background:${C.bgDeep};border:1px solid ${C.goldDim};color:${C.text};font-family:inherit;font-size:10.5px;`,
    );
    this.relayInput.type = 'text';
    this.relayInput.placeholder = '例如 wss://your-worker.workers.dev';
    this.relayWrapEl.append(this.relayInput);

    // === 空闲视图：撑满竖屏框（上部建房/加房 + 中下部联机规则与安全说明） ===
    this.idleBoxEl = createEl(
      'div',
      'flex:1 1 0;min-height:0;display:flex;flex-direction:column;justify-content:space-between;gap:10px;',
    );
    const idleTopGroup = createEl('div', 'display:flex;flex-direction:column;gap:10px;');
    const createBtn = createEl(
      'button',
      `width:100%;min-height:46px;padding:10px 8px;border:2px solid ${C.gold};background:linear-gradient(90deg,#59152b,#8a1d3d,#59152b);color:${C.gold};font-family:inherit;font-size:12.5px;font-weight:700;cursor:pointer;box-shadow:0 0 14px rgba(255,209,102,0.22);letter-spacing:0.6px;`,
      '＋ 创建邀请房（生成专属邀请码）',
    );
    createBtn.type = 'button';
    createBtn.addEventListener('click', () => {
      this.options.onCreateRoom({
        mode: this.selectedMode,
        nickname: this.nicknameInput.value,
        relayUrl: this.relayInput.value,
      });
    });

    const joinCard = createEl(
      'div',
      `display:flex;flex-direction:column;gap:8px;padding:11px;background:rgba(16,13,34,0.94);border:1.5px solid ${C.cyanDim};`,
    );
    joinCard.append(createEl('div', `font-size:11px;font-weight:700;color:${C.cyan};`, '凭邀请加入好友房间'));
    const codeRow = createEl('div', 'display:flex;gap:6px;');
    this.codeRowEl = codeRow;
    this.inviteInput = createEl(
      'input',
      `flex:1;min-width:0;min-height:42px;padding:6px 8px;background:${C.bgDeep};border:1.5px solid ${C.cyan};color:${C.gold};font-family:inherit;font-size:14px;font-weight:700;letter-spacing:2px;text-transform:uppercase;text-align:center;`,
    );
    this.inviteInput.type = 'text';
    this.inviteInput.maxLength = 8;
    this.inviteInput.placeholder = '输入邀请码';
    const joinBtn = createEl(
      'button',
      `min-height:42px;padding:6px 14px;border:1.5px solid ${C.cyan};background:#122b3f;color:${C.cyan};font-family:inherit;font-size:11.5px;font-weight:700;cursor:pointer;white-space:nowrap;`,
      '加入房间',
    );
    joinBtn.type = 'button';
    joinBtn.addEventListener('click', () => {
      this.options.onJoinRoom({
        mode: this.selectedMode,
        nickname: this.nicknameInput.value,
        inviteCode: this.inviteInput.value,
        relayUrl: this.relayInput.value,
      });
    });
    codeRow.append(this.inviteInput, joinBtn);
    joinCard.append(codeRow);

    // P2P 受邀方输入口令区域
    this.p2pGuestInputWrap = createEl('div', 'display:none;flex-direction:column;gap:5px;padding-top:4px;border-top:1px solid rgba(98,230,216,0.2);');
    this.p2pGuestInputWrap.append(
      createEl('div', `font-size:9px;color:${C.purple};`, '或粘贴房主的 P2P 邀请口令：'),
    );
    this.p2pOfferJoinInput = createEl(
      'textarea',
      `height:52px;resize:none;padding:5px;background:${C.bgDeep};border:1px solid ${C.purple};color:${C.text};font-family:inherit;font-size:9px;`,
    );
    this.p2pOfferJoinInput.placeholder = '粘贴房主发来的 Offer 口令...';
    const joinP2pBtn = createEl(
      'button',
      `padding:6px 8px;border:1.5px solid ${C.purple};background:#23143d;color:${C.text};font-family:inherit;font-size:10px;font-weight:700;cursor:pointer;`,
      '解析口令并生成回执',
    );
    joinP2pBtn.type = 'button';
    joinP2pBtn.addEventListener('click', () => {
      this.options.onJoinWithOffer({
        offerToken: this.p2pOfferJoinInput.value,
        nickname: this.nicknameInput.value,
      });
    });
    this.p2pGuestInputWrap.append(this.p2pOfferJoinInput, joinP2pBtn);
    joinCard.append(this.p2pGuestInputWrap);

    idleTopGroup.append(createBtn, joinCard);

    // 联机规则与连接指南卡片（优雅填充 9:16 竖屏中下部空间）
    const guideCard = createEl(
      'div',
      `flex:1 1 auto;display:flex;flex-direction:column;justify-content:center;gap:10px;padding:14px 12px;background:linear-gradient(180deg,rgba(24,16,44,0.92) 0%,rgba(12,9,26,0.94) 100%);border:1.5px solid ${C.purpleDim};box-shadow:inset 0 0 0 1px rgba(98,230,216,0.14);`,
    );
    guideCard.append(
      createEl('div', `font-size:11px;font-weight:700;color:${C.gold};letter-spacing:0.6px;`, '▌ 邀请制 1v1 联机规则速览'),
      createEl('div', `font-size:10px;line-height:1.55;color:${C.textDim};`, '· 公平镜像战场：双方各自 1000 血量基地、对称视角实时派兵对推。\n· 严格帧同步：仅交换双方操作指令，保证每一发反制、夺舍与弹道结果完全一致。\n· 断线保护：若对手意外掉线，对局会立即暂停并提示，绝不会静默退化成单人局。\n· 房主可随时发起重开，无需重新输入邀请码。'),
      createEl('div', `font-size:10px;font-weight:700;color:${C.cyan};letter-spacing:0.5px;padding-top:6px;border-top:1px solid rgba(98,230,216,0.2);`, '▌ 三种连接方式对比'),
      createEl('div', `font-size:9.5px;line-height:1.55;color:${C.textDim};`, '⚡ 同机双开：同浏览器打开两个标签页即可零延迟测试。\n☁ 云中继房：生成 6 位邀请码或链接，跨网络直接开战。\n🔗 无服务器 P2P：复制粘贴邀请口令与回执，不依赖中继服务。'),
    );

    const idleFooter = createEl(
      'div',
      `flex:none;padding:7px 9px;background:rgba(11,10,24,0.9);border:1px solid rgba(255,209,102,0.28);font-size:9.5px;line-height:1.4;color:${C.textMuted};text-align:center;`,
      '提示：房间采用邀请制，仅限持有邀请码/链接的 2 名玩家入座。',
    );

    this.idleBoxEl.append(idleTopGroup, guideCard, idleFooter);

    // === 房间内视图 ===
    this.activeBoxEl = createEl(
      'div',
      'flex:1 1 0;min-height:0;display:none;flex-direction:column;gap:10px;',
    );
    const codeCard = createEl(
      'div',
      `flex:none;padding:12px 10px;text-align:center;background:linear-gradient(180deg,#231538,#110c22);border:1.5px solid ${C.gold};box-shadow:inset 0 1px 0 rgba(255,255,255,0.16);`,
    );
    codeCard.append(createEl('div', `font-size:9px;color:${C.textDim};`, '本房专属邀请码（仅受邀两人可入）'));
    this.codeDisplayEl = createEl(
      'div',
      `margin-top:4px;font-size:24px;font-weight:700;letter-spacing:5px;color:${C.gold};text-shadow:2px 0 ${C.crimson};`,
      '------',
    );
    this.copyLinkBtn = createEl(
      'button',
      `margin-top:6px;padding:4px 12px;border:1.5px solid ${C.cyan};background:#112638;color:${C.cyan};font-family:inherit;font-size:10px;font-weight:700;cursor:pointer;`,
      '📋 复制邀请链接',
    );
    this.copyLinkBtn.type = 'button';
    this.copyLinkBtn.addEventListener('click', () => {
      const url = this.latestSnap?.inviteUrl ?? '';
      if (!url) return;
      if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        void navigator.clipboard.writeText(url).then(
          () => {
            this.copiedFlash = true;
            setText(this.copyLinkBtn, '✔ 已复制邀请链接！');
          },
          () => {
            this.copiedFlash = false;
            setText(this.copyLinkBtn, '⚠ 复制失败，请手动复制');
          },
        );
      } else {
        setText(this.copyLinkBtn, '⚠ 当前环境不支持自动复制');
      }
    });
    codeCard.append(this.codeDisplayEl, this.copyLinkBtn);

    const seatsRow = createEl('div', 'flex:none;display:grid;grid-template-columns:1fr 1fr;gap:8px;');
    this.hostSeatEl = createEl(
      'div',
      `min-height:76px;padding:10px 8px;display:flex;align-items:center;background:${C.bgPanel};border:1.5px solid ${C.cyan};font-size:10.5px;line-height:1.55;white-space:pre-line;`,
      '',
    );
    this.guestSeatEl = createEl(
      'div',
      `min-height:76px;padding:10px 8px;display:flex;align-items:center;background:${C.bgPanel};border:1.5px solid ${C.crimson};font-size:10.5px;line-height:1.55;white-space:pre-line;`,
      '',
    );
    seatsRow.append(this.hostSeatEl, this.guestSeatEl);

    // P2P 房主口令交换区
    this.p2pHostBoxEl = createEl(
      'div',
      `display:none;flex-direction:column;gap:4px;padding:7px;background:#171029;border:1px solid ${C.purple};`,
    );
    this.p2pHostBoxEl.append(createEl('div', `font-size:9px;color:${C.gold};`, '① 把这段邀请口令发给好友：'));
    this.p2pOfferOutEl = createEl(
      'textarea',
      `height:46px;resize:none;padding:4px;background:${C.bgDeep};border:1px solid ${C.cyanDim};color:${C.cyan};font-family:inherit;font-size:8.5px;`,
    );
    this.p2pOfferOutEl.readOnly = true;
    this.p2pHostBoxEl.append(this.p2pOfferOutEl, createEl('div', `font-size:9px;color:${C.gold};`, '② 粘贴好友回传的回执口令：'));
    this.p2pAnswerInEl = createEl(
      'textarea',
      `height:46px;resize:none;padding:4px;background:${C.bgDeep};border:1px solid ${C.purple};color:${C.text};font-family:inherit;font-size:8.5px;`,
    );
    const applyAnswerBtn = createEl(
      'button',
      `padding:5px 8px;border:1.5px solid ${C.gold};background:#2c1d10;color:${C.gold};font-family:inherit;font-size:10px;font-weight:700;cursor:pointer;`,
      '导入回执并建立直连',
    );
    applyAnswerBtn.type = 'button';
    applyAnswerBtn.addEventListener('click', () => {
      this.options.onAcceptAnswer(this.p2pAnswerInEl.value);
    });
    this.p2pHostBoxEl.append(this.p2pAnswerInEl, applyAnswerBtn);

    // P2P 受邀方回执输出区
    this.p2pGuestAnswerBoxEl = createEl(
      'div',
      `display:none;flex-direction:column;gap:4px;padding:7px;background:#171029;border:1px solid ${C.purple};`,
    );
    this.p2pGuestAnswerBoxEl.append(
      createEl('div', `font-size:9px;color:${C.gold};`, '请将这段回执口令发回给房主，等待建立直连：'),
    );
    this.p2pAnswerOutEl = createEl(
      'textarea',
      `height:56px;resize:none;padding:4px;background:${C.bgDeep};border:1px solid ${C.gold};color:${C.gold};font-family:inherit;font-size:8.5px;`,
    );
    this.p2pAnswerOutEl.readOnly = true;
    this.p2pGuestAnswerBoxEl.append(this.p2pAnswerOutEl);

    const actionRow = createEl('div', 'margin-top:auto;display:flex;gap:8px;');
    this.readyBtn = createEl(
      'button',
      `flex:1;min-height:44px;padding:8px 6px;border:1.5px solid ${C.cyan};background:#122b3f;color:${C.cyan};font-family:inherit;font-size:11.5px;font-weight:700;cursor:pointer;`,
      '✔ 准备 / 取消准备',
    );
    this.readyBtn.type = 'button';
    this.readyBtn.addEventListener('click', () => this.options.onToggleReady());

    this.startBtn = createEl(
      'button',
      `flex:1.2;min-height:44px;padding:8px 6px;border:2px solid ${C.gold};background:linear-gradient(90deg,#59152b,#8a1d3d);color:${C.gold};font-family:inherit;font-size:11.5px;font-weight:700;cursor:pointer;`,
      '⚔ 开始联机对战',
    );
    this.startBtn.type = 'button';
    this.startBtn.addEventListener('click', () => this.options.onStartMatch());
    actionRow.append(this.readyBtn, this.startBtn);

    const leaveBtn = createEl(
      'button',
      `flex:none;width:100%;min-height:38px;padding:7px;border:1px solid ${C.crimson};background:${C.bgDeep};color:#ff9bb0;font-family:inherit;font-size:10.5px;font-weight:700;cursor:pointer;`,
      '退出当前邀请房',
    );
    leaveBtn.type = 'button';
    leaveBtn.addEventListener('click', () => this.options.onLeaveRoom());

    this.activeBoxEl.append(
      codeCard,
      seatsRow,
      this.p2pHostBoxEl,
      this.p2pGuestAnswerBoxEl,
      actionRow,
      leaveBtn,
    );

    this.warningBannerEl = createEl(
      'div',
      `display:none;padding:6px 8px;border:1px solid ${C.gold};background:#33220c;color:${C.gold};font-size:9.5px;line-height:1.4;`,
      '',
    );
    this.statusBannerEl = createEl(
      'div',
      `display:none;padding:6px 8px;border:1px solid ${C.crimson};background:#380e1d;color:#ffd0da;font-size:9.5px;line-height:1.4;`,
      '',
    );

    this.element.append(
      header,
      nickRow,
      tabRow,
      this.modeHintEl,
      this.relayWrapEl,
      this.warningBannerEl,
      this.statusBannerEl,
      this.idleBoxEl,
      this.activeBoxEl,
    );
    this.syncModeTabs();
  }

  prefillInviteCode(code: string): void {
    this.inviteInput.value = code;
  }

  render(snap: InviteRoomSnapshot): void {
    const prevCode = this.latestSnap?.inviteCode ?? '';
    if (snap.inviteCode !== prevCode) {
      this.copiedFlash = false;
    }
    this.latestSnap = snap;
    this.element.style.display = 'flex';

    const inRoom =
      snap.state === 'WAITING_GUEST' ||
      snap.state === 'JOINING' ||
      snap.state === 'CONNECTED' ||
      snap.state === 'IN_MATCH';

    this.idleBoxEl.style.display = inRoom ? 'none' : 'flex';
    this.activeBoxEl.style.display = inRoom ? 'flex' : 'none';

    if (snap.versionWarning) {
      this.warningBannerEl.style.display = 'block';
      setText(this.warningBannerEl, snap.versionWarning);
    } else {
      this.warningBannerEl.style.display = 'none';
    }

    if (snap.errorMessage) {
      this.statusBannerEl.style.display = 'block';
      setText(this.statusBannerEl, snap.errorMessage);
    } else {
      this.statusBannerEl.style.display = 'none';
    }

    if (!inRoom) {
      this.copiedFlash = false;
      setText(this.copyLinkBtn, '📋 复制邀请链接');
      return;
    }

    setText(this.codeDisplayEl, snap.inviteCode || '------');
    if (!this.copiedFlash) {
      setText(this.copyLinkBtn, '📋 复制邀请链接');
    }

    const hostText =
      snap.role === 'HOST'
        ? `房主 · ${snap.localNickname}\n状态：${snap.localReady ? '✔ 已就绪' : '⏳ 未准备'}`
        : `房主 · ${snap.peerConnected ? snap.peerNickname : '等待响应...'}\n状态：${snap.peerConnected ? '✔ 已连接' : '⏳ 握手中'}`;
    const guestText =
      snap.role === 'GUEST'
        ? `受邀方 · ${snap.localNickname}\n状态：${snap.localReady ? '✔ 已就绪' : '⏳ 未准备'}`
        : `受邀方 · ${snap.peerConnected ? snap.peerNickname : '空位待入'}\n状态：${snap.peerConnected ? '✔ 已入座' : '⏳ 等待受邀'}`;
    setText(this.hostSeatEl, hostText);
    setText(this.guestSeatEl, guestText);

    const showP2pHost =
      snap.mode === 'WEBRTC_P2P' && snap.role === 'HOST' && !snap.peerConnected;
    const showP2pGuest =
      snap.mode === 'WEBRTC_P2P' && snap.role === 'GUEST' && !snap.peerConnected && snap.p2pAnswerToken.length > 0;
    this.p2pHostBoxEl.style.display = showP2pHost ? 'flex' : 'none';
    this.p2pGuestAnswerBoxEl.style.display = showP2pGuest ? 'flex' : 'none';
    if (showP2pHost) this.p2pOfferOutEl.value = snap.p2pOfferToken;
    if (showP2pGuest) this.p2pAnswerOutEl.value = snap.p2pAnswerToken;

    this.readyBtn.disabled = !snap.peerConnected;
    this.readyBtn.style.opacity = snap.peerConnected ? '1' : '0.45';
    setText(this.readyBtn, snap.localReady ? '取消准备' : '✔ 准备就绪');

    const canStart = snap.role === 'HOST' && snap.peerConnected;
    this.startBtn.style.display = snap.role === 'HOST' ? 'block' : 'none';
    this.startBtn.disabled = !canStart;
    this.startBtn.style.opacity = canStart ? '1' : '0.42';
    setText(this.startBtn, snap.state === 'IN_MATCH' ? '对局进行中…' : '⚔ 开始联机对战');
  }

  hide(): void {
    this.copiedFlash = false;
    this.element.style.display = 'none';
  }

  private syncModeTabs(): void {
    for (const tab of MODE_TABS) {
      const btn = this.modeTabBtns.get(tab.id);
      if (!btn) continue;
      const active = tab.id === this.selectedMode;
      btn.style.borderColor = active ? C.gold : C.purpleDim;
      btn.style.color = active ? C.gold : C.textDim;
      btn.style.background = active ? '#28183d' : C.bgPanel;
      if (active) setText(this.modeHintEl, tab.hint);
    }
    this.relayWrapEl.style.display = this.selectedMode === 'WS_RELAY' ? 'flex' : 'none';
    this.codeRowEl.style.display = this.selectedMode === 'WEBRTC_P2P' ? 'none' : 'flex';
    this.p2pGuestInputWrap.style.display = this.selectedMode === 'WEBRTC_P2P' ? 'flex' : 'none';
  }
}
