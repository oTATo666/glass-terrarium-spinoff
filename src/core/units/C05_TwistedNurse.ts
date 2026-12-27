import type { DamageFlag, RuleContext, UnitBehavior, UnitRuntimeState } from '@/types';
import { BPS_BASE } from '@/types';

const DEFAULT_CONVERT_RADIUS = 1400;
const DEFAULT_SHIELD_RATE_BPS = 3500;
const DEFAULT_ATTACK_GAIN_BPS = 2000;

function readParam(ctx: RuleContext, unitId: string, key: string, fallback: number): number {
  const value = ctx.getUnitConfig(unitId)?.params[key];
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? Math.floor(value)
    : fallback;
}

function isControlled(entity: UnitRuntimeState, ctx: RuleContext): boolean {
  return (
    ctx.hasStatus(entity, 'SILENCED') ||
    ctx.hasStatus(entity, 'STUNNED') ||
    ctx.hasStatus(entity, 'IMPRISONED') ||
    ctx.hasStatus(entity, 'AD_BLINDED') ||
    ctx.hasStatus(entity, 'READ_ONLY')
  );
}

/**
 * C05 扭曲护士：自身被直接伤害命中后触发的转化逻辑由 RulePipeline Stage 6 统一回调。
 */
export const C05_TWISTED_NURSE_BEHAVIOR: UnitBehavior = {
  unitId: 'C05',
};

/**
 * 当任意单位受到直接伤害（含 DIRECT 且不含 NON_DIRECT / REDLINE）时，
 * 周围 1400 范围内敌对、存活且未受控的 C05 扭曲护士将伤害按比例转化为护盾与攻击力。
 */
export function triggerTwistedNurseConversion(
  victim: UnitRuntimeState,
  actualDamage: number,
  flags: ReadonlySet<DamageFlag>,
  ctx: RuleContext,
): number {
  if (actualDamage <= 0) return 0;
  if (flags.has('REDLINE') || flags.has('NON_DIRECT') || !flags.has('DIRECT')) return 0;

  let convertedCount = 0;
  for (const entity of ctx.getAliveEntities()) {
    if (entity.unitId !== 'C05') continue;
    if (entity.entityId === victim.entityId) continue;
    if (entity.faction === victim.faction) continue;
    if (isControlled(entity, ctx)) continue;

    const radius = readParam(ctx, entity.unitId, 'convertRadius', DEFAULT_CONVERT_RADIUS);
    const dx = entity.pos.x - victim.pos.x;
    const dy = entity.pos.y - victim.pos.y;
    if (dx * dx + dy * dy > radius * radius) continue;

    const shieldRateBps = readParam(ctx, entity.unitId, 'shieldRateBps', DEFAULT_SHIELD_RATE_BPS);
    const attackGainBps = readParam(ctx, entity.unitId, 'attackGainBps', DEFAULT_ATTACK_GAIN_BPS);
    const shieldGain = Math.floor((actualDamage * shieldRateBps) / BPS_BASE);
    const attackGain = Math.floor((actualDamage * attackGainBps) / BPS_BASE);

    const baseAttack = ctx.getUnitConfig(entity.unitId)?.stats.attack ?? entity.attack;
    entity.shield = Math.min(entity.maxHp * 2, entity.shield + shieldGain);
    entity.attack = Math.min(baseAttack * 3, entity.attack + attackGain);
    convertedCount += 1;

    if (shieldGain > 0 || attackGain > 0) {
      ctx.emitVisualCue({
        type: 'TEXT_POP',
        pos: { x: entity.pos.x, y: entity.pos.y },
        entityId: entity.entityId,
        text: `异化转化 +${shieldGain}盾/+${attackGain}攻`,
        durationTicks: 18,
      });
    }
  }
  return convertedCount;
}
