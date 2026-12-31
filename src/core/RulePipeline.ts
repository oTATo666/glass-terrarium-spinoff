import type {
  BossContract,
  BossRuntimeState,
  DamageEvent,
  DamageFlag,
  EntityId,
  Faction,
  RuleContext,
  RuleHook,
  UnitBehavior,
  UnitRuntimeState,
} from '@/types';
import { BPS_BASE, RulePriority } from '@/types';
import type { CausalDebtLedger } from './TemporalBuffer';

export interface PipelineHelpers {
  readonly getBehavior: (unitId: string) => UnitBehavior | null;
  readonly getBossContract: (entityId: EntityId) => { contract: BossContract; state: BossRuntimeState } | null;
  readonly isInEnemyAntiGimmickField: (entity: UnitRuntimeState) => boolean;
  readonly isReadOnlyBlocked: (entity: UnitRuntimeState) => boolean;
  readonly isFactionReviveBlocked: (faction: Faction) => boolean;
  readonly isSameTickReviveBlocked: (entityId: EntityId) => boolean;
  readonly recordDamageDealt: (sourceEntityId: EntityId | null, actualDamage: number) => void;
  readonly debtLedger: CausalDebtLedger;
  readonly onUnitDied: (victim: UnitRuntimeState, killer: UnitRuntimeState | null) => void;
  readonly onUnitErased: (victim: UnitRuntimeState, reason: string) => void;
  readonly onInstantRevive?: (entity: UnitRuntimeState) => void;
  readonly onDirectDamageResolved?: (
    victim: UnitRuntimeState,
    actualDamage: number,
    flags: ReadonlySet<DamageFlag>,
    ctx: RuleContext,
  ) => void;
  readonly onCriticalDamage?: (
    source: UnitRuntimeState | null,
    victim: UnitRuntimeState,
    ctx: RuleContext,
  ) => void;
  readonly isGuaranteedProcActive?: () => boolean;
  readonly isNumericCrushActive?: (target: UnitRuntimeState) => boolean;
}

export type ControlActionKind = 'TIME_REWIND' | 'POSSESSION' | 'SNIPER' | 'INTEL_PROBE' | 'CAUSAL_BIND';

/**
 * 8 阶段确定性规则拦截链（Rule Pipeline）。
 * 严格按 RulePriority 裁决：
 * 0 即死红线 > 10 无坐标态/宇宙之罚 > 20 领域封禁 > 30 因果倒置 > 40 免伤/分裂 > 50 镜面反伤 > 60 伤害锁血记账 > 70 死亡/夺舍/复活。
 */
export class RulePipeline {
  private readonly hooks: RuleHook[] = [];

  registerHook(hook: RuleHook): void {
    this.hooks.push(hook);
    this.hooks.sort((a, b) => a.priority - b.priority || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  }

  /**
   * 校验控制/情报/夺舍/回溯技能是否可作用于目标（Stage 1 无坐标态 + 宇宙之罚）。
   * 返回 true 表示放行，false 表示被无坐标态拦截或触发宇宙之罚自爆抹除。
   */
  checkControlOrIntelAllowed(
    target: UnitRuntimeState,
    action: ControlActionKind,
    ctx: RuleContext,
    bossInfo: { contract: BossContract; state: BossRuntimeState } | null,
  ): boolean {
    if (target.lifecycle === 'ERASED') return false;

    if (
      bossInfo?.state.numericCrushActive &&
      (action === 'TIME_REWIND' || action === 'POSSESSION' || action === 'CAUSAL_BIND')
    ) {
      ctx.emitVisualCue({
        type: 'TEXT_POP',
        pos: { x: target.pos.x, y: target.pos.y },
        entityId: target.entityId,
        text: '[机制已被绝对数值碾碎]',
        durationTicks: 22,
      });
      return false;
    }

    if (ctx.hasStatus(target, 'UNCOORDINATED')) {
      ctx.emitVisualCue({
        type: 'TEXT_POP',
        pos: { x: target.pos.x, y: target.pos.y },
        entityId: target.entityId,
        text: '[目标无坐标：脱轨打空]',
        durationTicks: 20,
      });
      return false;
    }

    if (
      bossInfo &&
      (action === 'TIME_REWIND' || action === 'POSSESSION' || action === 'INTEL_PROBE') &&
      bossInfo.contract.config.cosmicPenaltyRateBps > 0 &&
      ctx.rng.chanceBps(bossInfo.contract.config.cosmicPenaltyRateBps)
    ) {
      ctx.emitVisualCue({
        type: 'COSMIC_PENALTY',
        pos: { x: target.pos.x, y: target.pos.y },
        entityId: target.entityId,
        text: '[宇宙之罚：反情报打空]',
        durationTicks: 30,
      });
      return false;
    }

    return true;
  }

  /**
   * 执行单次伤害/抹除事件的 8 阶段完整裁决。
   */
  resolveDamage(event: DamageEvent, ctx: RuleContext, helpers: PipelineHelpers): DamageEvent {
    const target = ctx.getEntity(event.targetEntityId);
    if (!target || target.lifecycle === 'DEAD' || target.lifecycle === 'ERASED') {
      event.cancelled = true;
      event.cancelReason = 'TARGET_UNAVAILABLE';
      return event;
    }

    // -------------------------------------------------------------------------
    // Stage 0: ABSOLUTE_REDLINE (0) — 存在抹除，无视无敌/锁血/复活/回溯/无坐标态
    // -------------------------------------------------------------------------
    if (event.flags.has('REDLINE')) {
      ctx.eraseEntity(target.entityId, 'ABSOLUTE_REDLINE');
      helpers.onUnitErased(target, 'ABSOLUTE_REDLINE');
      event.cancelled = true;
      event.cancelReason = 'ABSOLUTE_REDLINE_ERASED';
      return event;
    }

    // -------------------------------------------------------------------------
    // Stage 1: UNCOORDINATED_GATE (10) — 拦截非直接/狙击类打空
    // -------------------------------------------------------------------------
    const isUncoordinated = ctx.hasStatus(target, 'UNCOORDINATED');
    if (
      isUncoordinated &&
      (event.flags.has('NON_DIRECT') || event.flags.has('CAUSAL_DEBT'))
    ) {
      event.cancelled = true;
      event.cancelReason = 'UNCOORDINATED_MISS';
      ctx.emitVisualCue({
        type: 'TEXT_POP',
        pos: { x: target.pos.x, y: target.pos.y },
        entityId: target.entityId,
        text: '[无坐标：技能打空]',
        durationTicks: 18,
      });
      return event;
    }
    this.runHooksAt(RulePriority.UNCOORDINATED_GATE, event, ctx);
    if (event.cancelled) return event;

    // -------------------------------------------------------------------------
    // Stage 2: DOMAIN_SUPPRESSION (20) — 领域封禁（A05 破无敌/闪避/分身）
    // -------------------------------------------------------------------------
    const gimmickSuppressed = helpers.isInEnemyAntiGimmickField(target);
    this.runHooksAt(RulePriority.DOMAIN_SUPPRESSION, event, ctx);
    if (event.cancelled) return event;

    // -------------------------------------------------------------------------
    // Stage 3: CAUSAL_INVERSION (30) — 因果倒置（早于镜面反伤，转治疗立即短路）
    // -------------------------------------------------------------------------
    const source = event.sourceEntityId !== null ? ctx.getEntity(event.sourceEntityId) : null;
    if (source && ctx.hasStatus(source, 'CAUSAL_INVERTED') && event.amount > 0) {
      if (helpers.isNumericCrushActive?.(target)) {
        ctx.emitVisualCue({
          type: 'TEXT_POP',
          pos: { x: target.pos.x, y: target.pos.y },
          entityId: target.entityId,
          text: '[机制已被绝对数值碾碎]',
          durationTicks: 22,
        });
      } else {
        const healAmount = event.amount;
        ctx.healEntity(target.entityId, healAmount, source.entityId);
        event.convertedToHeal = true;
        event.cancelled = true;
        event.cancelReason = 'CONVERTED_TO_HEAL';
        ctx.emitVisualCue({
          type: 'TEXT_POP',
          pos: { x: target.pos.x, y: target.pos.y },
          entityId: target.entityId,
          text: `因果倒置 +${healAmount}`,
          durationTicks: 18,
        });
        return event;
      }
    }
    this.runHooksAt(RulePriority.CAUSAL_INVERSION, event, ctx);
    if (event.cancelled || event.convertedToHeal) return event;

    // -------------------------------------------------------------------------
    // Stage 4: PRE_DAMAGE_INTERCEPT (40) — 无敌免伤 & 薛定谔的鹅概率分裂
    // -------------------------------------------------------------------------
    if (!gimmickSuppressed && ctx.hasStatus(target, 'INVINCIBLE')) {
      event.cancelled = true;
      event.cancelReason = 'INVINCIBLE';
      ctx.emitVisualCue({
        type: 'TEXT_POP',
        pos: { x: target.pos.x, y: target.pos.y },
        entityId: target.entityId,
        text: '无敌',
        durationTicks: 12,
      });
      return event;
    }

    // 执行注册在 PRE_DAMAGE_INTERCEPT 的钩子（如未来扩展）
    this.runHooksAt(RulePriority.PRE_DAMAGE_INTERCEPT, event, ctx);
    if (event.cancelled) return event;

    // 薛定谔的鹅 C03 在 Stage 4 裁决（受 A05 维度保安禁花活领域压制）
    if (target.unitId === 'C03' && !gimmickSuppressed && event.amount > 0) {
      const targetBehavior = helpers.getBehavior(target.unitId);
      if (targetBehavior?.onDamageIntercept) {
        targetBehavior.onDamageIntercept(target, event, ctx);
        if (event.cancelled) return event;
      }
    }

    // -------------------------------------------------------------------------
    // Stage 5: MIRROR_REFLECT (50) — 镜面反伤（强制 propagationDepth === 0）
    // -------------------------------------------------------------------------
    const targetConfig = ctx.getUnitConfig(target.unitId);
    const isReflectUnit = targetConfig?.tags.includes('REFLECT') ?? false;
    if (isReflectUnit && event.propagationDepth === 0 && event.amount > 0) {
      const behavior = helpers.getBehavior(target.unitId);
      behavior?.onDamageIntercept?.(target, event, ctx);
      if (event.cancelled) return event;
    }
    this.runHooksAt(RulePriority.MIRROR_REFLECT, event, ctx);
    if (event.cancelled) return event;

    // -------------------------------------------------------------------------
    // Stage 6: DAMAGE_AND_HP_CLAMP (60) — Boss/常规拦截、护盾扣血、软锁血与记账
    // -------------------------------------------------------------------------
    const bossInfo = helpers.getBossContract(target.entityId);
    if (bossInfo?.contract.onDamageIntercept) {
      bossInfo.contract.onDamageIntercept(bossInfo.state, event, ctx);
      if (event.cancelled) return event;
    }

    if (!isReflectUnit && target.unitId !== 'C03') {
      const behavior = helpers.getBehavior(target.unitId);
      behavior?.onDamageIntercept?.(target, event, ctx);
      if (event.cancelled) return event;
    }
    this.runHooksAt(RulePriority.DAMAGE_AND_HP_CLAMP, event, ctx);
    if (event.cancelled) return event;

    // 施加非负面修正后的整数伤害
    let remaining = Math.max(0, Math.floor(event.amount));
    if (remaining > 0 && target.shield > 0) {
      const absorbed = Math.min(target.shield, remaining);
      target.shield -= absorbed;
      remaining -= absorbed;
    }

    const prevHp = target.hp;
    if (remaining > 0) {
      if (ctx.hasStatus(target, 'HP_LOCKED') && !event.flags.has('REDLINE')) {
        target.hp = Math.max(1, target.hp - remaining);
      } else {
        target.hp = Math.max(0, target.hp - remaining);
      }
    }

    // 同步 Boss 状态血量（撤退/幕间锁血期间保持阶段血量为 0）
    if (bossInfo) {
      if (bossInfo.state.stageState === 'ENGAGED') {
        bossInfo.state.hp = target.hp;
        bossInfo.state.phaseHp = target.hp;
      } else {
        bossInfo.state.hp = 0;
        bossInfo.state.phaseHp = 0;
      }
    }

    const actualDamage = Math.max(0, prevHp - target.hp);
    if (actualDamage > 0) {
      helpers.debtLedger.recordDamage(target.entityId, ctx.tick, actualDamage);
      helpers.recordDamageDealt(event.sourceEntityId, actualDamage);
      helpers.onDirectDamageResolved?.(target, actualDamage, event.flags, ctx);
      if (event.flags.has('CRITICAL')) {
        helpers.onCriticalDamage?.(source, target, ctx);
      }
      ctx.emitVisualCue({
        type: 'HIT_FLASH',
        pos: { x: target.pos.x, y: target.pos.y },
        entityId: target.entityId,
        text: event.flags.has('CRITICAL')
          ? `暴击 -${actualDamage}`
          : event.flags.has('REFLECTED')
            ? `反伤 -${actualDamage}`
            : `-${actualDamage}`,
        durationTicks: 14,
      });
    }

    // -------------------------------------------------------------------------
    // Stage 7: POST_DEATH_AND_TEMPORAL (70) — Boss 阶段切换 / 复活 / 死亡 / 夺舍
    // -------------------------------------------------------------------------
    if (target.hp <= 0 && target.lifecycle === 'ALIVE') {
      if (bossInfo?.contract.onBeforeDefeat) {
        const prevented = bossInfo.contract.onBeforeDefeat(bossInfo.state, ctx);
        if (prevented) {
          bossInfo.state.hp = Math.max(1, target.hp);
          return event;
        }
      }

      const behavior = helpers.getBehavior(target.unitId);
      const reviveBlocked =
        helpers.isSameTickReviveBlocked(target.entityId) ||
        helpers.isFactionReviveBlocked(target.faction) ||
        helpers.isReadOnlyBlocked(target);

      if (!reviveBlocked && behavior?.onBeforeDeath) {
        const prevReviveCount = target.reviveCount;
        const prevented = behavior.onBeforeDeath(target, source, ctx);
        if (prevented) {
          if (target.lifecycle === 'ALIVE' && target.reviveCount > prevReviveCount) {
            ctx.emitVisualCue({
              type: 'TEXT_POP',
              pos: { x: target.pos.x, y: target.pos.y },
              entityId: target.entityId,
              text: '读档复活！',
              durationTicks: 24,
            });
            helpers.onInstantRevive?.(target);
          } else {
            ctx.emitVisualCue({
              type: 'TEXT_POP',
              pos: { x: target.pos.x, y: target.pos.y },
              entityId: target.entityId,
              text: '复活读条中…',
              durationTicks: 30,
            });
          }
          return event;
        }
      }

      // 正式死亡
      target.hp = 0;
      target.lifecycle = 'DEAD';
      if (bossInfo) {
        bossInfo.state.hp = 0;
      }
      behavior?.onAfterDeath?.(target, source, ctx);
      helpers.onUnitDied(target, source);
    }

    return event;
  }

  private runHooksAt(priority: number, event: DamageEvent, ctx: RuleContext): void {
    for (const hook of this.hooks) {
      if (hook.priority !== priority) continue;
      hook.execute(event, ctx);
      if (event.cancelled) return;
    }
  }
}

/**
 * 辅助：按万分比缩放整数值（全整数无浮点误差累积）。
 */
export function scaleBps(value: number, bps: number): number {
  return Math.floor((value * bps) / BPS_BASE);
}
