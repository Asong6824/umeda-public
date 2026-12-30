<p align="right">
  <a href="README.md">English</a> · <strong>简体中文</strong>
</p>

# Umeda

**Umeda** 是一款开源、**本地优先（Local-First）** 的跨平台 AI 个人工作台，覆盖 **macOS、Windows、Linux、iOS 与 Android** —— 集成了多引擎 AI Agent 执行器、卡片与白板知识库（KOS）与书架、工作管理（目标 / 项目 / 待办 / 活动记录）以及通用创作工坊（作品 / 模板 / 数据复盘 / 素材库 / Google Drive 云存储）。

Umeda **开箱即用、零账号门槛、无强制云端依赖**：所有核心模块单机本地直接运行。需要多端同步或手机远程控制电脑时，5 分钟即可将中转服务部署到你自己的 **Cloudflare Worker**，桌面端生成二维码供手机一键扫码配对。

> **上游致谢**：Umeda 是基于开源项目 [Cindy](https://github.com/makecindy/cindy)（Apache-2.0，由 XD Inc. 创建）演进而来的独立衍生作品。完整许可与声明见 [NOTICE](NOTICE) 与 [LICENSE](LICENSE)。

---

## 仅本地模式 vs. 自建 Cloudflare 中转

| 功能模块 | 仅本地模式（开箱即用） | + 自建 Cloudflare Worker 中转 |
| --- | --- | --- |
| AI Agent 任务（Claude Code / Codex / Pi / 自配 API Key） | 完整可用 | 完整可用 + 手机端远程操控桌面 |
| KOS 知识库（原子卡、白板、双链图谱、PDF/EPUB 书架） | 完整可用（本地 SQLite + 磁盘镜像） | 完整可用 + 多端 CloudVault 实时同步 |
| 工作管理（目标、项目、待办、进展记录） | 完整可用（本地 SQLite） | 完整可用 + 多端增量同步 |
| 创作工坊（作品、模板、数据复盘、素材、Google Drive） | 完整可用（本地 SQLite + 自配 Google Drive） | 完整可用 + 多端同步 |
| 跨设备互联（手机 / iPad 控制桌面） | 单机运行 | 经你自己的 Cloudflare Worker 私有中转 |
| 强制账号或厂商绑定 | 无 | 无（数据全部留在你自己的设备与 Cloudflare） |

---

## 借助 AI Agent 一键部署（最快）

克隆仓库后，用 **Claude Code、Codex、Cursor、Antigravity 或 Cindy** 打开目录，直接发送：

> 请先阅读 `docs/agent-deploy-guide.zh-CN.md`，按步骤帮我部署 Umeda。先向我确认需要部署哪些部分（仅桌面本地模式、Cloudflare Worker 多端中转、移动端 iOS/Android 自编译、AI 引擎/API Key、Google Drive 云盘存储），然后执行可自动完成的命令并逐步验收；遇到需要浏览器登录或界面操作的步骤时停下来给我明确指引。

完整 Agent 部署手册：[docs/agent-deploy-guide.zh-CN.md](docs/agent-deploy-guide.zh-CN.md)。

---

## 快速上手（桌面端）

### 方式一：直接下载预编译安装包
前往 [GitHub Releases](https://github.com/Asong6824/umeda-public/releases) 下载对应平台安装包：
- **macOS**：`.dmg`（Apple Silicon `arm64` / Intel `x64`）
- **Windows**：`Setup.exe`（NSIS `x64`）
- **Linux**：`.deb`（`x64`）

### 方式二：源码运行

**环境要求**：Node.js **22.12+**、pnpm **10.7+**（`corepack enable`）。

```bash
git clone https://github.com/Asong6824/umeda-public.git
cd umeda-public
pnpm install
pnpm dev:desktop:remote
```

`pnpm dev:desktop:remote` 会读取开源版默认全空的 `config/endpoint.global.json`，直接进入**纯本地优先模式**——无需登录、无需配置远端服务，也不会因未安装 Claude Code / Codex CLI 而阻塞启动。*（Ubuntu 23.10+ 若遇 sandbox 权限提示，见 [docs/agent-deploy-guide.zh-CN.md](docs/agent-deploy-guide.zh-CN.md)。）*

---

## 进阶配置指南

- **借助 AI Agent 完成全流程部署**：[docs/agent-deploy-guide.zh-CN.md](docs/agent-deploy-guide.zh-CN.md)
- **5 分钟部署自己的 Cloudflare 中转（多端同步与远控）**：[packages/device-link-relay/README.zh-CN.md](packages/device-link-relay/README.zh-CN.md)
- **移动端自编译与扫码配对（iOS / iPadOS / Android）**：[docs/mobile-guide.zh-CN.md](docs/mobile-guide.zh-CN.md)
- **接入 AI Agent 引擎与自定义 API Key**：[docs/agent-engines.zh-CN.md](docs/agent-engines.zh-CN.md)
- **接入 Google Drive 大文件存储（自配 OAuth JSON）**：[docs/google-drive-setup.zh-CN.md](docs/google-drive-setup.zh-CN.md)

---

## 本地打包桌面端安装包

> **各平台前置工具**：macOS 需 Xcode Command Line Tools；Windows 需 Rust 工具链（`cargo`，用于编译更新器）；Linux 需 `dpkg fakeroot rpm libarchive-tools`。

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

## 仓库目录结构

| 目录 | 职责 |
| --- | --- |
| `apps/desktop` | Electron + React + Vite 桌面客户端 |
| `apps/mobile` | React Native / Expo 移动端（iOS / Android）伴侣客户端 |
| `packages/maker-core` | 多 Agent 编排、提示词、工具与适配器 |
| `packages/maker-shared` | 跨端共享的 SQLite 存储与同步引擎（工作管理、创作工坊、协议） |
| `packages/kos-workbench` | KOS 知识工作台（卡片、白板、图谱、PDF/EPUB 阅读器与书架） |
| `packages/device-link` | 设备互联与 CloudVault 同步客户端 |
| `packages/device-link-relay` | 自托管 Cloudflare Worker（Durable Objects + R2）与 Node 中转服务 |
| `packages/umeda-mcps` | 内置 MCP 服务（KOS、书架、工作管理、创作工坊、云存储、浏览器、SSH） |

---

## 安全、贡献与许可证

- **安全规范**：切勿提交 `UMEDA_RELAY_SECRET`、OAuth 密钥或真实个人数据。详见 [SECURITY.md](SECURITY.md)。
- **参与贡献**：见 [CONTRIBUTING.md](CONTRIBUTING.md) 与 [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)。
- **开源协议**：[Apache License 2.0](LICENSE) · [NOTICE](NOTICE)。
