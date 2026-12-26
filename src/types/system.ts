import type { SystemId } from './common';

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
