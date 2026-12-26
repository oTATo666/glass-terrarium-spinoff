import type { BossConfig, NarrativeLogSummary } from './boss';
import type { BossId, SystemId, UnitId } from './common';
import type { DeathExhibitConfig, StoryFragmentConfig, SystemConfig } from './system';
import type { UnitConfig } from './unit';

/** 局外主导航页签 */
export type MetaTabId = 'BATTLE' | 'COMPENDIUM' | 'DECK_BUILDER' | 'DEATH_GALLERY';

/** 玩家局外档案持久化状态（Phase 2 冻结契约） */
export interface PlayerProfileState {
  readonly unlockedUnitIds: readonly UnitId[];
  readonly selectedDeckUnitIds: readonly UnitId[];
  readonly encounteredBossIds: readonly BossId[];
  readonly unlockedSystemIds: readonly SystemId[];
  readonly unlockedExhibitIds: readonly string[];
  readonly unlockedFragmentIds: readonly string[];
  readonly totalDeaths: number;
  readonly narrativeLog: NarrativeLogSummary;
}

/** 异常图鉴只读视图模型 */
export interface CompendiumViewModel {
  readonly units: readonly UnitConfig[];
  readonly bosses: readonly BossConfig[];
  readonly systems: readonly SystemConfig[];
  readonly unlockedUnitIds: readonly UnitId[];
  readonly encounteredBossIds: readonly BossId[];
  readonly unlockedSystemIds: readonly SystemId[];
}

/** 卡组构筑校验结果 */
export interface DeckValidationResult {
  readonly valid: boolean;
  readonly reason: string | null;
  readonly count: number;
}

/** 卡组构筑只读视图模型（4~6 张出战配卡） */
export interface DeckBuilderViewModel {
  readonly allUnits: readonly UnitConfig[];
  readonly unlockedUnitIds: readonly UnitId[];
  readonly selectedDeckUnitIds: readonly UnitId[];
  readonly minDeckSize: number;
  readonly maxDeckSize: number;
}

/** 失败者陈列室 & 废案碎片墙只读视图模型 */
export interface DeathGalleryViewModel {
  readonly exhibits: readonly DeathExhibitConfig[];
  readonly unlockedExhibitIds: readonly string[];
  readonly fragments: readonly StoryFragmentConfig[];
  readonly unlockedFragmentIds: readonly string[];
  readonly totalDeaths: number;
}

/** 局外 UI 组件统一指令回调（严格判别联合） */
export type MetaUiCommand =
  | { readonly type: 'TOGGLE_DECK_UNIT'; readonly unitId: UnitId }
  | { readonly type: 'CONFIRM_DECK' }
  | { readonly type: 'RESET_DEFAULT_DECK' }
  | { readonly type: 'SELECT_COMPENDIUM_ENTRY'; readonly entryKind: 'UNIT' | 'BOSS' | 'SYSTEM'; readonly entryId: string }
  | { readonly type: 'SELECT_EXHIBIT'; readonly exhibitId: string }
  | { readonly type: 'CLOSE_META_PANEL' };
