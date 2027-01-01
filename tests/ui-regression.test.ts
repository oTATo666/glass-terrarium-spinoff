import { describe, expect, it, vi } from 'vitest';
import { BattleEngine, MetaProfileStore } from '@/core';
import { createDouyinMockAdapter } from '@/mocks/douyinMock';
import {
  ALL_BOSSES,
  ALL_UNITS,
  DEATH_EXHIBITS,
  QUICK_PHRASES,
  STORY_FRAGMENTS,
  SYSTEM_CONFIGS,
} from '@/data';
import {
  BASE_MAX_HP,
  DEPLOY_ENERGY_INITIAL,
  DEPLOY_OVERHEAT_MAX_STACKS,
  DEPLOY_OVERHEAT_TAX_PER_STACK,
} from '@/types';
import { MetaShellController } from '@/ui/MetaShellController';

interface FakeEl {
  tagName: string;
  id: string;
  className: string;
  textContent: string;
  style: { cssText: string; display: string; setProperty: (k: string, v: string) => void; [key: string]: unknown };
  type: string;
  disabled: boolean;
  value: string;
  title: string;
  width: number;
  height: number;
  children: FakeEl[];
  attrs: Map<string, string>;
  listeners: Map<string, Array<(ev: { stopPropagation: () => void }) => void>>;
  append: (...nodes: FakeEl[]) => void;
  replaceChildren: (...nodes: FakeEl[]) => void;
  setAttribute: (k: string, v: string) => void;
  getAttribute: (k: string) => string | null;
  addEventListener: (k: string, fn: (ev: { stopPropagation: () => void }) => void) => void;
  removeEventListener: () => void;
  click: () => void;
  getContext: () => Record<string, unknown>;
  remove: () => void;
}

function createFakeElement(tag: string): FakeEl {
  const el: FakeEl = {
    tagName: tag.toUpperCase(),
    id: '',
    className: '',
    textContent: '',
    style: { cssText: '', display: '', setProperty() {} },
    type: '',
    disabled: false,
    value: '',
    title: '',
    width: 0,
    height: 0,
    children: [],
    attrs: new Map(),
    listeners: new Map(),
    append(...nodes: FakeEl[]) {
      this.children.push(...nodes);
    },
    replaceChildren(...nodes: FakeEl[]) {
      this.children = [...nodes];
    },
    setAttribute(k: string, v: string) {
      this.attrs.set(k, v);
    },
    getAttribute(k: string) {
      return this.attrs.get(k) ?? null;
    },
    addEventListener(k: string, fn: (ev: { stopPropagation: () => void }) => void) {
      const list = this.listeners.get(k) ?? [];
      list.push(fn);
      this.listeners.set(k, list);
    },
    removeEventListener() {},
    click() {
      const list = this.listeners.get('click') ?? [];
      for (const fn of list) {
        fn({ stopPropagation() {} });
      }
    },
    getContext() {
      return new Proxy(
        {
          createLinearGradient: () => ({ addColorStop: () => {} }),
          createRadialGradient: () => ({ addColorStop: () => {} }),
          measureText: () => ({ width: 0 }),
        },
        {
          get(target, prop) {
            if (prop in target) return (target as Record<string | symbol, unknown>)[prop];
            return () => {};
          },
          set() {
            return true;
          },
        },
      );
    },
    remove() {},
  };
  return el;
}

function findByAttr(root: FakeEl, key: string, value: string): FakeEl | null {
  if (root.getAttribute(key) === value) return root;
  for (const child of root.children) {
    const found = findByAttr(child, key, value);
    if (found) return found;
  }
  return null;
}

describe('P0/P1/P2 线上试玩回归测试', () => {
  it('P0-1 返回来源统一：首屏打开面板关闭回首屏，局内打开关闭回对局', () => {
    const originalDoc = (globalThis as { document?: unknown }).document;
    (globalThis as { document?: unknown }).document = {
      createElement: (tag: string) => createFakeElement(tag),
      addEventListener: () => {},
      removeEventListener: () => {},
    };
    try {
      const store = new MetaProfileStore(createDouyinMockAdapter());
      const shell = new MetaShellController({
        store,
        onStartScenario: vi.fn(),
        onApplyDeck: vi.fn(),
      });

      // 未开局前：打开首屏 -> 打开图鉴 -> 关闭必须回到 TERMINAL
      shell.setMatchActive(false);
      shell.openOverlay('TERMINAL');
      expect(shell.getActiveOverlay()).toBe('TERMINAL');

      shell.openOverlay('COMPENDIUM', 'TERMINAL');
      expect(shell.getActiveOverlay()).toBe('COMPENDIUM');
      expect(shell.getReturnTarget()).toBe('TERMINAL');

      shell.closeCurrentPanel();
      expect(shell.getActiveOverlay()).toBe('TERMINAL');

      // 从首屏打开卡组/陈列室同样返回首屏
      shell.openOverlay('DECK_BUILDER', 'TERMINAL');
      shell.closeCurrentPanel();
      expect(shell.getActiveOverlay()).toBe('TERMINAL');

      shell.openOverlay('DEATH_GALLERY', 'TERMINAL');
      shell.closeCurrentPanel();
      expect(shell.getActiveOverlay()).toBe('TERMINAL');

      // 主动进入对局后：从局内打开图鉴 -> 关闭回到对局（无 overlay）
      shell.setMatchActive(true);
      shell.closeAll();
      expect(shell.getActiveOverlay()).toBeNull();

      shell.openOverlay('COMPENDIUM', 'MATCH');
      expect(shell.getReturnTarget()).toBe('MATCH');
      shell.closeCurrentPanel();
      expect(shell.getActiveOverlay()).toBeNull();

      // 验证陈列室关闭按钮单次点击即触发关闭
      shell.openOverlay('DEATH_GALLERY', 'MATCH');
      const galleryRoot = shell.root.children[3] as unknown as FakeEl;
      const closeBtn = findByAttr(galleryRoot, 'data-meta-action', 'CLOSE_META_PANEL');
      expect(closeBtn).not.toBeNull();
      closeBtn?.click();
      expect(shell.getActiveOverlay()).toBeNull();
    } finally {
      (globalThis as { document?: unknown }).document = originalDoc;
    }
  });

  it('P0-3 第 2 回合基地血量同帧重置为 1000/1000，且结算瞬间清除混淆诈骗保证血量一致', () => {
    const engine = new BattleEngine({ seed: 6001 });
    engine.dispatchCommand({ type: 'START_COMBAT_NOW', tick: engine.tick });
    engine.debugTriggerScam('HP_BAR_SWAP');
    expect(engine.getRenderSnapshot().hud.isHpSwapped).toBe(true);

    // 玩家基地归零触发结算
    engine.applyBaseDamage('PLAYER', BASE_MAX_HP);
    engine.stepTick();
    const settledSnap = engine.getRenderSnapshot();
    expect(settledSnap.hud.phase).toBe('ROUND_RESULT');
    expect(settledSnap.settlement?.didWin).toBe(false);
    expect(settledSnap.hud.isHpSwapped).toBe(false);
    expect(settledSnap.hud.player.hp).toBe(0);
    expect(settledSnap.hud.enemy.hp).toBe(BASE_MAX_HP);

    // 点击进入下一回合：同一帧（无需再 stepTick）HUD 基地血量必须立刻恢复 1000/1000
    engine.dispatchCommand({ type: 'START_NEXT_ROUND', tick: engine.tick });
    const round2Snap = engine.getRenderSnapshot();
    expect(round2Snap.hud.round).toBe(2);
    expect(round2Snap.hud.player.hp).toBe(BASE_MAX_HP);
    expect(round2Snap.hud.enemy.hp).toBe(BASE_MAX_HP);
    expect(round2Snap.hud.player.emergencyPulseReady).toBe(true);
    expect(round2Snap.hud.enemy.emergencyPulseReady).toBe(true);
  });

  it('P1-6 玩家可见文案零技术黑话泄漏（无 params. / Bps / ticks / 全大写枚举）', () => {
    const leakRules: readonly { name: string; regex: RegExp }[] = [
      { name: 'params.*', regex: /\bparams\./ },
      { name: 'Bps/bps', regex: /[Bb]ps\b/ },
      { name: 'tick/ticks', regex: /\bticks?\b/i },
      { name: 'ALL_CAPS_ENUM', regex: /\b[A-Z]{2,}_[A-Z0-9_]+\b/ },
      {
        name: 'STATUS_ENUM',
        regex: /\b(?:POLLUTED|SILENCE|SILENCED|SLOWED|INVINCIBLE|REVIVING|CRITICAL|PUDDLE|DIRECT|STUNNED|DISGUISED|ERASED|DEAD|ALIVE|NONE)\b/,
      },
    ];

    const checkText = (label: string, text: string | undefined) => {
      if (!text) return;
      for (const rule of leakRules) {
        expect(rule.regex.test(text), `${label} leaked ${rule.name}: ${text}`).toBe(false);
      }
    };

    for (const unit of ALL_UNITS) {
      checkText(`${unit.id}.mechanismSummary`, unit.mechanismSummary);
      checkText(`${unit.id}.counterSummary`, unit.counterSummary);
    }
    for (const boss of ALL_BOSSES) {
      checkText(`${boss.id}.subtitle`, boss.subtitle);
      checkText(`${boss.id}.mechanismSummary`, boss.mechanismSummary);
      checkText(`${boss.id}.counterSummary`, boss.counterSummary);
    }
    for (const sys of SYSTEM_CONFIGS) {
      checkText(`${sys.id}.positiveSummary`, sys.positiveSummary);
      checkText(`${sys.id}.drawbackSummary`, sys.drawbackSummary);
      checkText(`${sys.id}.flavorText`, sys.flavorText);
      checkText(`${sys.id}.triggerHint`, sys.triggerHint);
    }
    for (const ex of DEATH_EXHIBITS) {
      checkText(`${ex.id}.description`, ex.description);
    }
    for (const frag of STORY_FRAGMENTS) {
      checkText(`${frag.id}.redactedText`, frag.redactedText);
      checkText(`${frag.id}.teaserHook`, frag.teaserHook);
    }
    for (const phrase of QUICK_PHRASES) {
      checkText(`${phrase.id}.text`, phrase.text);
    }
  });

  it('P2-11 第 1 回合敌军压力降为 12 单位，初始 75 能量与过热上限 2×8 避免新手卡费空过', () => {
    expect(DEPLOY_ENERGY_INITIAL).toBe(75);
    expect(DEPLOY_OVERHEAT_MAX_STACKS).toBe(2);
    expect(DEPLOY_OVERHEAT_MAX_STACKS * DEPLOY_OVERHEAT_TAX_PER_STACK).toBe(16);

    const engine = new BattleEngine({ seed: 6002 });
    const prep = engine.getRenderSnapshot();
    const totalWave1 = (prep.hud.waveBriefing?.entries ?? []).reduce((sum, e) => sum + e.count, 0);
    expect(totalWave1).toBe(12);
    expect(prep.hud.player.deployEnergy).toBe(75);

    // 连续部署 3 张牌（含 2 次过热税后）均处于合理费用区间，不出现 80-100 锁死
    engine.dispatchCommand({ type: 'START_COMBAT_NOW', tick: engine.tick });
    for (let i = 0; i < 3; i += 1) {
      for (let t = 0; t < 20; t += 1) engine.stepTick();
      const card = engine.getRenderSnapshot().hud.draftCards[0];
      engine.dispatchCommand({ type: 'DEPLOY_CARD', cardId: card.cardId, tick: engine.tick });
    }
    const snap = engine.getRenderSnapshot();
    expect(snap.hud.deployOverheatStacks ?? 0).toBeLessThanOrEqual(DEPLOY_OVERHEAT_MAX_STACKS);
    expect(snap.hud.player.unitCount).toBeGreaterThanOrEqual(3);
  });
});
