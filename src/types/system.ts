import type { PlayableFaction, SeededRNG, SystemId, UnitId } from './common';
import type { StatusEffectType } from './unit';

/** 残缺系统静态配置契约 */
export interface SystemConfig {
  readonly id: SystemId;
  readonly name: string;
  readonly positiveSummary: string;
  readonly drawbackSummary: string;
  readonly conflictsWith: readonly SystemId[];
  /** 单局最大触发次数；-1 表示无上限 */
  readonly maxTriggersPerMatch: number;
  readonly params: Readonly<Record<string, number>>;
  /** 可选：风味文案（废案世界观吐槽） */
  readonly flavorText?: string;
  /** 可选：触发时机与用法提示 */
  readonly triggerHint?: string;
}

/** 残缺系统触发时机 */
export type SystemTriggerPhase =
  | 'PRE_DRAFT'
  | 'PRE_COMBAT'
  | 'ON_ALLY_DEATH'
  | 'ON_TICK'
  | 'ROUND_END';

/** 残缺系统确定性触发上下文 */
export interface SystemEffectContext {
  readonly round: number;
  readonly tick: number;
  readonly ownerFaction: PlayableFaction;
  readonly rng: SeededRNG;
  /** 冲突削弱系数（万分比，正常 10000，冲突削弱后 5000） */
  readonly effectivenessBps: number;
  readonly state: SystemRuntimeState;
  readonly playerDeckUnitIds: readonly UnitId[];
  readonly enemyDeckUnitIds: readonly UnitId[];
  readonly playerPowerEstimate: number;
  readonly enemyPowerEstimate: number;
  readonly inheritedPassiveLabel?: string | null;
}

/** 残缺系统确定性触发结果 */
export interface SystemEffectResult {
  readonly triggered: boolean;
  readonly summaryText: string;
  readonly drawbackText: string;
  readonly extraDraftCount?: number;
  readonly bonusSpawnUnitIds?: readonly UnitId[];
  readonly enemyNextRoundDamageBonusBps?: number;
  readonly peekedEnemyUnitIds?: readonly UnitId[];
  readonly simulatedOutcome?: 'WIN' | 'LOSE';
  readonly exposedOwnUnitId?: UnitId | null;
  readonly stolenBuffType?: StatusEffectType | null;
  readonly boostedUnitId?: UnitId | null;
  readonly boostedPowerMultiplierBps?: number;
  readonly sleepNextRoundUnitId?: UnitId | null;
  readonly alignmentMode?: 'GOOD_HEAL' | 'EVIL_EXPLODE';
  readonly blockOwnReviveThisRound?: boolean;
  readonly selfDestructed?: boolean;
  readonly moraleDelta?: number;
}

/** 残缺系统行为契约 */
export interface SystemBehavior {
  readonly systemId: SystemId;
  readonly triggerPhases: readonly SystemTriggerPhase[];
  trigger(ctx: SystemEffectContext): SystemEffectResult;
}

/** 残缺系统槽位冲突评估结果（供冲突判定器与 HUD 标记共用） */
export interface SystemSlotEvaluation {
  readonly systemId: SystemId;
  readonly effectivenessBps: number;
  readonly conflictedWith: readonly SystemId[];
  readonly disabledByBoss: boolean;
}

/** 残缺系统运行时槽位状态 */
export interface SystemRuntimeState {
  readonly systemId: SystemId;
  readonly equippedRound: number;
  readonly triggersUsed: number;
  readonly lockedUntilRound: number;
  readonly weakenedByConflict: boolean;
}

/** 废案碎片墙条目（《琉璃箱庭》正作联动） */
export interface StoryFragmentConfig {
  readonly id: string;
  readonly title: string;
  readonly unlockDeathCount: number;
  readonly locationTag: string;
  readonly redactedText: string;
  readonly teaserHook: string;
}

export type QuickPhraseCategory = 'TAUNT' | 'COOP' | 'FAKE_ANNOUNCE' | 'FAKE_AD';

/** 合规定制快捷短语 / 假公告 / 假广告（严禁自由文字输入） */
export interface QuickPhraseConfig {
  readonly id: string;
  readonly category: QuickPhraseCategory;
  readonly label: string;
  readonly text: string;
}

/** 失败者陈列室晴天娃娃词条 */
export interface DeathExhibitConfig {
  readonly id: string;
  readonly title: string;
  readonly causeTag: string;
  readonly description: string;
  readonly relatedSystemId: SystemId | null;
}
