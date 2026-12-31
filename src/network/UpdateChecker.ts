import type { UpdateCheckResult, VersionManifest } from '@/types';
import {
  APP_BUILD_ID,
  APP_VERSION,
  MULTIPLAYER_PROTOCOL_VERSION,
} from '@/types';

let requestSeq = 0;

/** 纯整数语义化版本比较（a < b 返回 -1，a === b 返回 0，a > b 返回 1） */
export function compareSemver(a: string, b: string): -1 | 0 | 1 {
  const parse = (v: string): readonly number[] =>
    v
      .trim()
      .replace(/^v/i, '')
      .split('.')
      .slice(0, 3)
      .map((part) => {
        const parsed = Number.parseInt(part, 10);
        return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
      });
  const pa = parse(a);
  const pb = parse(b);
  for (let i = 0; i < 3; i += 1) {
    const na = pa[i] ?? 0;
    const nb = pb[i] ?? 0;
    if (na < nb) return -1;
    if (na > nb) return 1;
  }
  return 0;
}

function parseVersionManifest(raw: unknown): VersionManifest | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.version !== 'string' || typeof obj.buildId !== 'string') {
    return null;
  }
  const minProtocol =
    typeof obj.minCompatibleProtocol === 'number' && Number.isFinite(obj.minCompatibleProtocol)
      ? Math.floor(obj.minCompatibleProtocol)
      : 1;
  const releasedAt = typeof obj.releasedAt === 'string' ? obj.releasedAt : '';
  const forceReload = obj.forceReload === true;
  const changelog = Array.isArray(obj.changelog)
    ? obj.changelog.filter((item): item is string => typeof item === 'string')
    : [];
  return {
    version: obj.version,
    buildId: obj.buildId,
    releasedAt,
    minCompatibleProtocol: minProtocol,
    forceReload,
    changelog,
  };
}

/** 评估远端版本清单与当前客户端的兼容性及更新状态 */
export function evaluateVersionManifest(
  manifest: VersionManifest,
  currentVersion = APP_VERSION,
  currentBuildId = APP_BUILD_ID,
  currentProtocol = MULTIPLAYER_PROTOCOL_VERSION,
): UpdateCheckResult {
  if (manifest.minCompatibleProtocol > currentProtocol) {
    return {
      status: 'PROTOCOL_OUTDATED',
      currentVersion,
      currentBuildId,
      remoteVersion: manifest.version,
      remoteBuildId: manifest.buildId,
      changelog: manifest.changelog,
      forceReload: true,
      message: `当前联机协议 (v${currentProtocol}) 已过旧，需更新至 v${manifest.version} 才能继续联机。`,
    };
  }

  const cmp = compareSemver(currentVersion, manifest.version);
  if (cmp < 0 || (cmp === 0 && manifest.buildId !== currentBuildId)) {
    return {
      status: 'UPDATE_AVAILABLE',
      currentVersion,
      currentBuildId,
      remoteVersion: manifest.version,
      remoteBuildId: manifest.buildId,
      changelog: manifest.changelog,
      forceReload: manifest.forceReload,
      message: `发现新版本 v${manifest.version}（构建 ${manifest.buildId}），建议立即刷新升级。`,
    };
  }

  return {
    status: 'UP_TO_DATE',
    currentVersion,
    currentBuildId,
    remoteVersion: manifest.version,
    remoteBuildId: manifest.buildId,
    changelog: manifest.changelog,
    forceReload: false,
    message: `当前已是最新版本 v${currentVersion}（构建 ${currentBuildId}）。`,
  };
}

export interface CheckUpdateOptions {
  readonly manifestUrl?: string;
  readonly fetchImpl?: typeof fetch;
  readonly currentVersion?: string;
  readonly currentBuildId?: string;
  readonly currentProtocol?: number;
}

/** 主动拉取 version.json 检查在线更新（严禁 Date.now，使用单调整数序号防缓存） */
export async function checkForAppUpdate(
  options: CheckUpdateOptions = {},
): Promise<UpdateCheckResult> {
  const currentVersion = options.currentVersion ?? APP_VERSION;
  const currentBuildId = options.currentBuildId ?? APP_BUILD_ID;
  const currentProtocol = options.currentProtocol ?? MULTIPLAYER_PROTOCOL_VERSION;
  const metaEnv = (import.meta as { env?: { BASE_URL?: string } }).env;
  const basePath =
    metaEnv && typeof metaEnv.BASE_URL === 'string' ? metaEnv.BASE_URL : '/';
  const normalizedBase = basePath.endsWith('/') ? basePath : `${basePath}/`;
  const baseUrl = options.manifestUrl ?? `${normalizedBase}version.json`;
  const fetchFn = options.fetchImpl ?? (typeof fetch !== 'undefined' ? fetch : null);

  if (!fetchFn) {
    return {
      status: 'ERROR',
      currentVersion,
      currentBuildId,
      remoteVersion: null,
      remoteBuildId: null,
      changelog: [],
      forceReload: false,
      message: '当前运行环境不支持在线检查更新。',
    };
  }

  requestSeq += 1;
  const separator = baseUrl.includes('?') ? '&' : '?';
  const url = `${baseUrl}${separator}rev=${requestSeq}`;

  try {
    const response = await fetchFn(url, { cache: 'no-store' });
    if (!response.ok) {
      return {
        status: 'ERROR',
        currentVersion,
        currentBuildId,
        remoteVersion: null,
        remoteBuildId: null,
        changelog: [],
        forceReload: false,
        message: `检查更新失败（HTTP ${response.status}）。`,
      };
    }
    const json: unknown = await response.json();
    const manifest = parseVersionManifest(json);
    if (!manifest) {
      return {
        status: 'ERROR',
        currentVersion,
        currentBuildId,
        remoteVersion: null,
        remoteBuildId: null,
        changelog: [],
        forceReload: false,
        message: '版本清单格式无效。',
      };
    }
    return evaluateVersionManifest(manifest, currentVersion, currentBuildId, currentProtocol);
  } catch (err) {
    const detail = err instanceof Error ? err.message : '网络异常';
    return {
      status: 'ERROR',
      currentVersion,
      currentBuildId,
      remoteVersion: null,
      remoteBuildId: null,
      changelog: [],
      forceReload: false,
      message: `无法连接更新清单：${detail}`,
    };
  }
}

/** 清理浏览器 Cache Storage（若存在）并重载页面以应用最新版本 */
export async function applyAppUpdate(): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    if ('caches' in window && window.caches) {
      const keys = await window.caches.keys();
      await Promise.all(keys.map((key) => window.caches.delete(key)));
    }
  } catch {
    // 忽略缓存清理异常
  }
  window.location.reload();
}
