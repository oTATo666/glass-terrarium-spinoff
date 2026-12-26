export interface RewardedAdResult {
  readonly completed: boolean;
  readonly skippedReason?: string;
}

export interface RecorderClipResult {
  readonly videoPath: string | null;
  readonly durationSec: number;
}

/** 抖音小游戏 / 本地 Mock 统一平台适配契约 */
export interface PlatformAdapter {
  readonly platformName: 'MOCK' | 'DOUYIN_TT' | 'WEB';
  getStorage<T>(key: string): T | null;
  setStorage<T>(key: string, value: T): void;
  showRewardedAd(placementId: string): Promise<RewardedAdResult>;
  startRecording(): void;
  stopRecording(): Promise<RecorderClipResult>;
  shareClip(title: string, videoPath: string | null): Promise<boolean>;
  hasSidebarSupport(): boolean;
  navigateToSidebar(): Promise<boolean>;
  addShortcut(): Promise<boolean>;
}
