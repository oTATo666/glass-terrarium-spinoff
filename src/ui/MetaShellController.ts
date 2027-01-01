import type { MetaUiCommand, RenderSnapshot, UnitId } from '@/types';
import { MAX_DECK_SIZE } from '@/types';
import { DEATH_EXHIBITS } from '@/data';
import type { MetaProfileStore, PlayScenarioId } from '@/core';
import {
  AnomalyCompendium,
  ArchiveTerminalSplash,
  DeathGalleryPanel,
  DeckBuilderPanel,
} from './components';

export type MetaOverlayTarget = 'TERMINAL' | 'COMPENDIUM' | 'DECK_BUILDER' | 'DEATH_GALLERY';

export interface MetaShellControllerOptions {
  readonly store: MetaProfileStore;
  readonly onStartScenario: (scenario: PlayScenarioId) => void;
  readonly onApplyDeck: (deckUnitIds: readonly UnitId[]) => void;
  readonly onOverlayChanged?: (open: boolean) => void;
  readonly onOpenMultiplayer?: () => void;
  readonly onCheckUpdate?: () => void;
}

/**
 * 局外外壳控制器：统一挂载并切换「存档核验终端」首屏、异常图鉴、4~6 张卡组构筑与失败者陈列室，
 * 并在对局结算与 Boss/系统遭遇时自动同步持久化档案。
 */
export class MetaShellController {
  readonly root: HTMLDivElement;
  private readonly store: MetaProfileStore;
  private readonly onStartScenario: (scenario: PlayScenarioId) => void;
  private readonly onApplyDeck: (deckUnitIds: readonly UnitId[]) => void;
  private readonly onOverlayChanged: ((open: boolean) => void) | null;

  private readonly terminal: ArchiveTerminalSplash;
  private readonly compendium: AnomalyCompendium;
  private readonly deckBuilder: DeckBuilderPanel;
  private readonly deathGallery: DeathGalleryPanel;

  private activeOverlay: MetaOverlayTarget | null = null;
  private hasActiveMatch = false;
  private returnTarget: 'TERMINAL' | 'MATCH' = 'TERMINAL';
  private draftDeckUnitIds: UnitId[];
  private lastRecordedSettlementKey = '';

  constructor(options: MetaShellControllerOptions) {
    this.store = options.store;
    this.onStartScenario = options.onStartScenario;
    this.onApplyDeck = options.onApplyDeck;
    this.onOverlayChanged = options.onOverlayChanged ?? null;
    this.draftDeckUnitIds = this.store.getState().selectedDeckUnitIds.slice();

    this.root = document.createElement('div');
    this.root.id = 'meta-root';
    this.root.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:70;';

    this.terminal = new ArchiveTerminalSplash({
      onAction: (action) => {
        if (action.type === 'START_SCENARIO') {
          this.hasActiveMatch = true;
          this.returnTarget = 'MATCH';
          this.closeAll();
          this.onStartScenario(action.scenario as PlayScenarioId);
        } else if (action.type === 'OPEN_MULTIPLAYER') {
          options.onOpenMultiplayer?.();
        } else if (action.type === 'CHECK_UPDATE') {
          options.onCheckUpdate?.();
        } else {
          this.openOverlay(action.target, 'TERMINAL');
        }
      },
    });

    const handleMetaCmd = (cmd: MetaUiCommand): void => {
      switch (cmd.type) {
        case 'TOGGLE_DECK_UNIT': {
          const idx = this.draftDeckUnitIds.indexOf(cmd.unitId);
          if (idx >= 0) {
            this.draftDeckUnitIds.splice(idx, 1);
          } else if (this.draftDeckUnitIds.length < MAX_DECK_SIZE) {
            this.draftDeckUnitIds.push(cmd.unitId);
          }
          this.deckBuilder.render(this.store.buildDeckBuilderViewModel(this.draftDeckUnitIds));
          break;
        }
        case 'RESET_DEFAULT_DECK': {
          const next = this.store.resetDefaultDeck();
          this.draftDeckUnitIds = next.selectedDeckUnitIds.slice();
          this.onApplyDeck(next.selectedDeckUnitIds);
          this.deckBuilder.render(this.store.buildDeckBuilderViewModel(this.draftDeckUnitIds));
          break;
        }
        case 'CONFIRM_DECK': {
          const res = this.store.setSelectedDeck(this.draftDeckUnitIds);
          if (res.valid) {
            this.onApplyDeck(this.store.getState().selectedDeckUnitIds);
            this.closeCurrentPanel();
          } else {
            this.deckBuilder.render(this.store.buildDeckBuilderViewModel(this.draftDeckUnitIds));
          }
          break;
        }
        case 'CLOSE_META_PANEL': {
          this.closeCurrentPanel();
          break;
        }
        case 'SELECT_COMPENDIUM_ENTRY':
        case 'SELECT_EXHIBIT':
          break;
      }
    };

    this.compendium = new AnomalyCompendium({ onCommand: handleMetaCmd });
    this.deckBuilder = new DeckBuilderPanel({ onCommand: handleMetaCmd });
    this.deathGallery = new DeathGalleryPanel({ onCommand: handleMetaCmd });

    this.root.append(
      this.terminal.element,
      this.compendium.element,
      this.deckBuilder.element,
      this.deathGallery.element,
    );
  }

  mount(parent: HTMLElement): void {
    parent.append(this.root);
  }

  isOverlayOpen(): boolean {
    return this.activeOverlay !== null;
  }

  getActiveOverlay(): MetaOverlayTarget | null {
    return this.activeOverlay;
  }

  getReturnTarget(): 'TERMINAL' | 'MATCH' {
    return this.returnTarget;
  }

  setMatchActive(active: boolean): void {
    this.hasActiveMatch = active;
    if (!active) {
      this.returnTarget = 'TERMINAL';
    }
  }

  isMatchActive(): boolean {
    return this.hasActiveMatch;
  }

  openOverlay(target: MetaOverlayTarget, origin?: 'TERMINAL' | 'MATCH'): void {
    if (target !== 'TERMINAL') {
      this.returnTarget =
        origin ??
        (this.activeOverlay === 'TERMINAL' || !this.hasActiveMatch ? 'TERMINAL' : 'MATCH');
    }
    this.hideAllPanels();
    this.activeOverlay = target;
    if (target === 'TERMINAL') {
      this.terminal.render(this.store.getState());
    } else if (target === 'COMPENDIUM') {
      this.compendium.render(this.store.buildCompendiumViewModel());
    } else if (target === 'DECK_BUILDER') {
      this.draftDeckUnitIds = this.store.getState().selectedDeckUnitIds.slice();
      this.deckBuilder.render(this.store.buildDeckBuilderViewModel(this.draftDeckUnitIds));
    } else if (target === 'DEATH_GALLERY') {
      this.deathGallery.render(this.store.buildDeathGalleryViewModel());
    }
    this.onOverlayChanged?.(true);
  }

  closeCurrentPanel(): void {
    if (this.returnTarget === 'TERMINAL' || !this.hasActiveMatch) {
      this.openOverlay('TERMINAL');
      return;
    }
    this.closeAll();
  }

  closeAll(): void {
    this.hideAllPanels();
    this.activeOverlay = null;
    this.onOverlayChanged?.(false);
  }

  refreshActiveOverlay(): void {
    if (this.activeOverlay === 'TERMINAL') {
      this.terminal.render(this.store.getState());
    } else if (this.activeOverlay === 'DEATH_GALLERY') {
      this.deathGallery.render(this.store.buildDeathGalleryViewModel());
    } else if (this.activeOverlay === 'COMPENDIUM') {
      this.compendium.render(this.store.buildCompendiumViewModel());
    }
  }

  syncFromSnapshot(snapshot: RenderSnapshot, narrativeLog: ReturnType<MetaProfileStore['getState']>['narrativeLog']): void {
    if (snapshot.hud.bossId) {
      this.store.recordBossEncounter(snapshot.hud.bossId);
    }
    for (const sysId of snapshot.hud.ownedSystemIds) {
      this.store.recordSystemUnlocked(sysId);
    }
    if (snapshot.settlement) {
      const key = `${snapshot.settlement.round}:${snapshot.settlement.didWin ? 1 : 0}:${snapshot.tick}`;
      if (key !== this.lastRecordedSettlementKey) {
        this.lastRecordedSettlementKey = key;
        const exhibit = DEATH_EXHIBITS.find((e) => e.title === snapshot.settlement?.exhibitTitle);
        this.store.recordMatchOutcome({
          didWin: snapshot.settlement.didWin,
          exhibitId: exhibit?.id ?? null,
          narrativeLog,
        });
      }
    }
  }

  setUpdateBadge(hasUpdate: boolean, label?: string): void {
    this.terminal.setUpdateBadge(hasUpdate, label);
  }

  private hideAllPanels(): void {
    this.terminal.hide();
    this.compendium.element.style.display = 'none';
    this.deckBuilder.element.style.display = 'none';
    this.deathGallery.element.style.display = 'none';
  }
}
