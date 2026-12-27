import { BattleEngine, MetaProfileStore, type PlayScenarioId } from '@/core';
import { createDouyinMockAdapter } from '@/mocks/douyinMock';
import { TICK_MS } from '@/types';
import { MetaShellController } from '@/ui/MetaShellController';
import { WebCanvasRenderer } from '@/ui/WebCanvasRenderer';

const canvas = document.getElementById('battle-canvas') as HTMLCanvasElement | null;
const hudRoot = document.getElementById('hud-root');
const debugToggle = document.getElementById('debug-toggle') as HTMLButtonElement | null;
const debugDrawer = document.getElementById('debug-drawer');

if (canvas && hudRoot) {
  const platform = createDouyinMockAdapter();
  const profileStore = new MetaProfileStore(platform);
  const engine = new BattleEngine({
    seed: 20261226,
    scenario: 'SIEGE_NIGHTMARE',
    platform,
    deckUnitIds: profileStore.getState().selectedDeckUnitIds,
  });
  const renderer = new WebCanvasRenderer(canvas, hudRoot);

  // 首次交互解锁程序化 Web Audio 音效引擎
  window.addEventListener(
    'pointerdown',
    () => {
      renderer.unlockAudio();
    },
    { once: true },
  );

  let paused = false;
  let lastTimestampMs: number | null = null;
  let accumulatorMs = 0;

  const metaEl = document.createElement('div');
  metaEl.className = 'dbg-meta';

  function updateDebugPanel(): void {
    const snap = engine.getRenderSnapshot();
    const pool = engine.getPoolStats();
    const profile = profileStore.getState();
    metaEl.textContent =
      `场景: ${engine.getScenario()} | 阶段: ${snap.hud.phase}\n` +
      `Tick: ${snap.tick} | 回合: ${snap.hud.round} | 实体: ${snap.entities.length}\n` +
      `基地: ${snap.hud.player.hp}/${snap.hud.player.maxHp} vs ${snap.hud.enemy.hp}/${snap.hud.enemy.maxHp}\n` +
      `能量: ${snap.hud.player.deployEnergy ?? 0}/${snap.hud.player.deployEnergyMax ?? 100} | 死亡: ${profile.totalDeaths}\n` +
      `对象池: active=${pool.active} pooled=${pool.pooled} alloc=${pool.allocated}`;
  }

  const metaShell = new MetaShellController({
    store: profileStore,
    onStartScenario: (scenario) => {
      engine.startScenario(scenario);
      const snap = engine.getRenderSnapshot();
      metaShell.syncFromSnapshot(snap, engine.getNarrativeLog());
      renderer.render(snap);
      updateDebugPanel();
    },
    onApplyDeck: (deckIds) => {
      engine.setDeckUnitIds(deckIds);
      const snap = engine.getRenderSnapshot();
      renderer.render(snap);
      updateDebugPanel();
    },
  });

  function renderAndSync(): void {
    const snap = engine.getRenderSnapshot();
    metaShell.syncFromSnapshot(snap, engine.getNarrativeLog());
    renderer.render(snap);
    updateDebugPanel();
  }

  renderer.setOpenMetaHandler((target) => {
    metaShell.openOverlay(target);
  });

  renderer.mount((cmd) => {
    engine.dispatchCommand(cmd);
    renderAndSync();
  });
  metaShell.mount(hudRoot);
  metaShell.openOverlay('TERMINAL');

  if (debugToggle && debugDrawer) {
    debugToggle.addEventListener('click', () => {
      const nextHidden = !debugDrawer.hidden;
      debugDrawer.hidden = nextHidden;
      debugToggle.setAttribute('aria-expanded', nextHidden ? 'false' : 'true');
      debugToggle.textContent = nextHidden ? '⚙ 调试台' : '✕ 收起';
      if (!nextHidden) updateDebugPanel();
    });
  }

  if (debugDrawer) {
    const title = document.createElement('div');
    title.className = 'dbg-title';
    title.textContent = 'Phase 1.5 调试抽屉';

    const scenarioLabel = document.createElement('div');
    scenarioLabel.className = 'dbg-group-label';
    scenarioLabel.textContent = '场景切换';

    const scenarioGrid = document.createElement('div');
    scenarioGrid.className = 'dbg-grid';

    const scenarios: readonly { id: PlayScenarioId; label: string }[] = [
      { id: 'SIEGE_NIGHTMARE', label: '🔥 阴间围城' },
      { id: 'PVP_STANDARD', label: '标准 PvP' },
      { id: 'BOSS_LANDLADY', label: '记仇老板娘' },
      { id: 'BOSS_BRANCH', label: '坏档枯枝' },
      { id: 'BOSS_TYRANT', label: '堵门暴君' },
      { id: 'BOSS_LOOM', label: '因果织布机' },
      { id: 'BOSS_HIVE', label: '废案母巢' },
      { id: 'BOSS_PSEUDO_GOD', label: '⚡ Lv.9999伪神' },
      { id: 'BOSS_PARADOX_BOX', label: '▣ 嵌套悖论箱' },
      { id: 'BOSS_ABSOLUTE_NUM', label: '✊ 绝对数值体' },
      { id: 'GOOSE_STRESS', label: '200鹅合体压测' },
    ];
    for (const item of scenarios) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'dbg-btn';
      btn.textContent = item.label;
      btn.addEventListener('click', () => {
        engine.startScenario(item.id);
        renderer.render(engine.getRenderSnapshot());
        updateDebugPanel();
      });
      scenarioGrid.append(btn);
    }

    const scamLabel = document.createElement('div');
    scamLabel.className = 'dbg-group-label';
    scamLabel.textContent = '一键触发 UI 诈骗';

    const scamGrid = document.createElement('div');
    scamGrid.className = 'dbg-grid';

    const scams: readonly {
      label: string;
      type:
        | 'RUNAWAY_CARD'
        | 'HP_BAR_SWAP'
        | 'FAKE_AD_POPUP'
        | 'INK_BLACKOUT_CARD'
        | 'FAKE_SYSTEM_ANNOUNCEMENT'
        | 'UNILATERAL_SPEED_UP';
    }[] = [
      { label: '逃跑卡牌', type: 'RUNAWAY_CARD' },
      { label: '血条互换', type: 'HP_BAR_SWAP' },
      { label: '假广告弹窗', type: 'FAKE_AD_POPUP' },
      { label: '墨水涂黑', type: 'INK_BLACKOUT_CARD' },
      { label: '假系统公告', type: 'FAKE_SYSTEM_ANNOUNCEMENT' },
      { label: '单方面2倍速', type: 'UNILATERAL_SPEED_UP' },
    ];
    for (const item of scams) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'dbg-btn';
      btn.textContent = item.label;
      btn.addEventListener('click', () => {
        engine.debugTriggerScam(item.type);
        renderer.render(engine.getRenderSnapshot());
        updateDebugPanel();
      });
      scamGrid.append(btn);
    }

    const loopLabel = document.createElement('div');
    loopLabel.className = 'dbg-group-label';
    loopLabel.textContent = '帧循环控制';

    const loopGrid = document.createElement('div');
    loopGrid.className = 'dbg-grid';

    const pauseBtn = document.createElement('button');
    pauseBtn.type = 'button';
    pauseBtn.className = 'dbg-btn';
    pauseBtn.textContent = '暂停';
    pauseBtn.addEventListener('click', () => {
      paused = !paused;
      pauseBtn.textContent = paused ? '继续' : '暂停';
    });

    const stepBtn = document.createElement('button');
    stepBtn.type = 'button';
    stepBtn.className = 'dbg-btn';
    stepBtn.textContent = '单步 +1 Tick';
    stepBtn.addEventListener('click', () => {
      engine.stepTick();
      renderer.render(engine.getRenderSnapshot());
      updateDebugPanel();
    });

    const sysLabel = document.createElement('div');
    sysLabel.className = 'dbg-group-label';
    sysLabel.textContent = '测试残缺系统';

    const sysGrid = document.createElement('div');
    sysGrid.className = 'dbg-grid';

    const sysPresets: readonly { label: string; ids: readonly string[] }[] = [
      { label: 'S01+S04冲突', ids: ['S01', 'S04'] },
      { label: 'S05+S08冲突', ids: ['S05', 'S08'] },
    ];
    for (const preset of sysPresets) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'dbg-btn';
      btn.textContent = preset.label;
      btn.addEventListener('click', () => {
        for (const id of preset.ids) engine.equipSystem(id);
        renderer.render(engine.getRenderSnapshot());
        updateDebugPanel();
      });
      sysGrid.append(btn);
    }

    const addDeathBtn = document.createElement('button');
    addDeathBtn.type = 'button';
    addDeathBtn.className = 'dbg-btn';
    addDeathBtn.textContent = '+5 死亡测碎片墙';
    addDeathBtn.addEventListener('click', () => {
      profileStore.addDeathsForDebug(5);
      metaShell.refreshActiveOverlay();
      updateDebugPanel();
    });

    const openTermBtn = document.createElement('button');
    openTermBtn.type = 'button';
    openTermBtn.className = 'dbg-btn';
    openTermBtn.textContent = '回核验终端';
    openTermBtn.addEventListener('click', () => {
      metaShell.openOverlay('TERMINAL');
    });

    sysGrid.append(addDeathBtn, openTermBtn);

    loopGrid.append(pauseBtn, stepBtn);
    debugDrawer.replaceChildren(
      title,
      metaEl,
      scenarioLabel,
      scenarioGrid,
      scamLabel,
      scamGrid,
      sysLabel,
      sysGrid,
      loopLabel,
      loopGrid,
    );
  }

  renderer.render(engine.getRenderSnapshot());
  updateDebugPanel();

  // 使用 requestAnimationFrame 回调参数计算 dt，严禁调用 performance.now() / Date.now()
  const frameLoop = (timestampMs: number): void => {
    if (lastTimestampMs === null) {
      lastTimestampMs = timestampMs;
    }
    const rawDelta = timestampMs - lastTimestampMs;
    lastTimestampMs = timestampMs;
    const clampedDelta = Math.max(0, Math.min(200, rawDelta));

    if (!paused && !metaShell.isOverlayOpen()) {
      accumulatorMs += clampedDelta;
      let stepped = false;
      while (accumulatorMs >= TICK_MS) {
        engine.stepTick();
        accumulatorMs -= TICK_MS;
        stepped = true;
      }
      if (stepped) {
        renderAndSync();
      } else {
        renderer.renderVisualFrame(clampedDelta);
      }
    }

    window.requestAnimationFrame(frameLoop);
  };

  window.requestAnimationFrame(frameLoop);
}
