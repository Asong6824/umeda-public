<p align="right">
  <a href="README.md">English</a> · <strong>简体中文</strong>
</p>

# `@umeda/device-link-relay` — 自建 Cloudflare Worker 私有中转

只需 **约 5 分钟** 即可把 Umeda 私有中转服务部署到你自己的 Cloudflare 账号（Durable Objects + R2）。部署完成后，你的 macOS / Windows / Linux 桌面端与 iOS / Android 手机端会直接通过你自己的 Worker 同步 **KOS 知识库**、**工作管理**、**创作工坊** 与 **手机远程控制**，全程不经过任何第三方服务器。

> **想让 AI Agent 帮你直接部署？** 打开 Claude Code / Codex / Cursor / Antigravity，让它阅读 [docs/agent-deploy-guide.zh-CN.md](../../docs/agent-deploy-guide.zh-CN.md) 即可按步骤自动执行与验收。

---

## 1. 费用与前置条件

- **Cloudflare Workers + Durable Objects (SQLite)**：免费套餐即可满足个人日常使用（每日 10 万次请求）；如需更高配额可升级 Workers Paid（\$5/月）。
- **Cloudflare R2**：免费套餐包含每月 10 GB 存储与零出站流量费。*（提示：Cloudflare 要求先在网页控制台激活一次 R2，CLI 创建存储桶命令才能成功。）*
- **本机工具**：Node.js **22.12+**、pnpm **10.7+**（`corepack enable`）、`openssl`（或任意 32 字节随机十六进制生成器）。

---

## 2. 五分钟部署步骤

### 第 1 步：在仓库根目录安装依赖

`cloudflare/worker.ts` 依赖工作区内的共享包（`@umeda/device-link`、`@umeda/maker-shared`、`@umeda/device-link-protocol`），因此必须先在**仓库根目录**安装依赖。

如果你已经下载了预编译桌面安装包、**只想部署中转**，可用下面的轻量命令（跳过 Electron 和桌面端二进制下载）：

```bash
# 在仓库根目录执行
ELECTRON_SKIP_BINARY_DOWNLOAD=1 XDT_SKIP_AGENT_BIN_INSTALL=1 pnpm install --filter @umeda/device-link-relay...
```

*（如果已经为桌面端/移动端跑过完整 `pnpm install`，跳过此步即可。）*

### 第 2 步：修改 `wrangler.jsonc`

开源公仓里已经预置了 `packages/device-link-relay/wrangler.jsonc`（若不存在，再从同目录 `wrangler.jsonc.example` 复制一份）。

编辑 `packages/device-link-relay/wrangler.jsonc`，把 Worker 名称和 R2 桶名改成你自己的唯一名称：

```jsonc
{
  "name": "umeda-relay-yourname",
  // ...
  "r2_buckets": [
    {
      "binding": "UMEDA_VAULT",
      "bucket_name": "umeda-vault-yourname"
    }
  ]
}
```

### 第 3 步：登录 Cloudflare 并创建 R2 存储桶

```bash
pnpm --filter @umeda/device-link-relay exec wrangler login
pnpm --filter @umeda/device-link-relay exec wrangler r2 bucket create umeda-vault-yourname
```

*（通过 `pnpm --filter @umeda/device-link-relay exec wrangler` 调用，会自动使用锁定的 Wrangler 版本，避免 `npx` 临时拉取不兼容版本。）*

### 第 4 步：设置中转共享密钥（必填，默认 Fail-Closed）

> **安全说明**：在 `UMEDA_AUTH_MODE = "none"` 模式下，只要尚未配置 `UMEDA_RELAY_SECRET`，所有私有接口（`/api/device-link/*`、`/api/vaults/*`、`/api/work/*`）都会**默认拒绝访问（返回 HTTP 503）**，防止未鉴权裸奔。

生成一段 256 位随机密钥并上传为 Cloudflare Worker 加密 Secret：

```bash
SECRET="$(openssl rand -hex 32)"
echo "$SECRET"   # 请保存到密码管理器，切勿提交到 Git！
printf '%s' "$SECRET" | pnpm --filter @umeda/device-link-relay exec wrangler secret put UMEDA_RELAY_SECRET
```

### 第 5 步：部署并绑定自定义域名（中国大陆强烈建议）

```bash
pnpm --filter @umeda/device-link-relay exec wrangler deploy
```

部署成功后 Wrangler 会打印你的 Worker 地址，例如：
`https://umeda-relay-yourname.<your-subdomain>.workers.dev`

> **中国大陆网络提示**：`*.workers.dev` 默认域名在中国大陆通常无法直连或极不稳定。请前往 **Cloudflare 控制台 → Workers & Pages → `<你的 Worker>` → Settings → Domains & Routes → Add → Custom Domain** 绑定一个托管在 Cloudflare DNS 的子域名（如 `relay.yourdomain.com`），后续所有验收和客户端都填 `https://relay.yourdomain.com`。

### 第 6 步：三步验证是否可用且鉴权生效

把 `<RELAY_URL>` 替换为你的 Worker 地址（或自定义域名）：

```bash
# 1. 公开健康检查 -> 预期 HTTP 200，包含 "service":"umeda-relay"
curl -sS -w "\nHTTP %{http_code}\n" "<RELAY_URL>/health"

# 2. 不带密钥访问私有接口 -> 预期 HTTP 401（RELAY_SECRET_REQUIRED）
#    （如果返回 HTTP 503 RELAY_SECRET_NOT_CONFIGURED，请重做第 4 步。）
curl -sS -w "\nHTTP %{http_code}\n" "<RELAY_URL>/api/device-link/relay/info"

# 3. 携带密钥访问私有接口 -> 预期 HTTP 200，包含 "relayId" 与 "vault-sync"
curl -sS -w "\nHTTP %{http_code}\n" -H "x-umeda-relay-secret: $SECRET" "<RELAY_URL>/api/device-link/relay/info"
```

---

## 3. 在桌面端与手机端接入

1. **桌面端**：打开 **Umeda → 设置 → 远程连接 → 配置自建中转**。
   - **Cloudflare Worker 地址**：填写 `<RELAY_URL>`。
   - **中转密钥（可选）**：粘贴上面生成的 `UMEDA_RELAY_SECRET`（通过系统钥匙串 `Electron safeStorage` 加密存储）。
   - 点击 **连接**。
2. **手机端**：在桌面端点击 **手机配对码**，用手机相机扫描二维码打开；或点击 **复制配对链接**，在 **Umeda 手机端 → 设置 → 中转服务 → 配置自建中转** 中粘贴链接后点击 **测试并保存**。

> **极简 Linux 桌面提示**：桌面端拒绝将中转密钥明文落盘。若你的 Linux 环境未运行 GNOME Keyring / KWallet 而提示 `SECURE_STORAGE_UNAVAILABLE`，请解锁系统钥匙串，或在启动 Umeda 时通过环境变量传入 `UMEDA_RELAY_SECRET="<secret>"`。

---

## 4. 安全架构说明

- **默认关闭（Fail-Closed）密钥校验**：所有私有 HTTP / WebSocket 接口均使用常量时间比对（`crypto.timingSafeEqual`）校验 `x-umeda-relay-secret`（WebSocket 与原生下载使用 `?secret=`）。
- **最小公开面**：仅 `/`、`/health`、`/endpoint.json` 以及带 HMAC 签名的 `/api/device-link/relay/blob/*` 放行无密钥访问。
- **零明文落盘**：桌面端通过系统钥匙串（`Electron safeStorage`）保存密钥；移动端通过 `expo-secure-store`（仅限本机解锁可用）加密保存。
- **仅限本机测试的开关**：`UMEDA_ALLOW_UNAUTHENTICATED_RELAY = "1"` 仅用于 `127.0.0.1` 的 Miniflare 单测，切勿在公网 Worker 中启用。
