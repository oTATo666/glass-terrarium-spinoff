import type {
  DamageEvent,
  DamageFlag,
  EntityId,
  EntityLayer,
  EntityLifecycle,
  EntityTier,
  Faction,
  MatchMode,
  PlayableFaction,
  RuleContext,
  SeededRNG,
  SpawnRequest,
  StatusEffectState,
  StatusEffectType,
  UIScamEvent,
  UiAnchorSlot,
  UnitConfig,
  UnitId,
  UnitRuntimeState,
  Vec2Int,
  VisualCueEvent,
  ZoneState,
  ZoneType,
} from '@/types';
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from '@/types';
import { createTestRng } from './testRng';

export interface MockRuleContextOptions {
  readonly seed?: number;
  readonly tick?: number;
  readonly round?: number;
  readonly mode?: MatchMode;
  readonly unitConfigs?: ReadonlyMap<UnitId, UnitConfig>;
  readonly spawnPoints?: Partial<Record<PlayableFaction, Vec2Int>>;
}

export interface AppliedStatusLogEntry {
  readonly targetEntityId: EntityId;
  readonly status: StatusEffectState;
}

export interface HealLogEntry {
  readonly targetEntityId: EntityId;
  readonly amount: number;
  readonly sourceEntityId: EntityId | null;
  readonly healed: number;
}

export interface EraseLogEntry {
  readonly targetEntityId: EntityId;
  readonly reason: string;
}

/** createTestUnitState 的初始化入参（缺省值见函数实现） */
export interface UnitStateInit {
  readonly unitId: UnitId;
  readonly faction: Faction;
  readonly pos?: Vec2Int;
  readonly entityId?: EntityId;
  readonly hp?: number;
  readonly maxHp?: number;
  readonly attack?: number;
  readonly isMoving?: boolean;
  readonly lifecycle?: EntityLifecycle;
  readonly tier?: EntityTier;
  readonly layer?: EntityLayer;
  readonly uiAnchorSlot?: UiAnchorSlot | null;
  readonly customCounters?: Record<string, number>;
}

/** 构造一个字段齐全的 UnitRuntimeState（测试用，不依赖单位配置表） */
export function createTestUnitState(
  init: UnitStateInit,
  entityId: EntityId,
  spawnTick: number,
): UnitRuntimeState {
  const maxHp = init.maxHp ?? 1000;
  return {
    entityId,
    unitId: init.unitId,
    faction: init.faction,
    originalFaction: init.faction,
    tier: init.tier ?? 'MINION',
    layer: init.layer ?? 'BATTLEFIELD',
    lifecycle: init.lifecycle ?? 'ALIVE',
    pos: init.pos ? { x: init.pos.x, y: init.pos.y } : { x: 0, y: 0 },
    vel: { x: 0, y: 0 },
    isMoving: init.isMoving ?? false,
    hp: init.hp ?? maxHp,
    maxHp,
    shield: 0,
    attack: init.attack ?? 100,
    attackRange: 300,
    attackIntervalTicks: 20,
    moveSpeed: 100,
    collisionRadius: 150,
    powerScore: 100,
    stackCount: 1,
    timeScaleBps: 10000,
    nextAttackTick: spawnTick + 20,
    spawnTick,
    reviveCount: 0,
    reviveCompleteTick: null,
    rewindImmuneUntilTick: 0,
    possessedCount: 0,
    targetEntityId: null,
    statuses: [],
    customCounters: init.customCounters ? { ...init.customCounters } : {},
    uiAnchorSlot: init.uiAnchorSlot ?? null,
  };
}

/**
 * 轻量内存版 RuleContext（供 tests/simple-units.test.ts 单测使用）。
 * 说明：dispatchDamage 只记录事件、不模拟完整规则管道，也不直接扣减目标 hp，
 * 伤害结算与状态断言由测试显式完成；所有随机走注入的确定性 SeededRNG。
 */
export class MockRuleContext implements RuleContext {
  readonly rng: SeededRNG;
  readonly round: number;
  readonly mode: MatchMode;

  readonly dispatchedDamageEvents: DamageEvent[] = [];
  readonly spawnedRequests: SpawnRequest[] = [];
  readonly spawnedUnitStates: UnitRuntimeState[] = [];
  readonly statusLog: AppliedStatusLogEntry[] = [];
  readonly healLog: HealLogEntry[] = [];
  readonly eraseLog: EraseLogEntry[] = [];
  readonly scamEvents: UIScamEvent[] = [];
  readonly visualCues: VisualCueEvent[] = [];

  private readonly unitConfigs: ReadonlyMap<UnitId, UnitConfig>;
  private readonly spawnPoints: Record<PlayableFaction, Vec2Int>;
  private readonly entities = new Map<EntityId, UnitRuntimeState>();
  private readonly zones: ZoneState[] = [];
  private currentTick: number;
  private nextEntityIdValue = 1;
  private nextZoneIdValue = 1;
  private nextDamageEventId = 1;
  private nextCueId = 1;

  constructor(options: MockRuleContextOptions = {}) {
    this.rng = createTestRng(options.seed ?? 1);
    this.currentTick = options.tick ?? 0;
    this.round = options.round ?? 1;
    this.mode = options.mode ?? 'PVP_DUEL';
    this.unitConfigs = options.unitConfigs ?? new Map<UnitId, UnitConfig>();
    this.spawnPoints = {
      PLAYER: options.spawnPoints?.PLAYER ?? {
        x: Math.floor(LOGICAL_WIDTH / 2),
        y: LOGICAL_HEIGHT - 600,
      },
      ENEMY: options.spawnPoints?.ENEMY ?? { x: Math.floor(LOGICAL_WIDTH / 2), y: 600 },
    };
  }

  get tick(): number {
    return this.currentTick;
  }

  setTick(tick: number): void {
    this.currentTick = tick;
  }

  advanceTick(delta = 1): void {
    this.currentTick += delta;
  }

  addEntity(state: UnitRuntimeState): UnitRuntimeState {
    this.entities.set(state.entityId, state);
    if (state.entityId >= this.nextEntityIdValue) {
      this.nextEntityIdValue = state.entityId + 1;
    }
    return state;
  }

  /** 直接用 UnitStateInit 造一个单位并登记（不依赖单位配置表） */
  createUnit(init: UnitStateInit): UnitRuntimeState {
    const entityId = init.entityId ?? this.allocateEntityId();
    const state = createTestUnitState(init, entityId, this.currentTick);
    return this.addEntity(state);
  }

  getEntity(entityId: EntityId): UnitRuntimeState | null {
    return this.entities.get(entityId) ?? null;
  }

  getAllEntities(): readonly UnitRuntimeState[] {
    return Array.from(this.entities.values());
  }

  getAliveEntities(faction?: Faction): readonly UnitRuntimeState[] {
    return this.getAllEntities().filter(
      (entity) =>
        entity.lifecycle === 'ALIVE' && (faction === undefined || entity.faction === faction),
    );
  }

  getUnitConfig(unitId: UnitId): UnitConfig | null {
    return this.unitConfigs.get(unitId) ?? null;
  }

  getZones(type?: ZoneType): readonly ZoneState[] {
    return this.zones.filter(
      (zone) => (type === undefined || zone.type === type) && this.isZoneActive(zone),
    );
  }

  getZonesAt(pos: Vec2Int, type?: ZoneType): readonly ZoneState[] {
    return this.getZones(type).filter((zone) => {
      const dx = pos.x - zone.center.x;
      const dy = pos.y - zone.center.y;
      return dx * dx + dy * dy <= zone.radius * zone.radius;
    });
  }

  getFactionSpawnPoint(faction: PlayableFaction): Vec2Int {
    const point = this.spawnPoints[faction];
    return { x: point.x, y: point.y };
  }

  spawnUnit(req: SpawnRequest): readonly UnitRuntimeState[] {
    this.spawnedRequests.push(req);
    const config = this.unitConfigs.get(req.unitId);
    if (!config) return [];
    const count = Math.max(0, req.count ?? 1);
    const created: UnitRuntimeState[] = [];
    for (let i = 0; i < count; i += 1) {
      const entityId = this.allocateEntityId();
      const state: UnitRuntimeState = {
        entityId,
        unitId: config.id,
        faction: req.faction,
        originalFaction: req.faction,
        tier: req.tierOverride ?? config.tier,
        layer: req.layer ?? 'BATTLEFIELD',
        lifecycle: 'ALIVE',
        pos: { x: req.pos.x, y: req.pos.y },
        vel: { x: 0, y: 0 },
        isMoving: false,
        hp: config.stats.maxHp,
        maxHp: config.stats.maxHp,
        shield: 0,
        attack: config.stats.attack,
        attackRange: config.stats.attackRange,
        attackIntervalTicks: config.stats.attackIntervalTicks,
        moveSpeed: config.stats.moveSpeed,
        collisionRadius: config.stats.collisionRadius,
        powerScore: config.powerScore,
        stackCount: 1,
        timeScaleBps: 10000,
        nextAttackTick: this.currentTick + config.stats.attackIntervalTicks,
        spawnTick: this.currentTick,
        reviveCount: 0,
        reviveCompleteTick: null,
        rewindImmuneUntilTick: 0,
        possessedCount: 0,
        targetEntityId: null,
        statuses: [],
        customCounters: {},
        uiAnchorSlot: req.uiAnchorSlot ?? null,
      };
      if (req.initialStatuses) {
        for (const initial of req.initialStatuses) {
          state.statuses.push({ ...initial, appliedTick: this.currentTick });
        }
      }
      this.entities.set(entityId, state);
      created.push(state);
      this.spawnedUnitStates.push(state);
    }
    return created;
  }

  spawnZone(zone: Omit<ZoneState, 'zoneId' | 'createdTick'>): ZoneState {
    const created: ZoneState = {
      ...zone,
      zoneId: this.nextZoneIdValue,
      createdTick: this.currentTick,
    };
    this.nextZoneIdValue += 1;
    this.zones.push(created);
    return created;
  }

  applyStatus(targetEntityId: EntityId, status: Omit<StatusEffectState, 'appliedTick'>): boolean {
    const target = this.entities.get(targetEntityId);
    if (!target) return false;
    const applied: StatusEffectState = { ...status, appliedTick: this.currentTick };
    target.statuses = target.statuses.filter((existing) => existing.type !== applied.type);
    target.statuses.push(applied);
    this.statusLog.push({ targetEntityId, status: applied });
    return true;
  }

  removeStatus(targetEntityId: EntityId, type: StatusEffectType): void {
    const target = this.entities.get(targetEntityId);
    if (!target) return;
    target.statuses = target.statuses.filter((existing) => existing.type !== type);
  }

  hasStatus(entity: UnitRuntimeState, type: StatusEffectType): boolean {
    return entity.statuses.some(
      (status) =>
        status.type === type &&
        (status.expiresTick < 0 || status.expiresTick > this.currentTick),
    );
  }

  dispatchDamage(
    sourceEntityId: EntityId | null,
    targetEntityId: EntityId,
    amount: number,
    flags: readonly DamageFlag[],
    propagationDepth: 0 | 1 = 0,
  ): DamageEvent {
    const event: DamageEvent = {
      eventId: this.nextDamageEventId,
      sourceEntityId,
      targetEntityId,
      originalAmount: amount,
      amount,
      propagationDepth,
      flags: new Set<DamageFlag>(flags),
      cancelled: false,
      convertedToHeal: false,
      tick: this.currentTick,
    };
    this.nextDamageEventId += 1;
    this.dispatchedDamageEvents.push(event);
    return event;
  }

  healEntity(targetEntityId: EntityId, amount: number, sourceEntityId: EntityId | null): number {
    const target = this.entities.get(targetEntityId);
    if (!target) return 0;
    const requested = Math.max(0, Math.floor(amount));
    const healed = Math.min(requested, Math.max(0, target.maxHp - target.hp));
    target.hp += healed;
    this.healLog.push({ targetEntityId, amount: requested, sourceEntityId, healed });
    return healed;
  }

  eraseEntity(targetEntityId: EntityId, reason: string): boolean {
    const target = this.entities.get(targetEntityId);
    if (!target) return false;
    if (target.lifecycle === 'ERASED') return false;
    target.lifecycle = 'ERASED';
    this.eraseLog.push({ targetEntityId, reason });
    return true;
  }

  emitScamEvent(event: UIScamEvent): void {
    this.scamEvents.push(event);
  }

  emitVisualCue(cue: Omit<VisualCueEvent, 'cueId' | 'tick'>): void {
    this.visualCues.push({ ...cue, cueId: this.nextCueId, tick: this.currentTick });
    this.nextCueId += 1;
  }

  private isZoneActive(zone: ZoneState): boolean {
    return zone.expiresTick < 0 || zone.expiresTick > this.currentTick;
  }

  private allocateEntityId(): EntityId {
    const id = this.nextEntityIdValue;
    this.nextEntityIdValue += 1;
    return id;
  }
}

export function createMockRuleContext(options: MockRuleContextOptions = {}): MockRuleContext {
  return new MockRuleContext(options);
}
