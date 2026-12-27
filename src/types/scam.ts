import type {
  BattlePhase,
  BossId,
  EntityId,
  EntityLayer,
  EntityLifecycle,
  Faction,
  PlayableFaction,
  SystemId,
  UiAnchorSlot,
  UnitId,
  Vec2Int,
} from './common';
import type { CardOption, ProsperityState, VisualCueEvent, ZoneState } from './rule';
import type { BossStageState, ParadoxRoomState, PowerPylonState } from './boss';
import type { SystemSlotEvaluation } from './system';

export type UIScamType =
  | 'RUNAWAY_CARD'
  | 'UNILATERAL_SPEED_UP'
  | 'HP_BAR_SWAP'
  | 'FAKE_AD_POPUP'
  | 'FAKE_EMPTY_BOSS_HP'
  | 'COUNTDOWN_TAMPER'
  | 'INK_BLACKOUT_CARD'
  | 'UI_HIDDEN_AVATAR'
  | 'FAKE_SYSTEM_ANNOUNCEMENT';

interface UIScamBase {
  readonly scamId: string;
  readonly startTick: number;
  readonly durationTicks: number;
}

/** 9 种 UI 诈骗事件（严格判别联合） */
export type UIScamEvent =
  | (UIScamBase & {
      readonly type: 'RUNAWAY_CARD';
      readonly cardId: string;
      /** 最多躲避次数（防软锁上限 2） */
      readonly maxDodges: number;
      /** 归一化安全区坐标 [0.08, 0.92] */
      readonly nextNormX: number;
      readonly nextNormY: number;
    })
  | (UIScamBase & {
      readonly type: 'UNILATERAL_SPEED_UP';
      readonly targetFaction: PlayableFaction;
      readonly speedMultiplierBps: number;
    })
  | (UIScamBase & {
      readonly type: 'HP_BAR_SWAP';
      readonly visualOnly: true;
    })
  | (UIScamBase & {
      readonly type: 'FAKE_AD_POPUP';
      readonly title: string;
      readonly body: string;
      /** 关闭按钮最多躲避次数（防软锁上限 1） */
      readonly closeDodgeMax: number;
    })
  | (UIScamBase & {
      readonly type: 'FAKE_EMPTY_BOSS_HP';
      readonly bossId: BossId;
    })
  | (UIScamBase & {
      readonly type: 'COUNTDOWN_TAMPER';
      readonly displayedSeconds: number;
      readonly actualLockTicks: number;
    })
  | (UIScamBase & {
      readonly type: 'INK_BLACKOUT_CARD';
      readonly cardId: string;
    })
  | (UIScamBase & {
      readonly type: 'UI_HIDDEN_AVATAR';
      readonly avatarEntityId: EntityId;
      readonly slot: UiAnchorSlot;
      readonly hp: number;
      readonly maxHp: number;
    })
  | (UIScamBase & {
      readonly type: 'FAKE_SYSTEM_ANNOUNCEMENT';
      readonly text: string;
    });

/** 波次预览单条目 */
export interface WavePreviewEntry {
  readonly unitId: UnitId;
  readonly spriteId: string;
  readonly name: string;
  readonly count: number;
  readonly isBoss?: boolean;
}

/** 备战/来袭警报面板视图数据 */
export interface WaveBriefingView {
  readonly title: string;
  readonly subtitle: string;
  readonly counterHint: string;
  readonly entries: readonly WavePreviewEntry[];
  readonly countdownSec: number;
}

/** 桌边禁忌道具 ID */
export type DeskToolId = 'REDACTION' | 'OVERDRAFT';

/** 恶魔左轮（琉璃俄罗斯轮盘）弹种与状态 */
export type RouletteShell = 'LIVE' | 'BLANK';
export type RouletteChamberSlotState =
  | 'UNKNOWN'
  | 'SPENT_LIVE'
  | 'SPENT_BLANK'
  | 'PEEKED_LIVE'
  | 'PEEKED_BLANK';
export type RouletteActionType =
  | 'SHOOT_ENEMY'
  | 'SHOOT_SELF'
  | 'PEEK'
  | 'SAW'
  | 'SPIN'
  | 'RELOAD';
export type RouletteOutcomeTone = 'NEUTRAL' | 'JACKPOT' | 'DANGER' | 'BLANK';

/** 恶魔左轮轮盘只读视图模型（未开火且未偷看弹仓绝不泄露真实弹种） */
export interface RouletteViewModel {
  readonly magazineIndex: number;
  readonly chambers: readonly RouletteChamberSlotState[];
  readonly currentIndex: number;
  readonly liveRemaining: number;
  readonly blankRemaining: number;
  readonly sawedOffActive: boolean;
  readonly peekUsesRemaining: number;
  readonly sawUsesRemaining: number;
  readonly spinUsesRemaining: number;
  readonly cooldownTicks: number;
  readonly reloadTicksRemaining: number;
  readonly lastOutcomeText: string | null;
  readonly lastOutcomeTone: RouletteOutcomeTone;
  readonly lastActionTick: number;
  readonly streakCount: number;
}

/** 桌边禁忌道具视图模型 */
export interface DeskToolView {
  readonly toolId: DeskToolId;
  readonly label: string;
  readonly usesRemaining: number;
  readonly cooldownTicks: number;
  readonly activeTicks: number;
}

/** Boss 幕间穹顶裂隙弱点视图模型 */
export interface DomeWeakpointView {
  readonly weakpointId: string;
  readonly pos: Vec2Int;
  readonly hp: number;
  readonly maxHp: number;
  readonly cracked: boolean;
}

/** UI / 网络层进入核心引擎的唯一合法指令联合 */
export type PlayerCommand =
  | { readonly type: 'SELECT_CARD'; readonly cardId: string; readonly tick: number }
  | {
      readonly type: 'DEPLOY_CARD';
      readonly cardId: string;
      readonly tick: number;
      readonly deployX?: number;
      readonly deployY?: number;
    }
  | { readonly type: 'REFRESH_DRAFT'; readonly tick: number }
  | { readonly type: 'TOGGLE_SPEED'; readonly requested2x: boolean; readonly tick: number }
  | { readonly type: 'SELECT_SYSTEM'; readonly systemId: SystemId; readonly tick: number }
  | { readonly type: 'CLICK_UI_AVATAR'; readonly avatarEntityId: EntityId; readonly tick: number }
  | { readonly type: 'DISMISS_FAKE_AD'; readonly scamId: string; readonly tick: number }
  | { readonly type: 'HIJACK_SCAM'; readonly scamId: string; readonly tick: number }
  | { readonly type: 'USE_DESK_TOOL'; readonly toolId: DeskToolId; readonly tick: number }
  | { readonly type: 'ROULETTE_ACTION'; readonly action: RouletteActionType; readonly tick: number }
  | { readonly type: 'CRACK_DOME_WEAKPOINT'; readonly weakpointId: string; readonly tick: number }
  | { readonly type: 'SEND_QUICK_PHRASE'; readonly phraseId: string; readonly tick: number }
  | { readonly type: 'TOSS_SOUL_ANCHOR'; readonly anchorId: number; readonly tick: number }
  | { readonly type: 'START_NEXT_ROUND'; readonly tick: number }
  | { readonly type: 'START_COMBAT_NOW'; readonly tick: number }
  | { readonly type: 'SWITCH_SCENARIO'; readonly scenario: string; readonly tick: number };

/** HUD 单侧展示数据 */
export interface HudSideView {
  readonly label: string;
  readonly hp: number;
  readonly maxHp: number;
  readonly unitCount: number;
  readonly hearts: number;
  readonly prosperity: ProsperityState;
  readonly deployEnergy?: number;
  readonly deployEnergyMax?: number;
  readonly emergencyPulseReady?: boolean;
  readonly emergencyPulseFlashTicks?: number;
}

/** 渲染层只读 HUD 视图模型（血条互换仅在此层生效） */
export interface HudViewModel {
  readonly phase: BattlePhase;
  readonly round: number;
  readonly tick: number;
  readonly player: HudSideView;
  readonly enemy: HudSideView;
  readonly isHpSwapped: boolean;
  readonly speed2xActive: boolean;
  readonly countdownDisplayedSec: number;
  readonly draftCards: readonly CardOption[];
  readonly activeScams: readonly UIScamEvent[];
  readonly ownedSystemIds: readonly SystemId[];
  readonly bossName: string | null;
  readonly bossDisplayedHp: number;
  readonly bossMaxHp: number;
  readonly bossChapterBanner: string | null;
  readonly redlineWarningText: string | null;
  readonly redlineWarningRemainingTicks: number;
  readonly realTimeDeployEnabled?: boolean;
  readonly refreshEnergyCost?: number;
  readonly systemSlotEvaluations?: readonly SystemSlotEvaluation[];
  readonly bossMechanicHint?: string | null;
  readonly activeScenarioId?: string;
  readonly waveBriefing?: WaveBriefingView | null;
  readonly counterBannerText?: string | null;
  readonly screenShakeTicks?: number;
  readonly bossId?: BossId | null;
  readonly bossStageState?: BossStageState | null;
  readonly bossPhaseIndex?: 1 | 2 | 3;
  readonly bossMaxPhases?: number;
  readonly bossPhaseHp?: number;
  readonly bossPhaseMaxHp?: number;
  readonly bossIntermissionTicksRemaining?: number;
  readonly bossIntermissionMaxTicks?: number;
  readonly bossNextPhaseTitle?: string | null;
  readonly bossCutinText?: string | null;
  readonly bossCutinSubtitle?: string | null;
  readonly bossCutinTicks?: number;
  readonly deployOverheatStacks?: number;
  readonly deployOverheatTicks?: number;
  readonly energyLockTicks?: number;
  readonly deskTools?: readonly DeskToolView[];
  readonly domeWeakpoints?: readonly DomeWeakpointView[];
  readonly hitStopVisualTicks?: number;
  readonly hpSwapNotarizeAvailable?: boolean;
  readonly hpSwapScamId?: string | null;
  readonly redactionSlashTicks?: number;
  readonly roulette?: RouletteViewModel;
  readonly vignetteFlashTicks?: number;
  readonly vignetteFlashColor?: 'CRIMSON' | 'GOLD' | 'CYAN' | null;
}

/** 回合/整局结算展示数据 */
export interface RoundSettlementView {
  readonly round: number;
  readonly matchEnded: boolean;
  readonly didWin: boolean;
  readonly playerHearts: number;
  readonly enemyHearts: number;
  readonly mvpUnitId: UnitId | null;
  readonly mvpUnitName: string | null;
  readonly prosperityDelta: number;
  readonly sanctionLabel: string | null;
  readonly traitorLabel: string | null;
  readonly offeredSystemIds: readonly SystemId[];
  readonly exhibitTitle: string | null;
}

/** 核心向渲染层导出的轻量实体快照 */
export interface EntityRenderItem {
  readonly entityId: EntityId;
  readonly unitId: UnitId;
  readonly spriteId?: string;
  readonly faction: Faction;
  readonly layer: EntityLayer;
  readonly lifecycle: EntityLifecycle;
  readonly pos: Vec2Int;
  readonly hp: number;
  readonly maxHp: number;
  readonly stackCount: number;
  readonly isUncoordinated: boolean;
  readonly isSoulAnchored: boolean;
  readonly uiAnchorSlot: UiAnchorSlot | null;
  readonly isMoving?: boolean;
  readonly hitFlashTicks?: number;
  readonly skillFlashTicks?: number;
  readonly facingDir?: -1 | 1;
  readonly bossPhaseIndex?: 1 | 2 | 3;
  readonly bossStageState?: BossStageState;
  readonly attackAnimTicks?: number;
  readonly isAdBlinded?: boolean;
  readonly isStunned?: boolean;
}

/** 完整单帧渲染快照 */
export interface RenderSnapshot {
  readonly tick: number;
  readonly entities: readonly EntityRenderItem[];
  readonly zones: readonly ZoneState[];
  readonly visualCues: readonly VisualCueEvent[];
  readonly hud: HudViewModel;
  readonly settlement: RoundSettlementView | null;
  readonly paradoxRooms?: readonly ParadoxRoomState[];
  readonly powerPylons?: readonly PowerPylonState[];
}

/** 渲染桥接契约（Web Canvas 与未来 Cocos Creator 3.x 共用） */
export interface IRendererBridge {
  mount(commandSink: (cmd: PlayerCommand) => void): void;
  render(snapshot: RenderSnapshot): void;
  unmount(): void;
}
