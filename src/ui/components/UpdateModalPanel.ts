import type { UpdateCheckResult } from '@/types';
import { APP_BUILD_ID, APP_VERSION } from '@/types';
import { PIXEL_FONT_FAMILY, PIXEL_UI_COLORS as C } from './pixelCanvas';

export interface UpdateModalPanelOptions {
  readonly onCheckNow: () => void;
  readonly onApplyUpdate: () => void;
  readonly onClose: () => void;
}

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

/**
 * 在线检查更新与版本协议核验弹窗（零 innerHTML / 零 backdrop-filter）。
 */
export class UpdateModalPanel {
  readonly element: HTMLDivElement;
  private readonly statusBadgeEl: HTMLDivElement;
  private readonly versionEl: HTMLDivElement;
  private readonly messageEl: HTMLDivElement;
  private readonly changelogListEl: HTMLUListElement;
  private readonly applyBtn: HTMLButtonElement;
  private readonly checkBtn: HTMLButtonElement;

  constructor(options: UpdateModalPanelOptions) {
    this.element = createEl(
      'div',
      `position:absolute;inset:0;display:none;align-items:center;justify-content:center;background:rgba(7,6,15,0.84);pointer-events:auto;z-index:78;font-family:${PIXEL_FONT_FAMILY};color:${C.text};`,
    );
    this.element.className = 'update-modal-panel';

    const card = createEl(
      'div',
      `width:86%;max-height:80%;overflow:auto;box-sizing:border-box;display:flex;flex-direction:column;gap:8px;padding:14px 12px 12px;border-radius:5px;background:linear-gradient(180deg,rgba(32,22,60,0.98) 0%,rgba(12,9,26,0.99) 100%);border:1.5px solid ${C.gold};box-shadow:inset 0 1px 0 rgba(255,255,255,0.18),inset 0 0 0 1px rgba(98,230,216,0.34),0 14px 40px rgba(0,0,0,0.88);`,
    );

    const header = createEl('div', 'display:flex;align-items:center;justify-content:space-between;');
    header.append(
      createEl(
        'div',
        `font-size:13px;font-weight:700;color:${C.cyan};letter-spacing:0.6px;`,
        '🔄 版本检测与更新终端',
      ),
    );
    const closeBtn = createEl(
      'button',
      `padding:3px 8px;border:1px solid ${C.crimson};background:${C.bgPanel};color:#ffd0d8;font-family:inherit;font-size:10px;font-weight:700;cursor:pointer;`,
      '关闭',
    );
    closeBtn.type = 'button';
    closeBtn.addEventListener('click', () => options.onClose());
    header.append(closeBtn);

    this.statusBadgeEl = createEl(
      'div',
      `padding:5px 8px;text-align:center;font-size:11px;font-weight:700;border:1.5px solid ${C.cyanDim};background:${C.bgDeep};color:${C.cyan};`,
      '待检查更新',
    );

    this.versionEl = createEl(
      'div',
      `font-size:10px;line-height:1.5;color:${C.textDim};font-variant-numeric:tabular-nums;`,
      `当前版本：v${APP_VERSION}（构建 ${APP_BUILD_ID}）`,
    );

    this.messageEl = createEl(
      'div',
      `font-size:10px;line-height:1.45;color:${C.text};`,
      '点击下方按钮向站点清单 /version.json 检查是否有新版本发布。',
    );

    this.changelogListEl = createEl(
      'ul',
      `margin:0;padding-left:18px;font-size:9.5px;line-height:1.5;color:${C.textDim};display:none;`,
    );

    const btnRow = createEl('div', 'display:flex;gap:7px;margin-top:4px;');
    this.checkBtn = createEl(
      'button',
      `flex:1;padding:8px 6px;border:1.5px solid ${C.cyan};background:#122b3f;color:${C.cyan};font-family:inherit;font-size:10.5px;font-weight:700;cursor:pointer;`,
      '🔄 立即检查',
    );
    this.checkBtn.type = 'button';
    this.checkBtn.addEventListener('click', () => options.onCheckNow());

    this.applyBtn = createEl(
      'button',
      `flex:1.2;display:none;padding:8px 6px;border:2px solid ${C.gold};background:linear-gradient(90deg,#59152b,#8a1d3d);color:${C.gold};font-family:inherit;font-size:10.5px;font-weight:700;cursor:pointer;`,
      '⚡ 刷新应用更新',
    );
    this.applyBtn.type = 'button';
    this.applyBtn.addEventListener('click', () => options.onApplyUpdate());

    btnRow.append(this.checkBtn, this.applyBtn);
    card.append(header, this.statusBadgeEl, this.versionEl, this.messageEl, this.changelogListEl, btnRow);
    this.element.append(card);
  }

  render(result: UpdateCheckResult): void {
    this.element.style.display = 'flex';
    this.checkBtn.disabled = result.status === 'CHECKING';
    this.checkBtn.style.opacity = result.status === 'CHECKING' ? '0.5' : '1';

    const remoteLabel = result.remoteVersion
      ? `\n远端版本：v${result.remoteVersion}（构建 ${result.remoteBuildId ?? '-'}）`
      : '';
    this.versionEl.textContent = `当前版本：v${result.currentVersion}（构建 ${result.currentBuildId}）${remoteLabel}`;
    this.messageEl.textContent = result.message;

    if (result.status === 'UP_TO_DATE') {
      this.statusBadgeEl.textContent = '✔ 已是最新版本';
      this.statusBadgeEl.style.borderColor = C.cyan;
      this.statusBadgeEl.style.color = C.cyan;
      this.applyBtn.style.display = 'none';
    } else if (result.status === 'UPDATE_AVAILABLE') {
      this.statusBadgeEl.textContent = '🆕 发现新版本可升级';
      this.statusBadgeEl.style.borderColor = C.gold;
      this.statusBadgeEl.style.color = C.gold;
      this.applyBtn.style.display = 'block';
    } else if (result.status === 'PROTOCOL_OUTDATED') {
      this.statusBadgeEl.textContent = '⚠ 联机协议过旧 · 必须更新';
      this.statusBadgeEl.style.borderColor = C.crimson;
      this.statusBadgeEl.style.color = '#ff99ae';
      this.applyBtn.style.display = 'block';
    } else if (result.status === 'CHECKING') {
      this.statusBadgeEl.textContent = '⏳ 正在连接更新清单…';
      this.statusBadgeEl.style.borderColor = C.purple;
      this.statusBadgeEl.style.color = C.purple;
      this.applyBtn.style.display = 'none';
    } else if (result.status === 'ERROR') {
      this.statusBadgeEl.textContent = '✕ 检查更新失败';
      this.statusBadgeEl.style.borderColor = C.crimson;
      this.statusBadgeEl.style.color = '#ff99ae';
      this.applyBtn.style.display = 'none';
    }

    if (result.changelog.length > 0) {
      this.changelogListEl.style.display = 'block';
      this.changelogListEl.replaceChildren(
        ...result.changelog.map((line) => createEl('li', 'margin-top:2px;', line)),
      );
    } else {
      this.changelogListEl.style.display = 'none';
      this.changelogListEl.replaceChildren();
    }
  }

  hide(): void {
    this.element.style.display = 'none';
  }
}
