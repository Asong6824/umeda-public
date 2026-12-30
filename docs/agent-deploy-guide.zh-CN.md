<p align="right">
  <a href="agent-deploy-guide.md">English</a> · <strong>简体中文</strong>
</p>

# 借助 AI Agent 部署 Umeda 完整指南

本手册面向 **AI Coding Agent**（Claude Code、Codex、Cursor、Antigravity、Cindy 等），用于协助用户从零完成 **Umeda** 的安装、配置与部署。所有命令均确定可执行、附带验收探测与预期输出，并明确划分哪些交互式浏览器/界面步骤需要交由用户完成。

---

## 给用户的一键提示词

克隆本仓库后，用你的 AI Coding Agent 打开目录，直接发送：

> 请先阅读 `docs/agent-deploy-guide.zh-CN.md`，按步骤帮我部署 Umeda。先向我确认需要部署哪些部分（仅桌面本地模式、Cloudflare Worker 多端中转、移动端 iOS/Android 自编译、AI 引擎/API Key、Google Drive 云盘存储），然后执行可自动完成的命令并逐步验收；遇到需要浏览器登录或界面操作的步骤时停下来给我明确指引。

---

## 0. AI Agent 必须遵守的安全与协作规则

1. **严禁泄露或提交密钥**：绝不把 `UMEDA_RELAY_SECRET`、Google OAuth `client_secret_*.json`、API Key 或令牌写入 Git 跟踪文件、提交历史或仓内 `.env`。
2. **中转必须 Fail-Closed**：绝不在公网 Cloudflare Worker 上设置 `UMEDA_ALLOW_UNAUTHENTICATED_RELAY="1"`。所有 `UMEDA_AUTH_MODE="none"` 的公网 Worker **必须**通过 `wrangler secret put` 配置 `UMEDA_RELAY_SECRET`。
3. **不尝试绕过交互登录**：不自动化操作或绕过 OAuth 授权页、验证码、Cloudflare 控制台登录、Google Cloud 控制台登录或 Apple ID 签名。遇到这类步骤时明确暂停，告知用户精确的点击路径，待用户确认后继续。
4. **每步先验收再推进**：使用下方给出的精确命令校验结果，不凭猜测宣布成功。
5. **先确认范围**：动手前先确认用户只需要哪些模块：
   - **路线 A**：桌面端（本地优先——直接下载安装包，或源码运行/打包）
   - **路线 B**：自建 Cloudflare Worker 中转（多端同步 KOS / 工作管理 / 创作工坊 + 手机远控）
   - **路线 C**：移动端自编译（Android APK 或 iOS/iPadOS Xcode 真机安装）
   - **路线 D**：AI Agent 引擎与自配 API Key（BYOK）
   - **路线 E**：创作工坊 Google Drive 大文件存储

---

## 1. 环境预检

先检查本机基础环境：

```bash
node --version          # 要求：>= 22.12
pnpm --version          # 要求：>= 10.7（缺失时可运行 corepack enable）
uname -sm               # 系统与芯片架构
```

- 若缺少 `pnpm` 或版本 `< 10.7`，征得用户同意后执行 `corepack enable && corepack prepare pnpm@10.33.2 --activate`。
- **仅部署中转的轻量捷径**：如果用户已下载预编译桌面安装包、**只想部署路线 B（Cloudflare Worker 中转）**，可直接跳到路线 B 使用过滤安装命令，无需下载 Electron 和桌面运行时。

---

## 2. 路线 A — 桌面端（仅本地模式，开箱即用）

### 方式 A1：直接下载预编译安装包（最省事，推荐）
引导用户前往 [GitHub Releases](https://github.com/Asong6824/umeda-public/releases) 下载对应平台安装包：
- **macOS**：`.dmg`（Apple Silicon `arm64` / Intel `x64`）
- **Windows**：`Setup.exe`（`x64`）
- **Linux**：`.deb`（`x64`）

### 方式 A2：源码运行桌面端（本地优先模式）

```bash
pnpm install
pnpm dev:desktop:remote
```

> **Agent 特别注意**：请使用 **`pnpm dev:desktop:remote`**，**不要**使用 `pnpm dev:desktop`。
> - `pnpm dev:desktop:remote` 读取 `config/endpoint.global.json`（开源版内全部为空串 `""`），直接以**纯本地优先模式**启动，不依赖任何后端。
> - `pnpm dev:desktop` 会生成指向旧版本地后端（`localhost:3344` / `localhost:3335`）的 `config/endpoint.local.json`，独立部署环境下并不存在这些本地端口。

#### Linux（Ubuntu 23.10+）Electron Sandbox 权限修复
若 Electron 报 `The SUID sandbox helper binary was found, but is not configured correctly`，执行以下修复（**不要**用 `--no-sandbox` 绕过）：

```bash
cd node_modules/electron/dist
cp chrome-sandbox chrome-sandbox.tmp && mv -f chrome-sandbox.tmp chrome-sandbox
sudo chown root:root chrome-sandbox
sudo chmod 4755 chrome-sandbox
```

### 方式 A3：本机打包桌面安装包

各平台额外前置依赖：
- **macOS**：Xcode Command Line Tools（`xcode-select --install`）
- **Windows**：Rust 工具链（[rustup.rs](https://rustup.rs/) 提供 `cargo`，用于编译更新器）
- **Linux**：`sudo apt-get install -y dpkg fakeroot rpm libarchive-tools`

```bash
pnpm install
pnpm install:ripgrep
# <platform> 填 darwin | win32 | linux；<arch> 填 arm64 | x64
pnpm run release:package -- --platform <platform> --arch <arch> --region global --no-sign --skip-smoke
```

预期产物位置：`release/artifacts/global/unversioned/<platform>-<arch>/`。

---

## 3. 路线 B — 自建 Cloudflare Worker 中转（约 5 分钟）

完整文档见 [packages/device-link-relay/README.zh-CN.md](../packages/device-link-relay/README.zh-CN.md)。

### 步骤 B1：安装中转所需依赖
- 如果已在仓库根目录运行过完整 `pnpm install`，跳过此步。
- 如果用户**仅部署中转**（跳过 Electron 与桌面二进制下载）：
  ```bash
  ELECTRON_SKIP_BINARY_DOWNLOAD=1 XDT_SKIP_AGENT_BIN_INSTALL=1 pnpm install --filter @umeda/device-link-relay...
  ```

### 步骤 B2：修改 `packages/device-link-relay/wrangler.jsonc`
- 公仓已预置 `packages/device-link-relay/wrangler.jsonc`（若文件缺失，再从 `wrangler.jsonc.example` 复制一份）。
- 询问用户希望使用的唯一 Worker 名称（如 `umeda-relay-<alias>`）与 R2 存储桶名（如 `umeda-vault-<alias>`），修改 `wrangler.jsonc` 中的 `"name"` 与 `"r2_buckets"[0]."bucket_name"`。
- 先做本地构建干跑校验：
  ```bash
  pnpm --filter @umeda/device-link-relay exec wrangler deploy --dry-run
  ```
  预期结果：退出码为 `0`，并输出 `UMEDA_RELAY`、`UMEDA_WORK`、`UMEDA_VAULT`、`UMEDA_AUTH_MODE ("none")` 四个绑定。

### 步骤 B3：Cloudflare 登录与开通 R2（交由用户操作浏览器）
1. 先检查登录态：`pnpm --filter @umeda/device-link-relay exec wrangler whoami`。
2. 未登录时运行 `pnpm --filter @umeda/device-link-relay exec wrangler login`，让用户在浏览器中完成授权。
3. 提醒用户在 [Cloudflare 控制台 → R2](https://dash.cloudflare.com/) 确认已开通 R2 服务（即使使用每月 10 GB 免费额度，首次也需要先在控制台激活一次 R2，否则 CLI 建桶会报错）。

### 步骤 B4：创建 R2 桶、上传密钥并部署

```bash
# 1. 创建与 wrangler.jsonc 一致的 R2 桶
pnpm --filter @umeda/device-link-relay exec wrangler r2 bucket create <你的桶名>

# 2. 生成 256 位随机密钥并安全写入 Worker Secret（不落盘进仓库）
SECRET="$(openssl rand -hex 32)"
printf '%s' "$SECRET" | pnpm --filter @umeda/device-link-relay exec wrangler secret put UMEDA_RELAY_SECRET

# 3. 部署 Worker
pnpm --filter @umeda/device-link-relay exec wrangler deploy
```

> **Agent 密钥交付注意**：将本次生成的 `$SECRET` 告知用户，提醒用户填入桌面端设置并存入密码管理器；**绝不**写入仓库内任何文件。

### 步骤 B5：中国大陆用户绑定自定义域名（强烈建议）
中国大陆网络通常无法直连 `*.workers.dev`：
1. 暂停并引导用户在 **Cloudflare 控制台 → Workers & Pages → `<worker-name>` → Settings → Domains & Routes → Add → Custom Domain** 绑定一个自己托管在 Cloudflare DNS 的子域名（如 `relay.yourdomain.com`）。
2. 后续验收和客户端配置一律改用 `https://relay.yourdomain.com`。

### 步骤 B6：三步自动化验收（Agent 必须执行）

将 `<RELAY_URL>` 替换为部署后的 Worker 地址（或自定义域名）：

```bash
# 探测 1：公开健康检查 -> 必须返回 HTTP 200 且包含 "authMode":"none"
curl -sS -w "\nHTTP %{http_code}\n" "<RELAY_URL>/health"

# 探测 2：不带密钥访问私有接口 -> 必须返回 HTTP 401（RELAY_SECRET_REQUIRED）
# 若返回 HTTP 503（RELAY_SECRET_NOT_CONFIGURED），说明 UMEDA_RELAY_SECRET 未成功写入！
curl -sS -w "\nHTTP %{http_code}\n" "<RELAY_URL>/api/device-link/relay/info"

# 探测 3：携带正确密钥访问私有接口 -> 必须返回 HTTP 200 且包含 "relayId" 与 "vault-sync"
curl -sS -w "\nHTTP %{http_code}\n" -H "x-umeda-relay-secret: $SECRET" "<RELAY_URL>/api/device-link/relay/info"
```

### 步骤 B7：交由用户在桌面端与手机端完成配对
向用户给出精确界面路径：
1. **桌面端**：打开 **Umeda → 设置 → 远程连接 → 配置自建中转**。
   - **Cloudflare Worker 地址** 填入 `<RELAY_URL>`。
   - **中转密钥（可选）** 填入刚才生成的 `$SECRET`。
   - 点击 **连接** → 确认显示 **已连接到你的中转**。
2. **手机端**：在桌面端点击 **手机配对码** → 用手机相机扫码打开（或点击 **复制配对链接**，在 **Umeda 手机端 → 设置 → 中转服务 → 配置自建中转** 中粘贴链接后点 **测试并保存**）。

> **Linux 桌面钥匙串提示**：桌面端通过系统钥匙串（`Electron safeStorage`）加密保存密钥并拒绝明文落盘。若极简 Linux 桌面未启用 GNOME Keyring / KWallet 而提示 `SECURE_STORAGE_UNAVAILABLE`，可启用钥匙串服务，或在启动 Umeda 时通过环境变量传入 `UMEDA_RELAY_SECRET="<secret>"`。

---

## 4. 路线 C — 移动端自编译（Android / iOS）

完整文档见 [docs/mobile-guide.zh-CN.md](mobile-guide.zh-CN.md)。

### Android 安装包（本机 Gradle，无需 Expo 账号）
先确认已配置 `ANDROID_HOME` 与 JDK 17，然后执行：

```bash
pnpm install
cd apps/mobile
EXPO_PUBLIC_CINDY_AUTH_REGION=global npx expo prebuild --platform android --clean
cd android
./gradlew assembleRelease
```

预期产物：`apps/mobile/android/app/build/outputs/apk/release/app-release.apk`。
若 `adb devices` 检测到已连接手机，可询问用户是否直接运行 `adb install -r app/build/outputs/apk/release/app-release.apk`。

### iOS / iPadOS（macOS + Xcode 16+，免费 Apple ID 可用）
先检查 `xcodebuild -version` 和 `pod --version`（或 `"$(ruby -r rubygems -e 'puts Gem.user_dir')/bin/pod" --version`），向用户确认一个全局唯一的反向域名 Bundle ID（例如 `com.<alias>.umeda`），再执行：

```bash
pnpm install
cd apps/mobile
UMEDA_IOS_BUNDLE_ID=com.<alias>.umeda EXPO_PUBLIC_CINDY_AUTH_REGION=global npx expo prebuild --platform ios --clean
open ios/Umeda.xcworkspace
```

交由用户在 Xcode 中完成：
1. 选中 **Umeda** Target → **Signing & Capabilities** → 勾选 **Automatically manage signing** → 选择自己的免费 **Personal Team**。
2. `app.config.js` 已自动移除 Push Notifications 与 Sign in with Apple；若免费个人账号在 Xcode 中报 **App Groups** 或 **UmedaHomeWidgets** 扩展签名受限，移除 App Groups 能力（或跳过小组件 Target）即可，核心中转与同步不受影响。
3. 数据线连接 iPhone/iPad，顶部选真机按 **`⌘R`** 安装，首次打开前在手机 **设置 → 通用 → VPN 与设备管理** 中信任开发者证书。

---

## 5. 路线 D — AI Agent 引擎与模型配置

完整文档见 [docs/agent-engines.zh-CN.md](agent-engines.zh-CN.md)。

- **自配 API Key（最快）**：引导用户打开 **Umeda → 设置 → 模型供应商**，添加 Anthropic、OpenAI、Google Gemini、DeepSeek、OpenRouter 或本机 Ollama（`http://localhost:11434/v1`）。
- **复用本机已有 CLI**：检查 `which claude codex pi`。Umeda 会自动探测标准路径；若安装在自定义位置，可通过 `UMEDA_CLAUDE_PATH`、`UMEDA_CODEX_PATH` 或 `UMEDA_PI_PATH` 指定。

---

## 6. 路线 E — 创作工坊 Google Drive 云盘存储（自配 OAuth）

完整文档见 [docs/google-drive-setup.zh-CN.md](google-drive-setup.zh-CN.md)。

交由用户在浏览器中完成 Google Cloud 配置（切勿把 OAuth JSON 提交进仓库）：
1. 在 Google Cloud Console 创建项目并启用 **Google Drive API**。
2. 配置 OAuth 同意屏幕（选择 **External / 外部**，保持 **Testing / 测试中**，在 **Test users** 添加自己的 Gmail，并添加权限范围 **`https://www.googleapis.com/auth/drive`**）。
3. 创建 **桌面应用（Desktop app）** 类型的 OAuth 客户端 ID，下载 `client_secret_...json`（本机 `127.0.0.1` 回环回调自动完成，无需手填 Redirect URI）。
4. 在 Umeda 桌面端打开 **创作 → 右上角 `⋯` 菜单 → 云盘存储设置**，导入下载的 JSON 并点击连接 Google Drive。

---

## 7. 常见故障速查表

| 现象 / 错误码 | 原因 | 精确处理 |
| --- | --- | --- |
| `HTTP 503 RELAY_SECRET_NOT_CONFIGURED` | Worker 尚未写入 `UMEDA_RELAY_SECRET` | 执行 `printf '%s' "$SECRET" \| pnpm --filter @umeda/device-link-relay exec wrangler secret put UMEDA_RELAY_SECRET` |
| `HTTP 401 RELAY_SECRET_REQUIRED` | 缺少或填错了 `x-umeda-relay-secret` | 在桌面端/手机端重新核对密钥，或在 Worker 侧重新设置并同步更新客户端 |
| `wrangler r2 bucket create` 报未开通 R2 | Cloudflare 账号尚未在后台激活 R2 | 请用户前往 Cloudflare 控制台 → R2 激活一次后再重试 |
| 中国大陆访问 `*.workers.dev` 超时或被重置 | `workers.dev` 默认域名在大陆通常不可达 | 在 Worker → Settings → Domains & Routes 绑定自己的自定义域名 |
| Linux 桌面报 `SECURE_STORAGE_UNAVAILABLE` | 系统未运行 GNOME Keyring / KWallet | 解锁系统钥匙串，或在启动时通过环境变量传入 `UMEDA_RELAY_SECRET=<secret>` |
| 源码启动桌面后日志不断重试 `localhost:3335` | 运行了 `pnpm dev:desktop` 而非 `pnpm dev:desktop:remote` | 停止后改用 `pnpm dev:desktop:remote` 启动 |
| Ubuntu 报 Electron `chrome-sandbox` 权限错误 | AppArmor 限制非特权 user namespace | 按路线 A 的 `cp && mv` + `chown root:root` + `chmod 4755` 修复 |
| Xcode 提示 `app.umeda` 被占用或 App Groups 无法签名 | 默认 Bundle ID 冲突或免费账号不支持 App Groups | 带 `UMEDA_IOS_BUNDLE_ID=com.<alias>.umeda` 重跑 prebuild；免费个人账号在 Xcode 移除 App Groups 能力 |
