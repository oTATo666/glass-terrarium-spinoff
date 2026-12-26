import type { SeededRNG, SeededRNGState } from '@/types';
import { BPS_BASE } from '@/types';

const MULBERRY32_INCREMENT = 0x6d2b79f5;

/**
 * 测试用确定性随机源：mulberry32（无原生随机、无时间依赖）。
 * 状态仅由 (seed, callCount) 决定；setState 通过从 seed 重放 callCount 次精确恢复。
 */
export function createTestRng(seed: number): SeededRNG {
  let initialSeed = seed >>> 0;
  let innerState = initialSeed;
  let callCount = 0;

  const step = (): number => {
    innerState = (innerState + MULBERRY32_INCREMENT) >>> 0;
    let t = innerState;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    callCount += 1;
    return value;
  };

  const nextInt = (min: number, max: number): number => {
    const low = Math.ceil(min);
    const high = Math.floor(max);
    if (high <= low) return low;
    return low + Math.floor(step() * (high - low + 1));
  };

  const pick = <T>(items: readonly T[]): T => {
    if (items.length === 0) {
      throw new Error('SeededRNG.pick: items must not be empty');
    }
    const index = Math.min(items.length - 1, Math.floor(step() * items.length));
    return items[index];
  };

  return {
    next: step,

    nextInt,

    chanceBps(bps: number): boolean {
      if (bps <= 0) return false;
      if (bps >= BPS_BASE) return true;
      return step() * BPS_BASE < bps;
    },

    pick,

    pickWeighted<T>(items: readonly T[], getWeight: (item: T) => number): T {
      if (items.length === 0) {
        throw new Error('SeededRNG.pickWeighted: items must not be empty');
      }
      const weights: number[] = [];
      let total = 0;
      for (const item of items) {
        const raw = getWeight(item);
        const weight = Number.isFinite(raw) ? Math.max(0, Math.floor(raw)) : 0;
        weights.push(weight);
        total += weight;
      }
      if (total <= 0) return pick(items);
      let roll = nextInt(0, total - 1);
      for (let i = 0; i < items.length; i += 1) {
        if (roll < weights[i]) return items[i];
        roll -= weights[i];
      }
      return items[items.length - 1];
    },

    shuffle<T>(items: readonly T[]): T[] {
      const result = items.slice();
      for (let i = result.length - 1; i > 0; i -= 1) {
        const j = nextInt(0, i);
        const tmp = result[i];
        result[i] = result[j];
        result[j] = tmp;
      }
      return result;
    },

    getState(): SeededRNGState {
      return { algorithm: 'mulberry32', seed: initialSeed, callCount };
    },

    setState(state: SeededRNGState): void {
      initialSeed = state.seed >>> 0;
      innerState = initialSeed;
      callCount = 0;
      const targetCalls = Math.max(0, Math.floor(state.callCount));
      for (let i = 0; i < targetCalls; i += 1) step();
    },
  };
}
