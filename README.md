<p align="right">
  <strong>English</strong> · <a href="README.zh-CN.md">简体中文</a>
</p>

# Umeda

**Umeda** is an open-source, **local-first** AI personal workstation for **macOS, Windows, Linux, iOS, and Android** — combining a multi-engine AI Agent runner, a card-and-whiteboard Knowledge OS (KOS) & Bookshelf, Work Management (goals, projects, tasks, and activity), and a Creation Studio (works, templates, performance analytics, assets, and Google Drive integration).

Umeda works completely offline on a single machine with **zero accounts and zero mandatory cloud services**. When you want multi-device sync or remote control from your phone, deploy your own **Cloudflare Worker relay** in 5 minutes and pair via QR code.

> **Upstream attribution**: Umeda is an independent derivative work built on [Cindy](https://github.com/makecindy/cindy) (Apache-2.0, originally created by XD Inc.). See [NOTICE](NOTICE) and [LICENSE](LICENSE).

---

## Local-First vs. Self-Hosted Relay

| Capability | Local-Only (Out of the Box) | + Self-Hosted Cloudflare Relay |
| --- | --- | --- |
| AI Agent Tasks (Claude Code / Codex / Pi / BYOK API) | Full | Full + remote control from phone |
| KOS Knowledge Base (Cards, Whiteboards, Graph, PDF/EPUB Bookshelf) | Full (local SQLite + disk mirror) | Full + real-time multi-device CloudVault sync |
| Work Management (Goals, Projects, Tasks, Records) | Full (local SQLite) | Full + cross-device sync |
| Creation Studio (Works, Templates, Analytics, Assets, Google Drive) | Full (local SQLite + BYO Google Drive) | Full + cross-device sync |
| Device Link (Control Desktop from Mobile / iPad) | Single machine | End-to-end relay over your own Worker |
| Mandatory cloud account / vendor lock-in | None | None (your Cloudflare account only) |

---

## Deploy with an AI Agent (Fastest)

Clone this repository, open it in **Claude Code, Codex, Cursor, Antigravity, or Cindy**, and paste:

> Read `docs/agent-deploy-guide.md` and help me set up Umeda step by step. First ask me which parts I want (Desktop local-only, Cloudflare Worker multi-device relay, Mobile iOS/Android build, AI agent engines/API keys, or Google Drive storage), then run all local commands, verify each step, and pause cleanly whenever I need to complete a browser login or UI action.

Full agent runbook: [docs/agent-deploy-guide.md](docs/agent-deploy-guide.md).

---

## Quickstart (Desktop)

### Option 1: Download Prebuilt Installers
Grab the latest installer from [GitHub Releases](https://github.com/Asong6824/umeda-public/releases):
- **macOS**: `.dmg` (Apple Silicon `arm64` & Intel `x64`)
- **Windows**: `Setup.exe` (NSIS `x64`)
- **Linux**: `.deb` (`x64`)

### Option 2: Run from Source

**Prerequisites**: Node.js **22.12+**, pnpm **10.7+** (`corepack enable`).

```bash
git clone https://github.com/Asong6824/umeda-public.git
cd umeda-public
pnpm install
pnpm dev:desktop:remote
```

`pnpm dev:desktop:remote` loads `config/endpoint.global.json` (all empty URLs in the open-source edition) and boots straight into **Local-First Mode** — no login screen, no cloud endpoint required, and no mandatory Agent CLI pre-installed. *(Linux Ubuntu 23.10+ sandbox note: see [docs/agent-deploy-guide.md](docs/agent-deploy-guide.md#linux-ubuntu-2310-electron-sandbox-fix).)*

---

## Optional Setup Guides

- **AI Agent End-to-End Deployment Runbook**: [docs/agent-deploy-guide.md](docs/agent-deploy-guide.md)
- **Multi-Device Sync & Remote Control (Cloudflare Worker — 5 min)**: [packages/device-link-relay/README.md](packages/device-link-relay/README.md)
- **Mobile App (iOS / iPadOS / Android self-build & QR pairing)**: [docs/mobile-guide.md](docs/mobile-guide.md)
- **AI Agent Engines (Claude Code, Codex, Pi, custom API keys)**: [docs/agent-engines.md](docs/agent-engines.md)
- **Google Drive Asset Storage (BYO OAuth JSON)**: [docs/google-drive-setup.md](docs/google-drive-setup.md)

---

## Building Desktop Packages Locally

> **OS prerequisites**: macOS needs Xcode Command Line Tools; Windows needs the Rust toolchain (`cargo` for the updater); Linux needs `dpkg fakeroot rpm libarchive-tools`.

```bash
pnpm install
pnpm install:ripgrep

# macOS (.dmg)
pnpm run release:package -- --platform darwin --arch arm64 --region global --no-sign --skip-smoke

# Windows (NSIS Setup.exe)
pnpm run release:package -- --platform win32 --arch x64 --region global --no-sign --skip-smoke

# Linux (.deb)
pnpm run release:package -- --platform linux --arch x64 --region global --no-sign --skip-smoke
```

---

## Repository Layout

| Path | Responsibility |
| --- | --- |
| `apps/desktop` | Electron + React + Vite desktop application |
| `apps/mobile` | React Native / Expo iOS & Android companion app |
| `packages/maker-core` | Multi-agent orchestration, prompts, tools, translators |
| `packages/maker-shared` | Shared SQLite stores & sync engines (Work, Creation, Protocols) |
| `packages/kos-workbench` | Knowledge OS (cards, whiteboards, graph, PDF/EPUB reader & bookshelf) |
| `packages/device-link` | Device-link & CloudVault client protocol |
| `packages/device-link-relay` | Self-hosted Cloudflare Worker (Durable Objects + R2) & Node relay |
| `packages/umeda-mcps` | Built-in MCP servers (KOS, Bookshelf, Work, Creation, Storage, Browser, SSH) |

---

## Security, Contributing & License

- **Security**: Never commit `UMEDA_RELAY_SECRET`, OAuth secrets, or private user data. See [SECURITY.en.md](SECURITY.en.md).
- **Contributing**: See [CONTRIBUTING.en.md](CONTRIBUTING.en.md) and [CODE_OF_CONDUCT.en.md](CODE_OF_CONDUCT.en.md).
- **License**: [Apache License 2.0](LICENSE) · [NOTICE](NOTICE).
