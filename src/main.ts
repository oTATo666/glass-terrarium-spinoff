import { BattleEngine, MetaProfileStore, type PlayScenarioId } from '@/core';
import { createWebPlatformAdapter } from '@/mocks/webPlatform';
import {
  MultiplayerSession,
  applyAppUpdate,
  checkForAppUpdate,
  readInviteCodeFromUrl,
} from '@/network';
import type { UpdateCheckResult } from '@/types';
import { APP_BUILD_ID, APP_VERSION, TICK_MS } from '@/types';
import { MetaShellController } from '@/ui/MetaShellController';
import { WebCanvasRenderer } from '@/ui/WebCanvasRenderer';
import { InviteLobbyPanel, UpdateModalPanel } from '@/ui/components';

const canvas = document.getElementById('battle-canvas') as HTMLCanvasElement | null;
const hudRoot = document.getElementById('hud-root');
const debugToggle = document.getElementById('debug-toggle') as HTMLButtonElement | null;
const debugDrawer = document.getElementById('debug-drawer');

if (canvas && hudRoot) {
  const viteEnv = (import.meta as { readonly env?: { readonly DEV?: boolean } }).env;
  const isDebugVisible =
    viteEnv?.DEV === true ||
    new URLSearchParams(window.location.search).get('debug') === '1';

  const platform = createWebPlatformAdapter();
  const profileStore = new MetaProfileStore(platform);
  const engine = new BattleEngine({
    seed: 20261226,
    scenario: 'SIEGE_NIGHTMARE',
    platform,
    deckUnitIds: profileStore.getState().selectedDeckUnitIds,
  });
  const renderer = new WebCanvasRenderer(canvas, hudRoot);
  renderer.setDebugVisible(isDebugVisible);

  // 首次交互解锁程序化 Web Audio 音效引擎
  window.addEventListener(
    'pointerdown',
    () => {
      renderer.unlockAudio();
    },
    { once: true },
  );

  let paused = false;
  let hasActiveMatch = false;
  let modalReturnTarget: 'TERMINAL' | 'MATCH' = 'TERMINAL';
  let lastTimestampMs: number | null = null;
  let accumulatorMs = 0;
  let heartbeatAccumMs = 0;
  let inviteLobbyOpen = false;
  /** 严格隔离「联机模式」与「单人模式」：断线绝不静默退化回单人推帧 */
  let onlineModeActive = false;
  let disconnectOverlayOpen = false;
  let latestUpdateResult: UpdateCheckResult = {
    status: 'IDLE',
    currentVersion: APP_VERSION,
    currentBuildId: APP_BUILD_ID,
    remoteVersion: null,
    remoteBuildId: null,
    changelog: [],
    forceReload: false,
    message: '点击「立即检查」向版本清单检查是否有新版本发布。',
  };

  const metaEl = document.createElement('div');
  metaEl.className = 'dbg-meta';

  // 联机状态徽章（置于顶部阶段条与 Boss 面板之间的净空带，绝不压盖底部卡牌）
  const onlineBadgeEl = document.createElement('div');
  onlineBadgeEl.style.cssText =
    'position:absolute;left:50%;top:164px;transform:translateX(-50%);display:none;align-items:center;gap:6px;padding:2px 8px;border:1.5px solid #ffd166;background:rgba(24,14,42,0.95);color:#ffd166;font-size:9px;font-weight:700;z-index:22;pointer-events:auto;white-space:nowrap;box-shadow:0 2px 10px rgba(0,0,0,0.65);';
  const onlineBadgeText = document.createElement('span');
  const onlineLeaveBtn = document.createElement('button');
  onlineLeaveBtn.type = 'button';
  onlineLeaveBtn.textContent = '退出联机';
  onlineLeaveBtn.style.cssText =
    'padding:1px 5px;border:1px solid #ff2e55;background:#3a0d1d;color:#ffd0da;font-family:inherit;font-size:8.5px;font-weight:700;cursor:pointer;';
  onlineBadgeEl.append(onlineBadgeText, onlineLeaveBtn);

  // 联机断线中断遮罩（防止对手断线后静默变单人）
  const disconnectOverlayEl = document.createElement('div');
  disconnectOverlayEl.style.cssText =
    'position:absolute;inset:0;display:none;align-items:center;justify-content:center;background:rgba(7,6,15,0.82);z-index:76;pointer-events:auto;';
  const disconnectCard = document.createElement('div');
  disconnectCard.style.cssText =
    'width:82%;padding:16px 14px;display:flex;flex-direction:column;gap:10px;text-align:center;background:linear-gradient(180deg,rgba(42,16,38,0.98),rgba(14,9,26,0.99));border:2px solid #ff2e55;box-shadow:0 12px 38px rgba(0,0,0,0.88);color:#e8f1ff;';
  const disconnectTitle = document.createElement('div');
  disconnectTitle.style.cssText = 'font-size:15px;font-weight:700;color:#ffd166;';
  disconnectTitle.textContent = '⚡ 联机连接已中断';
  const disconnectMsg = document.createElement('div');
  disconnectMsg.style.cssText = 'font-size:11px;line-height:1.5;color:#ffd0da;';
  disconnectMsg.textContent = '与对手的连接已断开，对局已暂停（不会自动切换为单人模式）。';
  const disconnectBtnRow = document.createElement('div');
  disconnectBtnRow.style.cssText = 'display:flex;gap:8px;justify-content:center;';
  const backToLobbyBtn = document.createElement('button');
  backToLobbyBtn.type = 'button';
  backToLobbyBtn.textContent = '🌐 返回联机大厅';
  backToLobbyBtn.style.cssText =
    'flex:1;padding:8px 6px;border:1.5px solid #62e6d8;background:#122b3f;color:#62e6d8;font-family:inherit;font-size:10.5px;font-weight:700;cursor:pointer;';
  const exitToSoloBtn = document.createElement('button');
  exitToSoloBtn.type = 'button';
  exitToSoloBtn.textContent = '⚔ 退出回单人';
  exitToSoloBtn.style.cssText =
    'flex:1;padding:8px 6px;border:1.5px solid #ffd166;background:#3b2610;color:#ffd166;font-family:inherit;font-size:10.5px;font-weight:700;cursor:pointer;';
  disconnectBtnRow.append(backToLobbyBtn, exitToSoloBtn);
  disconnectCard.append(disconnectTitle, disconnectMsg, disconnectBtnRow);
  disconnectOverlayEl.append(disconnectCard);

  let stepBtnRef: HTMLButtonElement | null = null;

  const hideDisconnectOverlay = (): void => {
    disconnectOverlayOpen = false;
    disconnectOverlayEl.style.display = 'none';
  };

  const enterMatch = (): void => {
    hasActiveMatch = true;
    metaShell.setMatchActive(true);
    renderer.setBattleUiVisible(true);
  };

  const restoreModalOrigin = (): void => {
    if (modalReturnTarget === 'TERMINAL' || (!hasActiveMatch && !onlineModeActive)) {
      renderer.setBattleUiVisible(false);
      metaShell.openOverlay('TERMINAL');
    } else {
      renderer.setBattleUiVisible(true);
      metaShell.closeAll();
    }
  };

  const exitOnlineToSolo = (targetScenario: PlayScenarioId = 'SIEGE_NIGHTMARE'): void => {
    onlineModeActive = false;
    hideDisconnectOverlay();
    multiplayer.leaveRoom();
    enterMatch();
    engine.startScenario(targetScenario);
    renderAndSync();
  };

  const getCurrentSnapshot = () =>
    onlineModeActive
      ? engine.getRenderSnapshot(multiplayer.getLocalFaction())
      : engine.getRenderSnapshot();

  function updateDebugPanel(): void {
    const snap = getCurrentSnapshot();
    const pool = engine.getPoolStats();
    const profile = profileStore.getState();
    const mpSnap = multiplayer.getSnapshot();
    const modeLabel = onlineModeActive ? '联机模式' : '单人模式';
    metaEl.textContent =
      `模式: ${modeLabel} | 版本: v${APP_VERSION} (${APP_BUILD_ID})\n` +
      `场景: ${engine.getScenario()} | 阶段: ${snap.hud.phase}\n` +
      `Tick: ${snap.tick} | 回合: ${snap.hud.round} | 实体: ${snap.entities.length}\n` +
      `基地: ${snap.hud.player.hp}/${snap.hud.player.maxHp} vs ${snap.hud.enemy.hp}/${snap.hud.enemy.maxHp}\n` +
      `联机: ${mpSnap.state} ${mpSnap.inviteCode || '-'} (T${mpSnap.turn}${mpSnap.desyncDetected ? ' 失步!' : ''})\n` +
      `能量: ${snap.hud.player.deployEnergy ?? 0}/${snap.hud.player.deployEnergyMax ?? 100} | 死亡: ${profile.totalDeaths}\n` +
      `对象池: active=${pool.active} pooled=${pool.pooled} alloc=${pool.allocated}`;

    if (stepBtnRef) {
      stepBtnRef.disabled = onlineModeActive;
      stepBtnRef.style.opacity = onlineModeActive ? '0.4' : '1';
    }

    if (onlineModeActive) {
      onlineBadgeEl.style.display = 'flex';
      const roleLabel = mpSnap.role === 'HOST' ? '房主' : '受邀方';
      if (mpSnap.state === 'DISCONNECTED' || mpSnap.state === 'ERROR') {
        onlineBadgeText.textContent = `🔴 联机中断 · 房 ${mpSnap.inviteCode}`;
      } else if (mpSnap.desyncDetected) {
        onlineBadgeText.textContent = `⚠ 房 ${mpSnap.inviteCode} 同步差异`;
      } else {
        onlineBadgeText.textContent = `🟢 联机房 ${mpSnap.inviteCode} · ${roleLabel}`;
      }
    } else {
      onlineBadgeEl.style.display = 'none';
    }
  }

  function renderAndSync(): void {
    const snap = getCurrentSnapshot();
    if (!onlineModeActive) {
      metaShell.syncFromSnapshot(snap, engine.getNarrativeLog());
    }
    renderer.render(snap);
    updateDebugPanel();
  }

  const multiplayer = new MultiplayerSession({
    onSnapshot: (mpSnap) => {
      if (inviteLobbyOpen) {
        inviteLobby.render(mpSnap);
      }
      if (
        onlineModeActive &&
        (mpSnap.state === 'DISCONNECTED' || mpSnap.state === 'ERROR') &&
        !disconnectOverlayOpen &&
        !inviteLobbyOpen
      ) {
        disconnectOverlayOpen = true;
        disconnectMsg.textContent =
          mpSnap.errorMessage || '与对手的连接已断开，对局已暂停（不会自动切换为单人模式）。';
        disconnectOverlayEl.style.display = 'flex';
      }
      updateDebugPanel();
    },
    onMatchStart: (cfg) => {
      onlineModeActive = true;
      hideDisconnectOverlay();
      accumulatorMs = 0;
      heartbeatAccumMs = 0;
      engine.startOnlineMatch(cfg);
      inviteLobbyOpen = false;
      inviteLobby.hide();
      enterMatch();
      metaShell.closeAll();
      renderAndSync();
    },
  });

  backToLobbyBtn.addEventListener('click', () => {
    onlineModeActive = false;
    hideDisconnectOverlay();
    multiplayer.leaveRoom();
    inviteLobbyOpen = true;
    inviteLobby.render(multiplayer.getSnapshot());
    updateDebugPanel();
  });

  exitToSoloBtn.addEventListener('click', () => {
    exitOnlineToSolo('SIEGE_NIGHTMARE');
  });

  const inviteLobby = new InviteLobbyPanel({
    onCreateRoom: ({ mode, nickname, relayUrl }) => {
      void multiplayer.createRoom({
        mode,
        nickname,
        relayUrl,
        deckUnitIds: profileStore.getState().selectedDeckUnitIds,
      });
    },
    onJoinRoom: ({ mode, nickname, inviteCode, relayUrl }) => {
      multiplayer.joinRoom({
        mode,
        nickname,
        inviteCode,
        relayUrl,
        deckUnitIds: profileStore.getState().selectedDeckUnitIds,
      });
    },
    onJoinWithOffer: ({ offerToken, nickname }) => {
      void multiplayer.joinWithP2POffer(
        offerToken,
        nickname,
        profileStore.getState().selectedDeckUnitIds,
      );
    },
    onAcceptAnswer: (answerToken) => {
      void multiplayer.acceptP2PAnswer(answerToken);
    },
    onToggleReady: () => multiplayer.toggleReady(),
    onStartMatch: () => {
      multiplayer.startMatch();
    },
    onLeaveRoom: () => {
      const wasOnline = onlineModeActive;
      onlineModeActive = false;
      hideDisconnectOverlay();
      multiplayer.leaveRoom();
      inviteLobby.render(multiplayer.getSnapshot());
      if (wasOnline || engine.getScenario() === 'PVP_ONLINE') {
        engine.startScenario('SIEGE_NIGHTMARE');
      }
      renderAndSync();
    },
    onClose: () => {
      inviteLobbyOpen = false;
      inviteLobby.hide();
      restoreModalOrigin();
    },
  });

  onlineLeaveBtn.addEventListener('click', () => {
    exitOnlineToSolo('SIEGE_NIGHTMARE');
  });

  const runUpdateCheck = async (showModal: boolean): Promise<void> => {
    if (showModal) {
      latestUpdateResult = {
        ...latestUpdateResult,
        status: 'CHECKING',
        message: '正在检查新版本…',
      };
      updateModal.render(latestUpdateResult);
    }
    const result = await checkForAppUpdate();
    latestUpdateResult = result;
    const hasNew =
      result.status === 'UPDATE_AVAILABLE' || result.status === 'PROTOCOL_OUTDATED';
    metaShell.setUpdateBadge(
      hasNew,
      hasNew ? `🆕 发现 v${result.remoteVersion}` : `v${APP_VERSION} · 🔄 检查更新`,
    );
    if (showModal) {
      updateModal.render(result);
    }
  };

  const updateModal = new UpdateModalPanel({
    onCheckNow: () => {
      void runUpdateCheck(true);
    },
    onApplyUpdate: () => {
      void applyAppUpdate();
    },
    onClose: () => {
      updateModal.hide();
      if (!inviteLobbyOpen) {
        restoreModalOrigin();
      }
    },
  });

  const metaShell = new MetaShellController({
    store: profileStore,
    onStartScenario: (scenario) => {
      if (onlineModeActive) {
        exitOnlineToSolo(scenario);
        return;
      }
      enterMatch();
      engine.startScenario(scenario);
      renderAndSync();
    },
    onApplyDeck: (deckIds) => {
      engine.setDeckUnitIds(deckIds);
      multiplayer.updateLocalDeck(deckIds);
      renderAndSync();
    },
    onOpenMultiplayer: () => {
      modalReturnTarget = 'TERMINAL';
      inviteLobbyOpen = true;
      inviteLobby.render(multiplayer.getSnapshot());
    },
    onCheckUpdate: () => {
      modalReturnTarget = 'TERMINAL';
      void runUpdateCheck(true);
    },
  });

  renderer.setOpenMetaHandler((target) => {
    const origin: 'TERMINAL' | 'MATCH' = hasActiveMatch || onlineModeActive ? 'MATCH' : 'TERMINAL';
    if (target === 'MULTIPLAYER') {
      modalReturnTarget = origin;
      inviteLobbyOpen = true;
      inviteLobby.render(multiplayer.getSnapshot());
    } else if (target === 'UPDATE_CHECK') {
      modalReturnTarget = origin;
      void runUpdateCheck(true);
    } else {
      metaShell.openOverlay(target, origin);
    }
  });

  renderer.mount((cmd) => {
    if (onlineModeActive) {
      if (!multiplayer.isInMatch()) return;
      if (cmd.type === 'SWITCH_SCENARIO') return;
      if (cmd.type === 'START_NEXT_ROUND' && getCurrentSnapshot().settlement?.matchEnded) {
        multiplayer.requestRematch();
        return;
      }
      multiplayer.queueLocalCommand(cmd);
      return;
    }
    engine.dispatchCommand(cmd);
    renderAndSync();
  });

  metaShell.mount(hudRoot);
  hudRoot.append(onlineBadgeEl, disconnectOverlayEl, inviteLobby.element, updateModal.element);
  renderer.setBattleUiVisible(false);
  metaShell.setMatchActive(false);
  metaShell.openOverlay('TERMINAL');

  // 检查是否从 ?invite=XXXXXX 分享链接进入，若是则自动打开邀请联机大厅并预填邀请码
  const urlInviteCode = readInviteCodeFromUrl(window.location.search);
  if (urlInviteCode) {
    modalReturnTarget = 'TERMINAL';
    inviteLobby.prefillInviteCode(urlInviteCode);
    inviteLobbyOpen = true;
    inviteLobby.render(multiplayer.getSnapshot());
  }

  // 启动时静默检查一次在线更新
  void runUpdateCheck(false);

  if (debugToggle && debugDrawer) {
    debugToggle.hidden = !isDebugVisible;
    debugDrawer.hidden = true;
    if (isDebugVisible) {
      debugToggle.addEventListener('click', () => {
        const nextHidden = !debugDrawer.hidden;
        debugDrawer.hidden = nextHidden;
        debugToggle.setAttribute('aria-expanded', nextHidden ? 'false' : 'true');
        debugToggle.textContent = nextHidden ? '⚙ 调试台' : '✕ 收起';
        if (!nextHidden) updateDebugPanel();
      });
    }
  }

  if (debugDrawer && isDebugVisible) {
    const title = document.createElement('div');
    title.className = 'dbg-title';
    title.textContent = '调试抽屉';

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
        if (onlineModeActive) {
          exitOnlineToSolo(item.id);
          return;
        }
        enterMatch();
        metaShell.closeAll();
        engine.startScenario(item.id);
        renderAndSync();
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
        if (onlineModeActive) return;
        engine.debugTriggerScam(item.type);
        renderAndSync();
      });
      scamGrid.append(btn);
    }

    const loopLabel = document.createElement('div');
    loopLabel.className = 'dbg-group-label';
    loopLabel.textContent = '联机 / 更新 / 帧循环';

    const loopGrid = document.createElement('div');
    loopGrid.className = 'dbg-grid';

    const mpBtn = document.createElement('button');
    mpBtn.type = 'button';
    mpBtn.className = 'dbg-btn';
    mpBtn.textContent = '🌐 邀请联机';
    mpBtn.addEventListener('click', () => {
      inviteLobbyOpen = true;
      inviteLobby.render(multiplayer.getSnapshot());
    });

    const updateBtn = document.createElement('button');
    updateBtn.type = 'button';
    updateBtn.className = 'dbg-btn';
    updateBtn.textContent = '🔄 检查更新';
    updateBtn.addEventListener('click', () => {
      void runUpdateCheck(true);
    });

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
    stepBtnRef = stepBtn;
    stepBtn.addEventListener('click', () => {
      if (onlineModeActive) return;
      engine.stepTick();
      renderAndSync();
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
        if (onlineModeActive) return;
        for (const id of preset.ids) engine.equipSystem(id);
        renderAndSync();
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
      hasActiveMatch = false;
      metaShell.setMatchActive(false);
      renderer.setBattleUiVisible(false);
      metaShell.openOverlay('TERMINAL');
    });

    sysGrid.append(addDeathBtn, openTermBtn);

    loopGrid.append(mpBtn, updateBtn, pauseBtn, stepBtn);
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

  renderAndSync();

  // 后台标签页保活泵（同机双开切标签时避免 rAF 暂停导致对手卡住）
  window.setInterval(() => {
    if (document.hidden && onlineModeActive && multiplayer.isInMatch()) {
      if (multiplayer.advanceStep(engine)) {
        renderAndSync();
      }
      multiplayer.sendHeartbeat();
    }
  }, TICK_MS * 2);

  // 使用 requestAnimationFrame 回调参数计算 dt，严禁调用 performance.now() / Date.now()
  const frameLoop = (timestampMs: number): void => {
    if (lastTimestampMs === null) {
      lastTimestampMs = timestampMs;
    }
    const rawDelta = timestampMs - lastTimestampMs;
    lastTimestampMs = timestampMs;
    const clampedDelta = Math.max(0, Math.min(200, rawDelta));

    if (onlineModeActive) {
      // 联机模式：即使打开了图鉴/大厅/暂停也持续泵锁步帧与心跳，断线时绝不回退单人推帧
      if (multiplayer.isInMatch()) {
        heartbeatAccumMs += clampedDelta;
        if (heartbeatAccumMs >= 4000) {
          heartbeatAccumMs = 0;
          multiplayer.sendHeartbeat();
        }
        accumulatorMs += clampedDelta;
        let stepped = false;
        while (accumulatorMs >= TICK_MS * 2) {
          const advanced = multiplayer.advanceStep(engine);
          if (!advanced) {
            accumulatorMs = Math.min(accumulatorMs, TICK_MS * 2);
            break;
          }
          accumulatorMs -= TICK_MS * 2;
          stepped = true;
        }
        if (stepped) {
          renderAndSync();
        } else {
          renderer.renderVisualFrame(clampedDelta);
        }
      }
    } else if (hasActiveMatch && !paused && !metaShell.isOverlayOpen() && !inviteLobbyOpen) {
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
    } else {
      // 暂停时仅刷新轮盘旋转动画等纯 UI 视觉
      renderer.renderVisualFrame(clampedDelta);
    }

    window.requestAnimationFrame(frameLoop);
  };

  window.requestAnimationFrame(frameLoop);
}
