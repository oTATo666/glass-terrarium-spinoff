import type { PlayerCommand, UIScamEvent, UiAnchorSlot } from '@/types';

export interface ScamOverlayRendererOptions {
  readonly onCommand: (cmd: PlayerCommand) => void;
  /** 将 UI_HIDDEN_AVATAR 挂载到对应锚点槽位 DOM；缺省或返回 null 时回退到覆盖层根节点 */
  readonly resolveAnchor?: (slot: UiAnchorSlot) => HTMLElement | null;
}

type FakeAdPopupEvent = Extract<UIScamEvent, { type: 'FAKE_AD_POPUP' }>;
type FakeAnnouncementEvent = Extract<UIScamEvent, { type: 'FAKE_SYSTEM_ANNOUNCEMENT' }>;
type HiddenAvatarEvent = Extract<UIScamEvent, { type: 'UI_HIDDEN_AVATAR' }>;

interface AdEntry {
  readonly kind: 'FAKE_AD_POPUP';
  readonly root: HTMLDivElement;
  readonly titleEl: HTMLDivElement;
  readonly bodyEl: HTMLDivElement;
  readonly closeBtn: HTMLButtonElement;
  readonly closeDodgeMax: number;
  dodgesUsed: number;
}

interface AnnounceEntry {
  readonly kind: 'FAKE_SYSTEM_ANNOUNCEMENT';
  readonly root: HTMLDivElement;
  readonly textEl: HTMLSpanElement;
}

interface AvatarEntry {
  readonly kind: 'UI_HIDDEN_AVATAR';
  readonly root: HTMLButtonElement;
  readonly hpEl: HTMLSpanElement;
}

type OverlayEntry = AdEntry | AnnounceEntry | AvatarEntry;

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

/** 确定性字符串哈希（FNV-1a），仅用于假广告关闭按钮的确定性躲避位移 */
function hashString(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/**
 * 诈骗展示层：只读消费核心下发的 UIScamEvent 并渲染：
 * - FAKE_AD_POPUP：纯整活假弹窗，关闭按钮最多躲避 closeDodgeMax 次（位移由 scamId 确定性推导），
 *   躲避次数用尽后点击关闭触发 DISMISS_FAKE_AD；
 * - FAKE_SYSTEM_ANNOUNCEMENT：伪装系统公告横幅；
 * - UI_HIDDEN_AVATAR：可点击隐藏化身，点击触发 CLICK_UI_AVATAR。
 * 其余诈骗类型（逃跑卡牌 / 墨水涂黑 / 血条互换等）由 PortraitHud / DraftCardTray 负责渲染。
 */
export class ScamOverlayRenderer {
  readonly element: HTMLDivElement;
  private readonly options: ScamOverlayRendererOptions;
  private readonly entries = new Map<string, OverlayEntry>();
  private currentTick = 0;

  constructor(options: ScamOverlayRendererOptions) {
    this.options = options;
    this.element = createEl(
      'div',
      'position:absolute;inset:0;pointer-events:none;font-family:inherit;color:#e8f1ee;z-index:20;',
    );
    this.element.className = 'scam-overlay';
  }

  /** 渲染当前活跃的诈骗事件列表（tick 用于回传 PlayerCommand） */
  render(tick: number, activeScams: readonly UIScamEvent[]): void {
    this.currentTick = tick;
    const seen = new Set<string>();

    for (const scam of activeScams) {
      if (scam.type === 'FAKE_AD_POPUP') {
        seen.add(scam.scamId);
        const existing = this.entries.get(scam.scamId);
        if (existing && existing.kind === 'FAKE_AD_POPUP') {
          setText(existing.titleEl, scam.title);
          setText(existing.bodyEl, scam.body);
        } else {
          this.removeEntry(scam.scamId);
          this.entries.set(scam.scamId, this.createAdEntry(scam));
        }
      } else if (scam.type === 'FAKE_SYSTEM_ANNOUNCEMENT') {
        seen.add(scam.scamId);
        const existing = this.entries.get(scam.scamId);
        if (existing && existing.kind === 'FAKE_SYSTEM_ANNOUNCEMENT') {
          setText(existing.textEl, scam.text);
        } else {
          this.removeEntry(scam.scamId);
          this.entries.set(scam.scamId, this.createAnnounceEntry(scam));
        }
      } else if (scam.type === 'UI_HIDDEN_AVATAR') {
        seen.add(scam.scamId);
        const existing = this.entries.get(scam.scamId);
        if (existing && existing.kind === 'UI_HIDDEN_AVATAR') {
          setText(existing.hpEl, `化身 ${scam.hp}/${scam.maxHp}`);
        } else {
          this.removeEntry(scam.scamId);
          this.entries.set(scam.scamId, this.createAvatarEntry(scam));
        }
      }
    }

    for (const [scamId, entry] of this.entries) {
      if (!seen.has(scamId)) {
        entry.root.remove();
        this.entries.delete(scamId);
      }
    }
  }

  mount(container: HTMLElement): void {
    container.append(this.element);
  }

  destroy(): void {
    for (const entry of this.entries.values()) {
      entry.root.remove();
    }
    this.entries.clear();
    this.element.remove();
  }

  private removeEntry(scamId: string): void {
    const existing = this.entries.get(scamId);
    if (existing) {
      existing.root.remove();
      this.entries.delete(scamId);
    }
  }

  private createAdEntry(scam: FakeAdPopupEvent): AdEntry {
    const root = createEl(
      'div',
      'position:absolute;left:50%;top:42%;transform:translate(-50%,-50%);width:78%;box-sizing:border-box;padding:14px 12px;border-radius:14px;background:rgba(18,24,34,0.96);border:1px solid rgba(140,190,255,0.55);color:#eaf2ff;text-align:center;pointer-events:auto;box-shadow:0 10px 30px rgba(0,0,0,0.6);z-index:40;',
    );
    root.className = 'scam-ad-popup';
    const titleEl = createEl('div', 'font-size:14px;font-weight:700;line-height:1.3;', scam.title);
    const bodyEl = createEl(
      'div',
      'margin-top:6px;font-size:11px;line-height:1.5;color:#b9c8e0;',
      scam.body,
    );
    const hintEl = createEl(
      'div',
      'margin-top:6px;font-size:9px;color:#7f8ca6;',
      '纯整活假弹窗 · 不跳转任何广告',
    );
    const closeBtn = createEl(
      'button',
      'margin-top:8px;padding:6px 16px;border-radius:8px;border:1px solid #8ab4ff;background:#2a4b7c;color:#ffffff;font-size:12px;font-weight:700;cursor:pointer;transition:transform 0.12s linear;',
      '关闭',
    );
    closeBtn.type = 'button';
    root.append(titleEl, bodyEl, hintEl, closeBtn);

    const entry: AdEntry = {
      kind: 'FAKE_AD_POPUP',
      root,
      titleEl,
      bodyEl,
      closeBtn,
      closeDodgeMax: Math.max(0, Math.floor(scam.closeDodgeMax)),
      dodgesUsed: 0,
    };
    closeBtn.addEventListener('click', () => {
      this.handleAdClose(scam.scamId, entry);
    });
    this.element.append(root);
    return entry;
  }

  private handleAdClose(scamId: string, entry: AdEntry): void {
    if (this.entries.get(scamId) !== entry) return;
    if (entry.dodgesUsed < entry.closeDodgeMax) {
      // 关闭按钮先躲避（最多 closeDodgeMax 次），不触发关闭指令
      entry.dodgesUsed += 1;
      this.applyAdDodge(entry, scamId, entry.dodgesUsed);
      return;
    }
    this.options.onCommand({ type: 'DISMISS_FAKE_AD', scamId, tick: this.currentTick });
  }

  /** 确定性躲避位移：仅由 scamId 与躲避次数推导，绝不使用随机数 */
  private applyAdDodge(entry: AdEntry, scamId: string, dodgeIndex: number): void {
    const hash = hashString(scamId);
    const mixed = (hash + dodgeIndex * 7919) >>> 0;
    const dx = ((mixed % 41) - 20) * 2;
    const dy = (((mixed >>> 6) % 21) - 10) * 2;
    const scaleBps = Math.max(7000, 10000 - dodgeIndex * 1600);
    const scale = scaleBps / 10000;
    entry.closeBtn.style.transform = `translate(${dx}px, ${dy}px) scale(${scale})`;
  }

  private createAnnounceEntry(scam: FakeAnnouncementEvent): AnnounceEntry {
    const root = createEl(
      'div',
      'position:absolute;left:50%;top:7%;transform:translateX(-50%);max-width:88%;box-sizing:border-box;display:flex;align-items:center;gap:6px;padding:6px 12px;border-radius:999px;background:rgba(40,14,14,0.92);border:1px solid rgba(255,170,120,0.7);color:#ffe3cf;font-size:11px;pointer-events:auto;z-index:35;',
    );
    root.className = 'scam-fake-announce';
    const badgeEl = createEl('span', 'flex:none;font-weight:700;color:#ffb37a;', '系统公告');
    const textEl = createEl(
      'span',
      'overflow:hidden;text-overflow:ellipsis;white-space:nowrap;',
      scam.text,
    );
    root.append(badgeEl, textEl);
    this.element.append(root);
    return { kind: 'FAKE_SYSTEM_ANNOUNCEMENT', root, textEl };
  }

  private createAvatarEntry(scam: HiddenAvatarEvent): AvatarEntry {
    const anchor = this.options.resolveAnchor ? this.options.resolveAnchor(scam.slot) : null;
    const root = createEl(
      'button',
      anchor
        ? 'position:absolute;inset:0;width:100%;height:100%;box-sizing:border-box;padding:2px;border-radius:8px;border:1px solid rgba(226,184,255,0.9);background:rgba(110,36,150,0.94);color:#ffffff;font-size:8px;font-weight:700;line-height:1.1;cursor:pointer;pointer-events:auto;overflow:hidden;z-index:25;'
        : 'position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);padding:6px 10px;border-radius:8px;border:1px solid rgba(226,184,255,0.9);background:rgba(110,36,150,0.94);color:#ffffff;font-size:10px;font-weight:700;cursor:pointer;pointer-events:auto;z-index:25;',
    );
    root.type = 'button';
    root.className = 'scam-hidden-avatar';
    const hpEl = createEl(
      'span',
      'display:block;pointer-events:none;',
      `化身 ${scam.hp}/${scam.maxHp}`,
    );
    root.append(hpEl);
    if (anchor) {
      anchor.append(root);
    } else {
      this.element.append(root);
    }
    root.addEventListener('click', (event) => {
      event.stopPropagation();
      this.options.onCommand({
        type: 'CLICK_UI_AVATAR',
        avatarEntityId: scam.avatarEntityId,
        tick: this.currentTick,
      });
    });
    return { kind: 'UI_HIDDEN_AVATAR', root, hpEl };
  }
}
