/**
 * Umeda does not download proprietary Agent CLIs: Claude Code, Codex, and Pi
 * use locally installed binaries when present and degrade gracefully when absent.
 *
 * Discovery order (same for dev and packaged builds):
 *   1. Explicit environment override (`UMEDA_CLAUDE_PATH` / `UMEDA_CODEX_PATH` /
 *      `CINDY_DEV_CODEX_PACKAGE` / `UMEDA_PI_PATH`);
 *   2. Common platform install locations (Homebrew, npm global, Volta, mise, Scoop,
 *      ChatGPT Desktop codex-cli, official installers);
 *   3. `PATH` directories (deduplicated fallback for nvm/fnm/Nix/custom prefixes);
 *   4. Previously verified local copies under `userData/<installSubdir>/<version>/`.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AGENT_BINARY_LAYOUT, type AgentBinaryKind } from './binaryStatus.js';
import { findLocalCodexBinary, localCodexPackageCandidates } from './dev-fallback.js';

export const NOT_INSTALLED_ERROR = 'not_installed';

function isExecutable(candidate: string): boolean {
  try {
    const stat = fs.statSync(candidate);
    if (!stat.isFile()) return false;
    fs.accessSync(candidate, fs.constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

function appendPathCandidates(
  candidates: string[],
  names: readonly string[],
  env: NodeJS.ProcessEnv,
  platform: NodeJS.Platform,
): void {
  const pathRaw = env.PATH ?? env.Path ?? '';
  if (!pathRaw) return;
  const sep = platform === 'win32' ? ';' : ':';
  for (const dir of pathRaw.split(sep)) {
    const trimmed = dir.trim();
    if (!trimmed) continue;
    for (const fileName of names) {
      candidates.push(path.join(trimmed, fileName));
    }
  }
}

/** Discover locally installed CLI candidates across macOS, Windows, and Linux. */
export function localRuntimeCandidates(
  kind: AgentBinaryKind,
  env: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform,
  home: string = os.homedir(),
  systemDirs: readonly string[] = ['/opt/homebrew/bin', '/usr/local/bin'],
): string[] {
  const name = kind === 'claude-code' ? 'claude' : kind === 'codex' ? 'codex' : 'pi';
  const override = kind === 'claude-code'
    ? env.UMEDA_CLAUDE_PATH
    : kind === 'codex'
      ? env.UMEDA_CODEX_PATH
      : env.UMEDA_PI_PATH;
  const raw: string[] = override ? [path.resolve(override)] : [];

  if (platform === 'win32') {
    const appData = env.APPDATA ?? path.join(home, 'AppData', 'Roaming');
    const localAppData = env.LOCALAPPDATA ?? path.join(home, 'AppData', 'Local');
    const names = [`${name}.exe`, `${name}.cmd`];
    raw.push(
      path.join(home, '.local', 'bin', `${name}.exe`),
      path.join(appData, 'npm', `${name}.cmd`),
      path.join(appData, 'npm', `${name}.exe`),
      path.join(home, '.volta', 'bin', `${name}.exe`),
      path.join(home, 'scoop', 'shims', `${name}.exe`),
      path.join(home, 'scoop', 'shims', `${name}.cmd`),
      path.join(localAppData, 'Programs', name, `${name}.exe`),
    );
    appendPathCandidates(raw, names, env, platform);
  } else {
    raw.push(
      path.join(home, '.local', 'bin', name),
      ...(kind === 'claude-code' ? [path.join(home, '.claude', 'local', 'claude')] : []),
      ...systemDirs.map((dir) => path.join(dir, name)),
      path.join(home, '.npm-global', 'bin', name),
      path.join(home, '.volta', 'bin', name),
      path.join(home, '.local', 'share', 'mise', 'shims', name),
      path.join(home, '.asdf', 'shims', name),
    );
    appendPathCandidates(raw, [name], env, platform);
  }

  const seen = new Set<string>();
  const deduped: string[] = [];
  for (const candidate of raw) {
    if (seen.has(candidate)) continue;
    seen.add(candidate);
    deduped.push(candidate);
  }
  return deduped;
}

/** 之前由旧版下载并校验过的副本（只读复用，不再更新）。 */
export function findVerifiedInstall(kind: AgentBinaryKind, userDataDir: string): string | null {
  const layout = AGENT_BINARY_LAYOUT[kind];
  const root = path.join(userDataDir, layout.installSubdir);
  let versions: string[];
  try {
    versions = fs.readdirSync(root, { withFileTypes: true })
      .filter(entry => entry.isDirectory() && fs.existsSync(path.join(root, entry.name, '.verified')))
      .map(entry => entry.name)
      .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
  } catch {
    return null;
  }
  for (const version of versions) {
    const binary = path.join(root, version, layout.binaryName);
    if (isExecutable(binary)) return binary;
  }
  return null;
}

export function findLocalRuntime(
  kind: AgentBinaryKind,
  userDataDir: string,
  options: { env?: NodeJS.ProcessEnv; platform?: NodeJS.Platform; home?: string; systemDirs?: readonly string[] } = {},
): string | null {
  const installed = kind === 'codex'
    ? (
        findLocalCodexBinary(localCodexPackageCandidates(options.env, options.platform, options.home))
        ?? localRuntimeCandidates('codex', options.env, options.platform, options.home, options.systemDirs).find(isExecutable)
        ?? null
      )
    : localRuntimeCandidates(kind, options.env, options.platform, options.home, options.systemDirs)
      .find(isExecutable) ?? null;
  return installed ?? findVerifiedInstall(kind, userDataDir);
}
