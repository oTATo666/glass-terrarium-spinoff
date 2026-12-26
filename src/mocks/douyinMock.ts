import type { PlatformAdapter, RecorderClipResult, RewardedAdResult } from '@/types';

const MOCK_RECORDING_PATH = 'mock://douyin/clip-highlight.mp4';
const MOCK_RECORDING_DURATION_SEC = 15;

/**
 * 抖音小游戏平台本地 Mock：
 * - 存储使用内存 Map<string, string>，不依赖 window.localStorage，确保 Node 测试环境可跑；
 * - 其余异步 API 返回可控确定性结果，不涉及真实广告 / 录屏 / 分享 / 侧边栏跳转。
 */
export function createDouyinMockAdapter(): PlatformAdapter {
  const storage = new Map<string, string>();
  let recording = false;

  return {
    platformName: 'MOCK',

    getStorage<T>(key: string): T | null {
      const raw = storage.get(key);
      if (raw === undefined) return null;
      try {
        return JSON.parse(raw) as T;
      } catch {
        return null;
      }
    },

    setStorage<T>(key: string, value: T): void {
      const serialized = JSON.stringify(value);
      if (serialized === undefined) {
        storage.delete(key);
        return;
      }
      storage.set(key, serialized);
    },

    showRewardedAd(_placementId: string): Promise<RewardedAdResult> {
      return Promise.resolve({ completed: true });
    },

    startRecording(): void {
      recording = true;
    },

    stopRecording(): Promise<RecorderClipResult> {
      const wasRecording = recording;
      recording = false;
      if (!wasRecording) {
        return Promise.resolve({ videoPath: null, durationSec: 0 });
      }
      return Promise.resolve({
        videoPath: MOCK_RECORDING_PATH,
        durationSec: MOCK_RECORDING_DURATION_SEC,
      });
    },

    shareClip(title: string, videoPath: string | null): Promise<boolean> {
      return Promise.resolve(title.length > 0 && videoPath !== null);
    },

    hasSidebarSupport(): boolean {
      return true;
    },

    navigateToSidebar(): Promise<boolean> {
      return Promise.resolve(true);
    },

    addShortcut(): Promise<boolean> {
      return Promise.resolve(true);
    },
  };
}
