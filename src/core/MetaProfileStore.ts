import type {
  BossId,
  CompendiumViewModel,
  DeathGalleryViewModel,
  DeckBuilderViewModel,
  DeckValidationResult,
  NarrativeLogSummary,
  PlatformAdapter,
  PlayerProfileState,
  SystemId,
  UnitId,
} from '@/types';
import { MAX_DECK_SIZE, MIN_DECK_SIZE } from '@/types';
import {
  ALL_BOSSES,
  COLLECTIBLE_UNITS,
  DEATH_EXHIBITS,
  STORY_FRAGMENTS,
  SYSTEM_CONFIGS,
  UNIT_CONFIG_MAP,
  validateDeck,
} from '@/data';

const PROFILE_STORAGE_KEY = 'glass_terrarium_profile_v1';

export const DEFAULT_SELECTED_DECK: readonly UnitId[] = [
  'A05',
  'B04',
  'C04',
  'A01',
  'C02',
  'E02',
];

function createEmptyNarrativeLog(): NarrativeLogSummary {
  return {
    totalMatches: 0,
    consecutiveLossesToBoss: 0,
    mostUsedUnit: null,
    lastDeathCard: null,
    winRateDeck: [],
    recentDeathCauses: [],
    favoriteOpeningUnit: null,
    lastChapterBanner: null,
  };
}

function createDefaultProfile(): PlayerProfileState {
  return {
    unlockedUnitIds: COLLECTIBLE_UNITS.map((unit) => unit.id),
    selectedDeckUnitIds: DEFAULT_SELECTED_DECK.slice(),
    encounteredBossIds: ['BOSS_LANDLADY', 'BOSS_HIVE'],
    unlockedSystemIds: ['S01', 'S02', 'S03', 'S04'],
    unlockedExhibitIds: ['EXHIBIT_01'],
    unlockedFragmentIds: [],
    totalDeaths: 0,
    narrativeLog: createEmptyNarrativeLog(),
  };
}

function appendUnique<T>(list: readonly T[], item: T): T[] {
  if (list.includes(item)) return list.slice();
  return [...list, item];
}

/**
 * 局外档案持久化仓库（纯 TS 确定性，零 DOM/window，通过 PlatformAdapter 读写）。
 * 支撑：异常图鉴 / 4~6 张卡组构筑 / 失败者陈列室 & 废案碎片墙 / 存档核验终端。
 */
export class MetaProfileStore {
  private readonly platform: PlatformAdapter | null;
  private state: PlayerProfileState;

  constructor(platform?: PlatformAdapter) {
    this.platform = platform ?? null;
    const loaded = this.platform?.getStorage<PlayerProfileState>(PROFILE_STORAGE_KEY) ?? null;
    this.state = loaded ? this.normalizeLoadedState(loaded) : createDefaultProfile();
  }

  getState(): PlayerProfileState {
    return this.state;
  }

  setSelectedDeck(unitIds: readonly UnitId[]): DeckValidationResult {
    const result = validateDeck(unitIds, this.state.unlockedUnitIds, UNIT_CONFIG_MAP);
    if (!result.valid) return result;
    this.state = {
      ...this.state,
      selectedDeckUnitIds: unitIds.slice(),
    };
    this.persist();
    return result;
  }

  resetDefaultDeck(): PlayerProfileState {
    this.state = {
      ...this.state,
      selectedDeckUnitIds: DEFAULT_SELECTED_DECK.slice(),
    };
    this.persist();
    return this.state;
  }

  recordBossEncounter(bossId: BossId): void {
    if (this.state.encounteredBossIds.includes(bossId)) return;
    this.state = {
      ...this.state,
      encounteredBossIds: appendUnique(this.state.encounteredBossIds, bossId),
    };
    this.persist();
  }

  recordSystemUnlocked(systemId: SystemId): void {
    if (this.state.unlockedSystemIds.includes(systemId)) return;
    this.state = {
      ...this.state,
      unlockedSystemIds: appendUnique(this.state.unlockedSystemIds, systemId),
    };
    this.persist();
  }

  recordMatchOutcome(params: {
    readonly didWin: boolean;
    readonly exhibitId?: string | null;
    readonly narrativeLog: NarrativeLogSummary;
  }): PlayerProfileState {
    const nextDeaths = params.didWin ? this.state.totalDeaths : this.state.totalDeaths + 1;
    let nextExhibits = this.state.unlockedExhibitIds.slice();
    if (!params.didWin && params.exhibitId) {
      nextExhibits = appendUnique(nextExhibits, params.exhibitId);
    }
    let nextFragments = this.state.unlockedFragmentIds.slice();
    for (const fragment of STORY_FRAGMENTS) {
      if (nextDeaths >= fragment.unlockDeathCount) {
        nextFragments = appendUnique(nextFragments, fragment.id);
      }
    }
    this.state = {
      ...this.state,
      totalDeaths: nextDeaths,
      unlockedExhibitIds: nextExhibits,
      unlockedFragmentIds: nextFragments,
      narrativeLog: params.narrativeLog,
    };
    this.persist();
    return this.state;
  }

  addDeathsForDebug(delta: number): PlayerProfileState {
    const nextDeaths = Math.max(0, this.state.totalDeaths + Math.floor(delta));
    let nextFragments = this.state.unlockedFragmentIds.slice();
    for (const fragment of STORY_FRAGMENTS) {
      if (nextDeaths >= fragment.unlockDeathCount) {
        nextFragments = appendUnique(nextFragments, fragment.id);
      }
    }
    this.state = {
      ...this.state,
      totalDeaths: nextDeaths,
      unlockedFragmentIds: nextFragments,
    };
    this.persist();
    return this.state;
  }

  buildCompendiumViewModel(): CompendiumViewModel {
    return {
      units: COLLECTIBLE_UNITS,
      bosses: ALL_BOSSES,
      systems: SYSTEM_CONFIGS,
      unlockedUnitIds: this.state.unlockedUnitIds.slice(),
      encounteredBossIds: this.state.encounteredBossIds.slice(),
      unlockedSystemIds: this.state.unlockedSystemIds.slice(),
    };
  }

  buildDeckBuilderViewModel(draftDeckIds?: readonly UnitId[]): DeckBuilderViewModel {
    return {
      allUnits: COLLECTIBLE_UNITS,
      unlockedUnitIds: this.state.unlockedUnitIds.slice(),
      selectedDeckUnitIds: (draftDeckIds ?? this.state.selectedDeckUnitIds).slice(),
      minDeckSize: MIN_DECK_SIZE,
      maxDeckSize: MAX_DECK_SIZE,
    };
  }

  buildDeathGalleryViewModel(): DeathGalleryViewModel {
    return {
      exhibits: DEATH_EXHIBITS,
      unlockedExhibitIds: this.state.unlockedExhibitIds.slice(),
      fragments: STORY_FRAGMENTS,
      unlockedFragmentIds: this.state.unlockedFragmentIds.slice(),
      totalDeaths: this.state.totalDeaths,
    };
  }

  private normalizeLoadedState(loaded: PlayerProfileState): PlayerProfileState {
    const defaults = createDefaultProfile();
    const deckCheck = validateDeck(
      loaded.selectedDeckUnitIds ?? [],
      loaded.unlockedUnitIds ?? defaults.unlockedUnitIds,
      UNIT_CONFIG_MAP,
    );
    return {
      unlockedUnitIds:
        Array.isArray(loaded.unlockedUnitIds) && loaded.unlockedUnitIds.length > 0
          ? loaded.unlockedUnitIds.slice()
          : defaults.unlockedUnitIds,
      selectedDeckUnitIds: deckCheck.valid
        ? loaded.selectedDeckUnitIds.slice()
        : defaults.selectedDeckUnitIds,
      encounteredBossIds: Array.isArray(loaded.encounteredBossIds)
        ? loaded.encounteredBossIds.slice()
        : defaults.encounteredBossIds,
      unlockedSystemIds: Array.isArray(loaded.unlockedSystemIds)
        ? loaded.unlockedSystemIds.slice()
        : defaults.unlockedSystemIds,
      unlockedExhibitIds: Array.isArray(loaded.unlockedExhibitIds)
        ? loaded.unlockedExhibitIds.slice()
        : defaults.unlockedExhibitIds,
      unlockedFragmentIds: Array.isArray(loaded.unlockedFragmentIds)
        ? loaded.unlockedFragmentIds.slice()
        : defaults.unlockedFragmentIds,
      totalDeaths:
        typeof loaded.totalDeaths === 'number' && Number.isFinite(loaded.totalDeaths)
          ? Math.max(0, Math.floor(loaded.totalDeaths))
          : 0,
      narrativeLog: loaded.narrativeLog ?? defaults.narrativeLog,
    };
  }

  private persist(): void {
    this.platform?.setStorage(PROFILE_STORAGE_KEY, this.state);
  }
}
