import { createSeededRng } from '@/core';

const INVITE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
let fallbackCounter = 1;

function nextSecureUint32(fallbackSeed?: number): number {
  const cryptoObj = typeof globalThis !== 'undefined' ? globalThis.crypto : undefined;
  if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
    const arr = new Uint32Array(1);
    cryptoObj.getRandomValues(arr);
    return arr[0] >>> 0;
  }
  const seed = ((fallbackSeed ?? 20261230) ^ Math.imul(fallbackCounter, 2654435761)) >>> 0;
  fallbackCounter += 1;
  return createSeededRng(seed || 1).nextInt(1, 0x7fffffff) >>> 0;
}

/** 生成 6 位易读大写邀请码（剔除易混淆字符 0/O/1/I） */
export function generateInviteCode(fallbackSeed?: number): string {
  let out = '';
  const cryptoObj = typeof globalThis !== 'undefined' ? globalThis.crypto : undefined;
  if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
    const bytes = new Uint8Array(6);
    cryptoObj.getRandomValues(bytes);
    for (let i = 0; i < 6; i += 1) {
      out += INVITE_ALPHABET[bytes[i] % INVITE_ALPHABET.length];
    }
    return out;
  }
  const rng = createSeededRng((fallbackSeed ?? 20261230) + fallbackCounter * 7919);
  fallbackCounter += 1;
  for (let i = 0; i < 6; i += 1) {
    out += INVITE_ALPHABET[rng.nextInt(0, INVITE_ALPHABET.length - 1)];
  }
  return out;
}

/** 生成对局确定性非零 32 位种子 */
export function generateMatchSeed(fallbackSeed?: number): number {
  const raw = nextSecureUint32(fallbackSeed);
  return raw === 0 ? 20261230 : raw;
}

/** 规范化用户输入邀请码：去空白、转大写、仅保留字母数字（最多 8 位） */
export function normalizeInviteCode(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 8);
}

/** 从 URL search 字符串中提取 ?invite=XXXXXX 参数 */
export function readInviteCodeFromUrl(search: string): string | null {
  try {
    const params = new URLSearchParams(search);
    const value = params.get('invite');
    if (!value) return null;
    const norm = normalizeInviteCode(value);
    return norm.length >= 4 ? norm : null;
  } catch {
    return null;
  }
}

/** 构建可分享的一键受邀链接 */
export function buildInviteUrl(origin: string, pathname: string, code: string): string {
  const safeCode = normalizeInviteCode(code);
  const cleanOrigin = origin.replace(/\/$/, '');
  const cleanPath = pathname.startsWith('/') ? pathname : `/${pathname}`;
  return `${cleanOrigin}${cleanPath}?invite=${safeCode}`;
}

/** UTF-8 安全 Base64URL 编码（供无服务器 WebRTC P2P 信令口令） */
export function encodeSignalToken(payload: object): string {
  const json = JSON.stringify(payload);
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** UTF-8 安全 Base64URL 解码 */
export function decodeSignalToken<T>(token: string): T | null {
  const trimmed = token.trim().replace(/\s+/g, '');
  if (trimmed.length === 0) return null;
  try {
    let base64 = trimmed.replace(/-/g, '+').replace(/_/g, '/');
    while (base64.length % 4 !== 0) {
      base64 += '=';
    }
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    const json = new TextDecoder().decode(bytes);
    return JSON.parse(json) as T;
  } catch {
    return null;
  }
}
