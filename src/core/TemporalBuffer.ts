import type {
  EntityId,
  EntityLifecycle,
  Faction,
  RuleContext,
  SoulAnchorState,
  UnitRuntimeState,
  Vec2Int,
} from '@/types';
import { BPS_BASE, REWIND_WINDOW_TICKS, TICK_RATE } from '@/types';

/** 单个实体的可回滚快照字段（不含不可回滚元数据） */
export interface EntityTemporalSnapshot {
  readonly entityId: EntityId;
  readonly pos: Vec2Int;
  readonly hp: number;
  readonly lifecycle: EntityLifecycle;
  readonly faction: Faction;
  readonly nextAttackTick: number;
  readonly reviveCompleteTick: number | null;
}

interface FrameSnapshot {
  readonly tick: number;
  readonly entities: ReadonlyMap<EntityId, EntityTemporalSnapshot>;
}

interface DamageRecord {
  readonly tick: number;
  readonly amount: number;
}

/** 回溯免疫窗口时长（2 秒 = 40 ticks，防双时间猫死循环） */
export const REWIND_IMMUNE_TICKS = 2 * TICK_RATE;
/** 默认因果债倍率（1.5x） */
export const DEFAULT_CAUSAL_DEBT_BPS = 15000;

/**
 * 3 秒因果债账本（不可随回溯清空，防死循环）。
 */
export class CausalDebtLedger {
  private readonly records = new Map<EntityId, DamageRecord[]>();

  recordDamage(entityId: EntityId, tick: number, amount: number): void {
    const cleanAmount = Math.max(0, Math.floor(amount));
    if (cleanAmount <= 0) return;
    let list = this.records.get(entityId);
    if (!list) {
      list = [];
      this.records.set(entityId, list);
    }
    list.push({ tick, amount: cleanAmount });
    this.pruneList(list, tick);
  }

  getRecentDamage(
    entityId: EntityId,
    currentTick: number,
    windowTicks: number = REWIND_WINDOW_TICKS,
  ): number {
    const list = this.records.get(entityId);
    if (!list || list.length === 0) return 0;
    this.pruneList(list, currentTick);
    const minTick = currentTick - Math.max(1, windowTicks);
    let total = 0;
    for (const rec of list) {
      if (rec.tick >= minTick) total += rec.amount;
    }
    return total;
  }

  clear(): void {
    this.records.clear();
  }

  private pruneList(list: DamageRecord[], currentTick: number): void {
    const minKeepTick = currentTick - REWIND_WINDOW_TICKS;
    let keepFrom = 0;
    while (keepFrom < list.length && list[keepFrom].tick < minKeepTick) {
      keepFrom += 1;
    }
    if (keepFrom > 0) {
      list.splice(0, keepFrom);
    }
  }
}

export interface RewindRequestParams {
  readonly currentTick: number;
  readonly rewindTicks: number;
  readonly targets: readonly UnitRuntimeState[];
  readonly ctx: RuleContext;
  readonly debtLedger: CausalDebtLedger;
  readonly getSoulAnchor: (entityId: EntityId) => SoulAnchorState | null;
  readonly isReadOnlyBlocked: (entity: UnitRuntimeState, ctx: RuleContext) => boolean;
  readonly setSameTickReviveBlocked: (entityId: EntityId) => void;
  readonly settleDebtOnRewind: boolean;
}

export interface RewindReport {
  readonly rewoundCount: number;
  readonly hijackedCount: number;
  readonly debtSettledTotal: number;
  readonly factionRestoredCount: number;
  readonly erasedRevivingCount: number;
}

/**
 * 3 秒战场快照环形缓冲区（20Hz × 3s = 60 帧）。
 * 严格隔离可变态与不可回滚元数据：
 * - 回滚：pos、hp（只读区禁增血）、faction（反制夺舍）、nextAttackTick、非 ERASED 的 REVIVING 打断。
 * - 绝不回滚：ctx.tick、ERASED、reviveCount、rewindImmuneUntilTick、possessedCount、SoulAnchor、CausalDebt。
 */
export class TemporalBuffer {
  private readonly capacity: number;
  private readonly ring: (FrameSnapshot | null)[];
  private head = 0;
  private size = 0;

  constructor(capacity: number = REWIND_WINDOW_TICKS) {
    this.capacity = Math.max(2, Math.floor(capacity));
    this.ring = new Array<FrameSnapshot | null>(this.capacity).fill(null);
  }

  capture(tick: number, entities: readonly UnitRuntimeState[]): void {
    const map = new Map<EntityId, EntityTemporalSnapshot>();
    for (const entity of entities) {
      if (entity.layer !== 'BATTLEFIELD') continue;
      map.set(entity.entityId, {
        entityId: entity.entityId,
        pos: { x: entity.pos.x, y: entity.pos.y },
        hp: entity.hp,
        lifecycle: entity.lifecycle,
        faction: entity.faction,
        nextAttackTick: entity.nextAttackTick,
        reviveCompleteTick: entity.reviveCompleteTick,
      });
    }
    this.ring[this.head] = { tick, entities: map };
    this.head = (this.head + 1) % this.capacity;
    if (this.size < this.capacity) {
      this.size += 1;
    }
  }

  getFrameNearTick(targetTick: number): FrameSnapshot | null {
    if (this.size === 0) return null;
    let best: FrameSnapshot | null = null;
    let bestDiff = Number.MAX_SAFE_INTEGER;
    for (let i = 0; i < this.capacity; i += 1) {
      const frame = this.ring[i];
      if (!frame) continue;
      const diff = Math.abs(frame.tick - targetTick);
      if (diff < bestDiff || (diff === bestDiff && best !== null && frame.tick < best.tick)) {
        best = frame;
        bestDiff = diff;
      }
    }
    return best;
  }

  /** 查询指定实体在目标 tick 附近帧的历史坐标（供 B05 平行宇宙投影使用） */
  getEntityPosNearTick(entityId: EntityId, targetTick: number): Vec2Int | null {
    const frame = this.getFrameNearTick(targetTick);
    const snap = frame?.entities.get(entityId);
    if (!snap) return null;
    return { x: snap.pos.x, y: snap.pos.y };
  }

  clear(): void {
    this.ring.fill(null);
    this.head = 0;
    this.size = 0;
  }

  rewindEntities(params: RewindRequestParams): RewindReport {
    const {
      currentTick,
      rewindTicks,
      targets,
      ctx,
      debtLedger,
      getSoulAnchor,
      isReadOnlyBlocked,
      setSameTickReviveBlocked,
      settleDebtOnRewind,
    } = params;

    const targetTick = Math.max(0, currentTick - Math.max(1, Math.floor(rewindTicks)));
    const frame = this.getFrameNearTick(targetTick);

    let rewoundCount = 0;
    let hijackedCount = 0;
    let debtSettledTotal = 0;
    let factionRestoredCount = 0;
    let erasedRevivingCount = 0;

    for (const entity of targets) {
      // ERASED 与处于回溯免疫窗的实体一律跳过
      if (entity.lifecycle === 'ERASED') continue;
      if (entity.tier === 'BOSS' && ctx.hasStatus(entity, 'UNCOORDINATED')) continue;
      if (currentTick < entity.rewindImmuneUntilTick) continue;

      const snap = frame?.entities.get(entity.entityId) ?? null;
      entity.rewindImmuneUntilTick = currentTick + REWIND_IMMUNE_TICKS;

      const wasReviving = entity.lifecycle === 'REVIVING';
      const anchor = getSoulAnchor(entity.entityId);

      // 1) 若目标处于 REVIVING 读条中，直接执行存在抹除（专治复活甲人海）
      if (wasReviving) {
        entity.reviveCompleteTick = null;
        if (ctx.eraseEntity(entity.entityId, '时间回拨·抹除复活')) {
          erasedRevivingCount += 1;
        }
        rewoundCount += 1;
        ctx.emitVisualCue({
          type: 'REWIND_RIPPLE',
          pos: { x: entity.pos.x, y: entity.pos.y },
          entityId: entity.entityId,
          text: '抹除复活！',
          durationTicks: 24,
        });
        continue;
      }

      // 2) 回滚可变状态
      if (snap) {
        if (anchor) {
          // 灵魂锚点先劫持落点至处刑格
          entity.pos.x = anchor.executionPos.x;
          entity.pos.y = anchor.executionPos.y;
          hijackedCount += 1;
          ctx.emitVisualCue({
            type: 'ANCHOR_CHAIN',
            pos: { x: anchor.executionPos.x, y: anchor.executionPos.y },
            entityId: entity.entityId,
            text: '锚点劫持！',
            durationTicks: 24,
          });
        } else {
          entity.pos.x = snap.pos.x;
          entity.pos.y = snap.pos.y;
        }

        // 还原阵营以兑现“夺舍怕时间回溯”
        if (entity.faction !== snap.faction) {
          entity.faction = snap.faction;
          entity.targetEntityId = null;
          factionRestoredCount += 1;
        }

        // 只读区禁回溯增血，且严禁将存活单位扣成 0 HP 僵尸
        if (isReadOnlyBlocked(entity, ctx)) {
          entity.hp =
            entity.lifecycle === 'ALIVE'
              ? Math.max(1, Math.min(entity.hp, snap.hp))
              : Math.min(entity.hp, Math.max(0, snap.hp));
        } else if (entity.lifecycle !== 'DEAD') {
          entity.hp = Math.max(1, Math.min(entity.maxHp, snap.hp));
        }

        entity.nextAttackTick = Math.max(currentTick + 4, snap.nextAttackTick + rewindTicks);
      } else if (anchor) {
        entity.pos.x = anchor.executionPos.x;
        entity.pos.y = anchor.executionPos.y;
        hijackedCount += 1;
      }

      rewoundCount += 1;
      ctx.emitVisualCue({
        type: 'REWIND_RIPPLE',
        pos: { x: entity.pos.x, y: entity.pos.y },
        entityId: entity.entityId,
        text: '时间回拨',
        durationTicks: 20,
      });

      // 3) 若带 CAUSAL_DEBT 或显式要求“连本带利回溯”，结算生前 3 秒承伤
      const hasDebtStatus = ctx.hasStatus(entity, 'CAUSAL_DEBT');
      if (entity.lifecycle === 'ALIVE' && (settleDebtOnRewind || hasDebtStatus)) {
        const recent = debtLedger.getRecentDamage(entity.entityId, currentTick, REWIND_WINDOW_TICKS);
        if (recent > 0) {
          const debtStatus = entity.statuses.find((s) => s.type === 'CAUSAL_DEBT');
          const multBps = debtStatus && debtStatus.value > 0 ? debtStatus.value : DEFAULT_CAUSAL_DEBT_BPS;
          const debtDamage = Math.max(1, Math.floor((recent * multBps) / BPS_BASE));
          // 同帧禁止因因果债二次致死后再次进入复活
          setSameTickReviveBlocked(entity.entityId);
          ctx.dispatchDamage(null, entity.entityId, debtDamage, ['TRUE_DAMAGE', 'CAUSAL_DEBT'], 1);
          debtSettledTotal += debtDamage;
        }
      }
    }

    return {
      rewoundCount,
      hijackedCount,
      debtSettledTotal,
      factionRestoredCount,
      erasedRevivingCount,
    };
  }
}
