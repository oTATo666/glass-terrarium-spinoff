import type { PlatformAdapter, RecorderClipResult, RewardedAdResult } from '@/types';

const STORAGE_PREFIX = 'glass_terrarium:';

/**
 * 浏览器端 Web 持久化适配层：
 * - 优先使用 window.localStorage 持久化玩家卡组、图鉴进度与死亡记录（刷新不丢失）；
 * - 在隐私模式 / Node 测试环境无 localStorage 时自动安全降级为内存 Map。
 */
export function createWebPlatformAdapter(): PlatformAdapter {
  const memoryFallback = new Map<string, string>();
  const failedKeys = new Set<string>();

  const readRaw = (fullKey: string): string | null => {
    if (failedKeys.has(fullKey)) {
      return memoryFallback.get(fullKey) ?? null;
    }
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        return window.localStorage.getItem(fullKey);
      }
    } catch {
      // 忽略受限存储异常，回退内存存储
    }
    return memoryFallback.get(fullKey) ?? null;
  };

  const writeRaw = (fullKey: string, serialized: string): void => {
    memoryFallback.set(fullKey, serialized);
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(fullKey, serialized);
        failedKeys.delete(fullKey);
      } else {
        failedKeys.add(fullKey);
      }
    } catch {
      // 配额满或禁用存储时标记该键从内存回退读取，避免读到旧值
      failedKeys.add(fullKey);
    }
  };

  return {
    platformName: 'WEB',
    getStorage<T>(key: string): T | null {
      const raw = readRaw(`${STORAGE_PREFIX}${key}`);
      if (raw === null) return null;
      try {
        return JSON.parse(raw) as T;
      } catch {
        return null;
      }
    },
    setStorage<T>(key: string, value: T): void {
      try {
        writeRaw(`${STORAGE_PREFIX}${key}`, JSON.stringify(value));
      } catch {
        // 忽略不可序列化对象
      }
    },
    async showRewardedAd(_placementId: string): Promise<RewardedAdResult> {
      return { completed: false, skippedReason: 'WEB_AD_DISABLED' };
    },
    startRecording(): void {
      // Web 端暂不接原生录屏
    },
    async stopRecording(): Promise<RecorderClipResult> {
      return { videoPath: null, durationSec: 0 };
    },
    async shareClip(_title: string, _videoPath: string | null): Promise<boolean> {
      return false;
    },
    hasSidebarSupport(): boolean {
      return false;
    },
    async navigateToSidebar(): Promise<boolean> {
      return false;
    },
    async addShortcut(): Promise<boolean> {
      return false;
    },
  };
}
