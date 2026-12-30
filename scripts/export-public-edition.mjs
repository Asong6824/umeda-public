#!/usr/bin/env node
/**
 * Export a clean, standalone Public Open-Source Edition of Umeda from this
 * personal monorepo, and run a strict privacy/leak audit on the exported tree.
 *
 * Usage:
 *   node scripts/export-public-edition.mjs --out /path/to/umeda-public [--repo Asong6824/umeda-public] [--preserve-git] [--skip-audit]
 *   node scripts/export-public-edition.mjs --audit-only /path/to/umeda-public
 *
 * Design:
 *   - Never modifies the source repository in place.
 *   - Never copies `.git` history (use `--preserve-git` to refresh an existing public checkout in place).
 *   - Swaps single-point `*.public.ts` and `*.example` templates into place.
 *   - Rewrites public GitHub repository URLs (`Asong6824/umeda` -> `--repo`, default `Asong6824/umeda-public`).
 *   - Strips personal-only modules (Personal Blog, Japan Station Stamps, Z-Library,
 *     personal build scripts, internal design/acceptance artifacts).
 *   - Runs a strict zero-leak scan against personal domains, buckets, paths, and handles.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

/** Single-point 1:1 file replacements: [templateSource, targetPath] (relative to export root). */
export const PUBLIC_SWAPS = [
  ['config/endpoint.global.json.example', 'config/endpoint.global.json'],
  ['packages/device-link-relay/wrangler.jsonc.example', 'packages/device-link-relay/wrangler.jsonc'],
  ['packages/maker-shared/src/clientEndpointOrigins.public.ts', 'packages/maker-shared/src/clientEndpointOrigins.ts'],
  ['packages/device-link-relay/cloudflare/personalExtensions.public.ts', 'packages/device-link-relay/cloudflare/personalExtensions.ts'],
  ['apps/desktop/src/main/personalExtensions.public.ts', 'apps/desktop/src/main/personalExtensions.ts'],
  ['apps/desktop/src/preload/personalExtensions.public.ts', 'apps/desktop/src/preload/personalExtensions.ts'],
  ['apps/desktop/src/main/creation-studio/personalExtensions.public.ts', 'apps/desktop/src/main/creation-studio/personalExtensions.ts'],
  ['apps/desktop/src/renderer/features/creation-studio/personalSiteViews.public.ts', 'apps/desktop/src/renderer/features/creation-studio/personalSiteViews.ts'],
  ['apps/desktop/src/renderer/features/kos/personalExtensions.public.ts', 'apps/desktop/src/renderer/features/kos/personalExtensions.ts'],
  ['apps/mobile/src/creation-studio/personalExtensions.public.ts', 'apps/mobile/src/creation-studio/personalExtensions.ts'],
  ['packages/kos-workbench/src/ui/bookFinderExtension.public.ts', 'packages/kos-workbench/src/ui/bookFinderExtension.ts'],
  ['packages/umeda-mcps/src/umeda-helper/personalExtensions.public.ts', 'packages/umeda-mcps/src/umeda-helper/personalExtensions.ts'],
];

/** Directories and files stripped from the Public Open-Source Edition. */
export const PUBLIC_REMOVALS = [
  // Personal Cloudflare Worker routes (Blog + Japan Station Stamps)
  'packages/device-link-relay/cloudflare/blog.ts',
  'packages/device-link-relay/cloudflare/stamps.ts',
  'packages/device-link-relay/cloudflare/__tests__/blog.test.ts',
  'packages/device-link-relay/cloudflare/__tests__/stamps.test.ts',
  // Personal Desktop Creation Studio (Blog + Japan Station Stamps + Volcengine TOS)
  'apps/desktop/src/main/creation-studio/blogCredentials.ts',
  'apps/desktop/src/main/creation-studio/blogExporter.ts',
  'apps/desktop/src/main/creation-studio/blogImporter.ts',
  'apps/desktop/src/main/creation-studio/blogPublisher.ts',
  'apps/desktop/src/main/creation-studio/stampImporter.ts',
  'apps/desktop/src/main/creation-studio/stampPublisher.ts',
  'apps/desktop/src/main/creation-studio/tosUploader.ts',
  'apps/desktop/src/main/creation-studio/__tests__/blogStudioMain.test.ts',
  'apps/desktop/src/renderer/features/creation-studio/BlogSandboxWebview.tsx',
  'apps/desktop/src/renderer/features/creation-studio/CreationBlogEmbedsDialog.tsx',
  'apps/desktop/src/renderer/features/creation-studio/CreationBlogGraphDialog.tsx',
  'apps/desktop/src/renderer/features/creation-studio/CreationBlogSettingsDialog.tsx',
  'apps/desktop/src/renderer/features/creation-studio/CreationBlogView.tsx',
  'apps/desktop/src/renderer/features/creation-studio/CreationStampJourneysDialog.tsx',
  'apps/desktop/src/renderer/features/creation-studio/CreationStampSettingsDialog.tsx',
  'apps/desktop/src/renderer/features/creation-studio/CreationStampsView.tsx',
  'apps/desktop/src/renderer/features/creation-studio/kosWhiteboardSnapshot.ts',
  // Personal Mobile Creation Studio views & blog broker
  'apps/mobile/src/creation-studio/CreationBlogView.tsx',
  'apps/mobile/src/creation-studio/CreationStampsView.tsx',
  'apps/mobile/src/creation-studio/mobileBlogBroker.ts',
  // Z-Library (DMCA/store compliance risk; personal overlay only)
  'apps/desktop/src/main/zlibrary',
  'packages/kos-workbench/src/ui/BookFinder.tsx',
  'packages/kos-workbench/src/__tests__/bookFinder.test.tsx',
  'packages/umeda-mcps/src/umeda-helper/zlibrary.ts',
  'packages/umeda-mcps/src/umeda-helper/creationPersonalTools.ts',
  'packages/opencli-vendor/clis/zlibrary',
  // Personal scripts, internal design/acceptance artifacts, external CI
  'scripts/personal-build.mjs',
  'scripts/personal-build-recovery.mjs',
  'scripts/personal-build-managed.mjs',
  'scripts/__tests__/personal-build.test.mjs',
  'scripts/__tests__/personal-build-recovery.test.mjs',
  'scripts/__tests__/personal-build-managed.test.mjs',
  'docs/umeda-standalone-status.md',
  'docs/dev-rules/zlibrary-integration.md',
  'docs/acceptance',
  '.impeccable',
  'apps/desktop/.impeccable',
  'packages/kos-workbench/.impeccable',
  'prototypes',
  '.github/workflows/pr-code-review.yml',
  'apps/desktop/scripts/fixtures/umeda-creation',
  'apps/desktop/scripts/fixtures/billing-orders',
];

const EXCLUDED_DIRS = new Set([
  '.git',
  'node_modules',
  'dist',
  'out',
  '.expo',
  '.vite',
  '.turbo',
  'coverage',
  'Pods',
]);

const TEXT_EXTENSIONS = new Set([
  '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.json', '.jsonc', '.md', '.mdx',
  '.yml', '.yaml', '.css', '.html', '.txt', '.sh', '.toml', '.xml', '.plist',
  '.swift', '.kt', '.java', '.gradle', '.rb', '.py', '.sql', '.env', '.example',
]);

const PRIVACY_PATTERNS = [
  { id: 'personal-relay-domain', regex: /umeda\.asong\.one/i },
  { id: 'personal-blog-domain', regex: /\basong\.one\b/i },
  { id: 'personal-tos-bucket', regex: /blog-assets-asong/i },
  { id: 'personal-home-path', regex: /\/Users\/asong\b/i },
  { id: 'personal-nickname', regex: /阿松/ },
  { id: 'personal-realname', regex: /\bhanruochong\b/i },
  { id: 'work-email', regex: /@baidu\.com\b/i },
  { id: 'personal-site-repo', regex: /\bpersonalsite\b/i },
  { id: 'legacy-cindy-email', regex: /feedback@cindy\.app/i },
  { id: 'external-org-ci', regex: /krosdai\/\.github/i },
  { id: 'zlibrary-module', regex: /\bzlibrary\b|z-library\./i },
];

/** Files explicitly allowed to mention specific strings (e.g. this exporter itself or defensive exclusion lists). */
const AUDIT_EXCLUSIONS = new Set([
  'scripts/export-public-edition.mjs',
  'pnpm-lock.yaml',
  'THIRD-PARTY-NOTICES.txt',
  'THIRD-PARTY-RESTRICTED.txt',
  'packages/opencli-vendor/umeda/selection.json',
  'packages/umeda-mcps/src/browser/opencli-recipes.test.ts',
]);

function listSourceFiles(rootDir) {
  // Include all git-tracked files plus untracked non-ignored files so local work exports cleanly.
  const out = execFileSync(
    'git',
    ['ls-files', '-z', '--cached', '--others', '--exclude-standard'],
    { cwd: rootDir, maxBuffer: 64 * 1024 * 1024 },
  );
  return out.toString('utf8').split('\0').filter(Boolean);
}

function removePath(targetPath) {
  if (fs.existsSync(targetPath)) {
    fs.rmSync(targetPath, { recursive: true, force: true });
  }
}

function removePublicTemplates(rootDir) {
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (EXCLUDED_DIRS.has(entry.name)) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.name.endsWith('.public.ts') || entry.name.endsWith('.public.tsx')) {
        fs.rmSync(full, { force: true });
      }
    }
  };
  walk(rootDir);
}

function sanitizeJsonConfigs(outDir) {
  // Empty endpoint-manifest-mirrors.json so open-source builds don't point to personal GitHub raw mirror.
  const mirrorsPath = path.join(outDir, 'config/endpoint-manifest-mirrors.json');
  if (fs.existsSync(mirrorsPath)) {
    fs.writeFileSync(mirrorsPath, `${JSON.stringify({ cn: [], global: [] }, null, 2)}\n`);
  }

  // Strip zlibrary entries from opencli-vendor manifest and selection config.
  const manifestPath = path.join(outDir, 'packages/opencli-vendor/cli-manifest.json');
  if (fs.existsSync(manifestPath)) {
    try {
      const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      if (Array.isArray(manifest)) {
        const filtered = manifest.filter((item) => item?.site !== 'zlibrary');
        fs.writeFileSync(manifestPath, `${JSON.stringify(filtered, null, 2)}\n`);
      } else if (manifest && Array.isArray(manifest.commands)) {
        manifest.commands = manifest.commands.filter((item) => item?.site !== 'zlibrary');
        fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
      }
    } catch { /* keep untouched if unexpected shape */ }
  }

  const selectionPath = path.join(outDir, 'packages/opencli-vendor/umeda/selection.json');
  if (fs.existsSync(selectionPath)) {
    try {
      const selection = JSON.parse(fs.readFileSync(selectionPath, 'utf8'));
      if (selection?.excluded && typeof selection.excluded === 'object') {
        delete selection.excluded.zlibrary;
      }
      if (selection?.reasons && typeof selection.reasons === 'object') {
        delete selection.reasons.zlibrary;
      }
      fs.writeFileSync(selectionPath, `${JSON.stringify(selection, null, 2)}\n`);
    } catch { /* ignore */ }
  }

  const upstreamPath = path.join(outDir, 'packages/opencli-vendor/UPSTREAM.json');
  if (fs.existsSync(upstreamPath)) {
    try {
      const upstream = JSON.parse(fs.readFileSync(upstreamPath, 'utf8'));
      if (upstream?.files && typeof upstream.files === 'object') {
        for (const key of Object.keys(upstream.files)) {
          if (key.startsWith('clis/zlibrary/')) delete upstream.files[key];
        }
        fs.writeFileSync(upstreamPath, `${JSON.stringify(upstream, null, 2)}\n`);
      }
    } catch { /* ignore */ }
  }

  // Strip personal Z-Library row from agent-user-parity ledger in public edition.
  const parityPath = path.join(outDir, 'docs/product-rules/agent-user-parity.md');
  if (fs.existsSync(parityPath)) {
    const raw = fs.readFileSync(parityPath, 'utf8');
    const cleaned = raw.split('\n').filter((line) => !/z-?library/i.test(line)).join('\n');
    fs.writeFileSync(parityPath, cleaned);
  }

  // Clean personal:build script entry from root package.json in public edition.
  const rootPkgPath = path.join(outDir, 'package.json');
  if (fs.existsSync(rootPkgPath)) {
    const pkg = JSON.parse(fs.readFileSync(rootPkgPath, 'utf8'));
    if (pkg.scripts) {
      delete pkg.scripts['personal:build'];
      if (typeof pkg.scripts['test:runner'] === 'string') {
        pkg.scripts['test:runner'] = pkg.scripts['test:runner']
          .replace(/\s*scripts\/__tests__\/personal-build[^ ]*\.test\.mjs/g, '')
          .replace(/\s+/g, ' ')
          .trim();
      }
    }
    fs.writeFileSync(rootPkgPath, `${JSON.stringify(pkg, null, 2)}\n`);
  }

  // Remove Git LFS filters for tiny sqlite-vec binaries (<0.9 MB total) in public repo
  // so public clones never hit GitHub Free LFS bandwidth quotas.
  const gitattributesPath = path.join(outDir, '.gitattributes');
  if (fs.existsSync(gitattributesPath)) {
    const attrs = fs.readFileSync(gitattributesPath, 'utf8');
    const cleaned = attrs
      .replace(/^apps\/desktop\/native\/sqlite-vec\/\*\*\/\*\.dylib filter=lfs.*$/m, 'apps/desktop/native/sqlite-vec/**/*.dylib -text')
      .replace(/^apps\/desktop\/native\/sqlite-vec\/\*\*\/\*\.dll filter=lfs.*$/m, 'apps/desktop/native/sqlite-vec/**/*.dll -text')
      .replace(/^apps\/desktop\/native\/sqlite-vec\/\*\*\/\*\.so filter=lfs.*$/m, 'apps/desktop/native/sqlite-vec/**/*.so -text');
    fs.writeFileSync(gitattributesPath, cleaned);
  }
}

export function auditPublicTree(rootDir) {
  const findings = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (EXCLUDED_DIRS.has(entry.name)) continue;
      const full = path.join(dir, entry.name);
      const rel = path.relative(rootDir, full).replace(/\\/g, '/');
      if (entry.isDirectory()) {
        walk(full);
        continue;
      }
      if (AUDIT_EXCLUSIONS.has(rel)) continue;
      const ext = path.extname(entry.name).toLowerCase();
      if (!TEXT_EXTENSIONS.has(ext) && entry.name !== 'NOTICE' && entry.name !== 'CODEOWNERS') continue;
      const stat = fs.statSync(full);
      if (stat.size > 5 * 1024 * 1024) continue;
      const content = fs.readFileSync(full, 'utf8');
      const lines = content.split(/\r?\n/);
      for (let i = 0; i < lines.length; i += 1) {
        const line = lines[i];
        for (const pattern of PRIVACY_PATTERNS) {
          if (pattern.regex.test(line)) {
            findings.push({
              file: rel,
              line: i + 1,
              rule: pattern.id,
              snippet: line.trim().slice(0, 140),
            });
          }
        }
      }
    }
  };
  walk(rootDir);
  return findings;
}

const DEFAULT_PUBLIC_REPO = 'Asong6824/umeda-public';

const REPO_URL_REWRITE_FILES = [
  'package.json',
  'README.md',
  'README.zh-CN.md',
  'SECURITY.md',
  'SECURITY.en.md',
  'CODE_OF_CONDUCT.md',
  'CODE_OF_CONDUCT.en.md',
  'SUPPORT.md',
  'SUPPORT.en.md',
  'docs/agent-deploy-guide.md',
  'docs/agent-deploy-guide.zh-CN.md',
  'docs/mobile-guide.md',
  'docs/mobile-guide.zh-CN.md',
  'packages/device-link-relay/README.md',
  'packages/device-link-relay/README.zh-CN.md',
  'apps/desktop/forge.config.ts',
  'apps/desktop/src/renderer/components/settings/RelayServicePanel.tsx',
  'scripts/generate-third-party-notices.mjs',
];

const PUBLIC_AGENTS_BANNER = `<!-- Public Open-Source Edition Deployment Routing -->
> **Deploying Umeda with an AI Coding Agent?**
> If the user asks you to install, run, build, or deploy Umeda (Desktop, Cloudflare Worker Relay, Mobile iOS/Android, AI Agent engines, or Google Drive storage), read **[docs/agent-deploy-guide.md](docs/agent-deploy-guide.md)** (English) or **[docs/agent-deploy-guide.zh-CN.md](docs/agent-deploy-guide.zh-CN.md)** (简体中文) first.
> - Launch Desktop from source in Local-First Mode with \`pnpm dev:desktop:remote\` (not \`pnpm dev:desktop\`).
> - Never commit \`UMEDA_RELAY_SECRET\`, Google OAuth JSON, or API keys, and never enable \`UMEDA_ALLOW_UNAUTHENTICATED_RELAY="1"\` on a deployed Cloudflare Worker.

---

`;

function injectPublicAgentsBanner(outDir) {
  const agentsPath = path.join(outDir, 'AGENTS.md');
  if (!fs.existsSync(agentsPath)) return;
  const raw = fs.readFileSync(agentsPath, 'utf8');
  if (raw.startsWith('<!-- Public Open-Source Edition Deployment Routing -->')) return;
  fs.writeFileSync(agentsPath, `${PUBLIC_AGENTS_BANNER}${raw}`);
}

const FORBIDDEN_GIT_EMAIL_PATTERNS = [
  /@baidu\.com$/i,
  /hanruochong/i,
];

function checkPublicGitIdentity(outDir) {
  const gitDir = path.join(outDir, '.git');
  if (!fs.existsSync(gitDir)) return;
  const readLocal = (key) => {
    try {
      return execFileSync('git', ['config', '--local', '--get', key], {
        cwd: outDir,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      }).trim();
    } catch {
      return '';
    }
  };
  const localName = readLocal('user.name');
  const localEmail = readLocal('user.email');
  if (!localName || !localEmail) {
    throw new Error(
      `[export-public-edition] Refusing to continue: ${outDir} has a .git directory without explicit repo-local user.name / user.email. ` +
      'Run `git -C <out> config --local user.name "<public-handle>"` and `git -C <out> config --local user.email "<public-email>"` first so commits never fall back to a global work email.',
    );
  }
  for (const pattern of FORBIDDEN_GIT_EMAIL_PATTERNS) {
    if (pattern.test(localName) || pattern.test(localEmail)) {
      throw new Error(
        `[export-public-edition] Refusing to continue: repo-local git identity in ${outDir} (${localName} <${localEmail}>) matches a private/work pattern (${pattern}).`,
      );
    }
  }
}

function rewritePublicRepoUrls(outDir, publicRepo) {
  if (!publicRepo || publicRepo === 'Asong6824/umeda') return;
  const targets = [...REPO_URL_REWRITE_FILES];
  const localesDir = path.join(outDir, 'apps/desktop/src/renderer/i18n/locales');
  if (fs.existsSync(localesDir)) {
    for (const loc of fs.readdirSync(localesDir)) {
      const rel = `apps/desktop/src/renderer/i18n/locales/${loc}/common.json`;
      if (fs.existsSync(path.join(outDir, rel))) targets.push(rel);
    }
  }
  const repoPattern = /github\.com\/Asong6824\/umeda(?![-A-Za-z0-9_])/g;
  const cloneDirPattern = /\bcd umeda\b/g;
  const repoDirName = publicRepo.split('/').pop() || 'umeda-public';
  for (const rel of targets) {
    const full = path.join(outDir, rel);
    if (!fs.existsSync(full)) continue;
    const raw = fs.readFileSync(full, 'utf8');
    let next = raw.replace(repoPattern, `github.com/${publicRepo}`);
    if (rel === 'README.md' || rel === 'README.zh-CN.md') {
      next = next.replace(cloneDirPattern, `cd ${repoDirName}`);
    }
    if (next !== raw) fs.writeFileSync(full, next);
  }
}

export function exportPublicEdition(sourceRoot, outDir, options = {}) {
  const { preserveGit = false, publicRepo = DEFAULT_PUBLIC_REPO } = options;
  if (path.resolve(outDir) === path.resolve(sourceRoot)) {
    throw new Error('Refusing to overwrite the source repository; choose a separate --out directory.');
  }
  if (preserveGit && fs.existsSync(outDir)) {
    for (const entry of fs.readdirSync(outDir)) {
      if (entry === '.git') continue;
      fs.rmSync(path.join(outDir, entry), { recursive: true, force: true });
    }
  } else {
    fs.rmSync(outDir, { recursive: true, force: true });
    fs.mkdirSync(outDir, { recursive: true });
  }

  const files = listSourceFiles(sourceRoot);
  for (const rel of files) {
    const src = path.join(sourceRoot, rel);
    if (!fs.existsSync(src)) continue;
    const stat = fs.lstatSync(src);
    if (stat.isDirectory()) continue;
    const dest = path.join(outDir, rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    if (stat.isSymbolicLink()) {
      fs.symlinkSync(fs.readlinkSync(src), dest);
    } else {
      fs.copyFileSync(src, dest);
    }
  }

  for (const [templateRel, targetRel] of PUBLIC_SWAPS) {
    const src = path.join(outDir, templateRel);
    const dest = path.join(outDir, targetRel);
    if (!fs.existsSync(src)) {
      throw new Error(`Missing public swap template: ${templateRel}`);
    }
    fs.copyFileSync(src, dest);
  }

  for (const rel of PUBLIC_REMOVALS) {
    removePath(path.join(outDir, rel));
  }

  removePublicTemplates(outDir);
  sanitizeJsonConfigs(outDir);
  rewritePublicRepoUrls(outDir, publicRepo);
  injectPublicAgentsBanner(outDir);
  if (preserveGit) checkPublicGitIdentity(outDir);

  // Rebuild packages/kos-workbench/generated/mobile.ts in the exported tree so the
  // embedded Mobile WebView bundle contains zero personal BookFinder code.
  const kosDir = path.join(outDir, 'packages/kos-workbench');
  const srcNodeModules = path.join(sourceRoot, 'node_modules');
  const srcKosNodeModules = path.join(sourceRoot, 'packages/kos-workbench/node_modules');
  const tmpRootModules = path.join(outDir, 'node_modules');
  const tmpKosModules = path.join(kosDir, 'node_modules');
  if (fs.existsSync(path.join(kosDir, 'build.mjs')) && fs.existsSync(srcNodeModules)) {
    try {
      fs.symlinkSync(srcNodeModules, tmpRootModules, 'dir');
      if (fs.existsSync(srcKosNodeModules)) fs.symlinkSync(srcKosNodeModules, tmpKosModules, 'dir');
      execFileSync(process.execPath, ['build.mjs'], { cwd: kosDir, stdio: 'pipe' });
    } finally {
      fs.rmSync(tmpKosModules, { force: true });
      fs.rmSync(tmpRootModules, { force: true });
      fs.rmSync(path.join(kosDir, 'dist'), { recursive: true, force: true });
    }
  }
}

function parseArgs(argv) {
  const args = { out: '', auditOnly: '', skipAudit: false, preserveGit: false, repo: DEFAULT_PUBLIC_REPO };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '--out' && argv[i + 1]) {
      args.out = path.resolve(argv[++i]);
    } else if (token === '--audit-only' && argv[i + 1]) {
      args.auditOnly = path.resolve(argv[++i]);
    } else if (token === '--repo' && argv[i + 1]) {
      args.repo = argv[++i].trim();
    } else if (token === '--preserve-git') {
      args.preserveGit = true;
    } else if (token === '--skip-audit') {
      args.skipAudit = true;
    }
  }
  return args;
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const args = parseArgs(process.argv.slice(2));
  if (args.auditOnly) {
    checkPublicGitIdentity(args.auditOnly);
    const findings = auditPublicTree(args.auditOnly);
    if (findings.length > 0) {
      console.error(`[export-public-edition] Audit failed with ${findings.length} finding(s):`);
      for (const f of findings.slice(0, 80)) {
        console.error(`  - ${f.file}:${f.line} [${f.rule}] ${f.snippet}`);
      }
      if (findings.length > 80) console.error(`  ... and ${findings.length - 80} more`);
      process.exit(1);
    }
    console.log(`[export-public-edition] Audit passed (0 findings) in ${args.auditOnly}`);
    process.exit(0);
  }
  if (!args.out) {
    console.error('Usage: node scripts/export-public-edition.mjs --out <dir> [--repo <owner/repo>] [--preserve-git] [--skip-audit]');
    console.error('       node scripts/export-public-edition.mjs --audit-only <dir>');
    process.exit(2);
  }
  exportPublicEdition(REPO_ROOT, args.out, {
    preserveGit: args.preserveGit,
    publicRepo: args.repo,
  });
  console.log(`[export-public-edition] Exported clean public tree to ${args.out}`);
  if (!args.skipAudit) {
    const findings = auditPublicTree(args.out);
    if (findings.length > 0) {
      console.error(`[export-public-edition] Audit found ${findings.length} item(s) to clean:`);
      for (const f of findings.slice(0, 80)) {
        console.error(`  - ${f.file}:${f.line} [${f.rule}] ${f.snippet}`);
      }
      if (findings.length > 80) console.error(`  ... and ${findings.length - 80} more`);
      process.exit(1);
    }
    console.log('[export-public-edition] Privacy & leak audit passed (0 findings).');
  }
}
