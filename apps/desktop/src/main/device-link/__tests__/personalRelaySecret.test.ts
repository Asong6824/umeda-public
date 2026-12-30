/**
 * 测试价值
 * - 生产入口与可观察结果：personalRelaySecret 的 safeStorage 加密落盘、启动恢复、清空与 env 回退。
 * - Bug/规则依据：credentials-and-local-storage.md 要求中转密钥不得明文落盘，且 Linux basic_text 不可降级保存。
 * - 现有覆盖缺口：此前 personalRelaySecret 仅读 process.env，新增安全存储持久化与拒降级逻辑需直接验证。
 * - 最小失败输入：模拟 safeStorage 加密/不可用场景写入并读盘核对无明文。
 * - tier：unit；临时目录 + 进程内 safeStorage fake，无网络或等待。
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  userData: '',
  available: true,
  backend: 'keychain' as string | undefined,
}));

vi.mock('electron', () => ({
  app: { getPath: () => state.userData },
  safeStorage: {
    isEncryptionAvailable: () => state.available,
    getSelectedStorageBackend: () => state.backend,
    encryptString: (plain: string) => Buffer.from(`enc:${Buffer.from(plain, 'utf8').toString('hex')}`, 'utf8'),
    decryptString: (buf: Buffer) => {
      const str = buf.toString('utf8');
      if (!str.startsWith('enc:')) throw new Error('corrupt');
      return Buffer.from(str.slice(4), 'hex').toString('utf8');
    },
  },
}));

import {
  getPersonalRelaySecret,
  hydratePersonalRelaySecret,
  personalRelaySecretHeaders,
  resetPersonalRelaySecretForTests,
  setPersonalRelaySecret,
} from '../personalRelaySecret';

describe('personalRelaySecret', () => {
  beforeEach(() => {
    state.userData = fs.mkdtempSync(path.join(os.tmpdir(), 'umeda-relay-secret-'));
    state.available = true;
    state.backend = 'keychain';
    resetPersonalRelaySecretForTests();
    vi.unstubAllEnvs();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    resetPersonalRelaySecretForTests();
    fs.rmSync(state.userData, { recursive: true, force: true });
  });

  it('encrypts runtime secret to disk without plaintext and hydrates it back across restarts', () => {
    const saved = setPersonalRelaySecret('my-worker-secret-99');
    expect(saved).toEqual({ ok: true, configured: true });

    const filePath = path.join(state.userData, 'personal-relay-secret.json');
    const rawOnDisk = fs.readFileSync(filePath, 'utf8');
    expect(rawOnDisk).not.toContain('my-worker-secret-99');
    expect(rawOnDisk).toContain('safe-storage:v1:');

    resetPersonalRelaySecretForTests();
    hydratePersonalRelaySecret();
    expect(getPersonalRelaySecret()).toBe('my-worker-secret-99');
    expect(personalRelaySecretHeaders()).toEqual({ 'x-umeda-relay-secret': 'my-worker-secret-99' });

    expect(setPersonalRelaySecret(null)).toEqual({ ok: true, configured: false });
    expect(fs.existsSync(filePath)).toBe(false);
    expect(getPersonalRelaySecret()).toBeNull();
  });

  it('refuses plaintext fallback when OS keychain encryption is unavailable', () => {
    state.available = false;
    expect(setPersonalRelaySecret('should-not-save')).toEqual({
      ok: false,
      error: 'SECURE_STORAGE_UNAVAILABLE',
    });
    expect(fs.existsSync(path.join(state.userData, 'personal-relay-secret.json'))).toBe(false);
  });

  it('falls back to process.env.UMEDA_RELAY_SECRET when no runtime secret is persisted', () => {
    vi.stubEnv('UMEDA_RELAY_SECRET', 'env-fallback-secret');
    expect(getPersonalRelaySecret()).toBe('env-fallback-secret');
    expect(personalRelaySecretHeaders()).toEqual({ 'x-umeda-relay-secret': 'env-fallback-secret' });
  });
});
