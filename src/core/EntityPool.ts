import type { UnitConfig, UnitId, UnitRuntimeState } from '@/types';
import { MAX_ACTIVE_UNITS, UNIT_MERGE_THRESHOLD } from '@/types';

export interface EntityPoolStats {
  readonly active: number;
  readonly pooled: number;
  readonly allocated: number;
}

const MERGE_BATCH_SIZE = 10;

/**
 * 战场单位对象池（零 GC 尖峰复用，纯 TS 无引擎依赖）。
 */
export class EntityPool {
  private readonly freeList: UnitRuntimeState[] = [];
  private activeCount = 0;
  private allocatedCount = 0;

  acquire(init: UnitRuntimeState): UnitRuntimeState {
    const reused = this.freeList.pop();
    if (reused) {
      reused.entityId = init.entityId;
      reused.unitId = init.unitId;
      reused.faction = init.faction;
      reused.originalFaction = init.originalFaction;
      reused.tier = init.tier;
      reused.layer = init.layer;
      reused.lifecycle = init.lifecycle;
      reused.pos.x = init.pos.x;
      reused.pos.y = init.pos.y;
      reused.vel.x = init.vel.x;
      reused.vel.y = init.vel.y;
      reused.isMoving = init.isMoving;
      reused.hp = init.hp;
      reused.maxHp = init.maxHp;
      reused.shield = init.shield;
      reused.attack = init.attack;
      reused.attackRange = init.attackRange;
      reused.attackIntervalTicks = init.attackIntervalTicks;
      reused.moveSpeed = init.moveSpeed;
      reused.collisionRadius = init.collisionRadius;
      reused.powerScore = init.powerScore;
      reused.stackCount = init.stackCount;
      reused.timeScaleBps = init.timeScaleBps;
      reused.nextAttackTick = init.nextAttackTick;
      reused.spawnTick = init.spawnTick;
      reused.reviveCount = init.reviveCount;
      reused.reviveCompleteTick = init.reviveCompleteTick;
      reused.rewindImmuneUntilTick = init.rewindImmuneUntilTick;
      reused.possessedCount = init.possessedCount;
      reused.targetEntityId = init.targetEntityId;
      reused.statuses.length = 0;
      for (const s of init.statuses) {
        reused.statuses.push(s);
      }
      for (const key of Object.keys(reused.customCounters)) {
        delete reused.customCounters[key];
      }
      for (const [key, value] of Object.entries(init.customCounters)) {
        reused.customCounters[key] = value;
      }
      reused.uiAnchorSlot = init.uiAnchorSlot;
      this.activeCount += 1;
      return reused;
    }

    this.allocatedCount += 1;
    this.activeCount += 1;
    return {
      ...init,
      pos: { x: init.pos.x, y: init.pos.y },
      vel: { x: init.vel.x, y: init.vel.y },
      statuses: init.statuses.slice(),
      customCounters: { ...init.customCounters },
    };
  }

  release(entity: UnitRuntimeState): void {
    entity.statuses.length = 0;
    for (const key of Object.keys(entity.customCounters)) {
      delete entity.customCounters[key];
    }
    entity.targetEntityId = null;
    entity.reviveCompleteTick = null;
    entity.uiAnchorSlot = null;
    if (this.activeCount > 0) this.activeCount -= 1;
    this.freeList.push(entity);
  }

  clearAll(): void {
    this.freeList.length = 0;
    this.activeCount = 0;
    this.allocatedCount = 0;
  }

  getStats(): EntityPoolStats {
    return {
      active: this.activeCount,
      pooled: this.freeList.length,
      allocated: this.allocatedCount,
    };
  }
}

function isMergeEligible(
  entity: UnitRuntimeState,
  unitConfigs: ReadonlyMap<UnitId, UnitConfig>,
  tick: number,
): boolean {
  if (entity.lifecycle !== 'ALIVE') return false;
  if (entity.layer !== 'BATTLEFIELD') return false;
  if (entity.tier === 'BOSS' || entity.tier === 'STRUCTURE' || entity.tier === 'AVATAR') {
    return false;
  }
  const config = unitConfigs.get(entity.unitId);
  if (!config || !config.mergeable) return false;
  const anchored = entity.statuses.some(
    (status) =>
      status.type === 'SOUL_ANCHORED' &&
      (status.expiresTick < 0 || status.expiresTick > tick),
  );
  return !anchored;
}

function mergeBatchIntoLeader(
  batch: readonly UnitRuntimeState[],
  pool: EntityPool,
  onMergeCue: (merged: UnitRuntimeState) => void,
): number {
  if (batch.length < 2) return 0;
  const leader = batch[0];
  let mergedCount = 0;
  for (let i = 1; i < batch.length; i += 1) {
    const donor = batch[i];
    leader.stackCount += donor.stackCount;
    leader.hp += donor.hp;
    leader.maxHp += donor.maxHp;
    leader.shield += donor.shield;
    leader.attack += donor.attack;
    leader.powerScore += donor.powerScore;
    donor.lifecycle = 'DEAD';
    donor.hp = 0;
    pool.release(donor);
    mergedCount += 1;
  }
  onMergeCue(leader);
  return mergedCount;
}

/**
 * 确定性超限视觉合体（10 合 1）：
 * - 单阵营单兵种可合体存活数超过 UNIT_MERGE_THRESHOLD(20) 时，按 entityId 升序合并最老 10 只；
 * - 若全场活跃数仍超过 MAX_ACTIVE_UNITS(120)，继续按最大分组执行确定性 10 合 1。
 * - 返回本轮被合并回收的实体数量。
 */
export function mergeOverflowUnits(
  entities: UnitRuntimeState[],
  unitConfigs: ReadonlyMap<UnitId, UnitConfig>,
  pool: EntityPool,
  tick: number,
  onMergeCue: (merged: UnitRuntimeState) => void,
): number {
  const groups = new Map<string, UnitRuntimeState[]>();
  let totalAlive = 0;

  for (const entity of entities) {
    if (entity.lifecycle === 'ALIVE' || entity.lifecycle === 'REVIVING') {
      totalAlive += 1;
    }
    if (!isMergeEligible(entity, unitConfigs, tick)) continue;
    const key = `${entity.faction}:${entity.unitId}`;
    let list = groups.get(key);
    if (!list) {
      list = [];
      groups.set(key, list);
    }
    list.push(entity);
  }

  // 按 key 排序保证跨端确定性
  const sortedKeys = Array.from(groups.keys()).sort();
  let totalMerged = 0;

  for (const key of sortedKeys) {
    const list = groups.get(key);
    if (!list) continue;
    list.sort((a, b) => a.entityId - b.entityId);
    while (list.length > UNIT_MERGE_THRESHOLD && list.length >= MERGE_BATCH_SIZE) {
      const batch = list.splice(0, MERGE_BATCH_SIZE);
      const removed = mergeBatchIntoLeader(batch, pool, onMergeCue);
      totalMerged += removed;
      totalAlive -= removed;
      // 保留聚合后的首只单位在组尾，避免重复吞并导致单实体无限膨胀异常
      list.push(batch[0]);
    }
  }

  // 全场硬上限兜底（MAX_ACTIVE_UNITS = 120）
  while (totalAlive > MAX_ACTIVE_UNITS) {
    let largestKey: string | null = null;
    let largestLen = 1;
    for (const key of sortedKeys) {
      const list = groups.get(key);
      if (list && list.length > largestLen) {
        largestLen = list.length;
        largestKey = key;
      }
    }
    if (largestKey === null) break;
    const list = groups.get(largestKey);
    if (!list || list.length < 2) break;
    const batchSize = Math.min(MERGE_BATCH_SIZE, list.length);
    const batch = list.splice(0, batchSize);
    const removed = mergeBatchIntoLeader(batch, pool, onMergeCue);
    totalMerged += removed;
    totalAlive -= removed;
    list.push(batch[0]);
  }

  if (totalMerged > 0) {
    let writeIdx = 0;
    for (let i = 0; i < entities.length; i += 1) {
      const entity = entities[i];
      if (entity.lifecycle !== 'DEAD' || !isPooledDonor(entity)) {
        entities[writeIdx] = entity;
        writeIdx += 1;
      }
    }
    entities.length = writeIdx;
  }

  return totalMerged;
}

function isPooledDonor(entity: UnitRuntimeState): boolean {
  return entity.lifecycle === 'DEAD' && entity.hp === 0 && entity.statuses.length === 0;
}
