<p align="right">
  <strong>English</strong> · <a href="README.zh-CN.md">简体中文</a>
</p>

# `@umeda/device-link-relay` — Self-Hosted Cloudflare Worker Relay

Deploy your own private Umeda relay in **~5 minutes** on Cloudflare Workers (Durable Objects + R2). Once deployed, your macOS/Windows/Linux desktops and iOS/Android phones sync **KOS Knowledge Vaults**, **Work Management**, **Creation Studio**, and **Remote Agent Sessions** directly through your own Cloudflare account.

> **Using an AI coding agent?** Point Claude Code / Codex / Cursor / Antigravity at [docs/agent-deploy-guide.md](../../docs/agent-deploy-guide.md) to run this workflow for you.

---

## 1. Cost & Prerequisites

- **Cloudflare Workers + Durable Objects (SQLite)**: Included on Cloudflare's Workers Free plan (100,000 requests/day) or Workers Paid (\$5/month).
- **Cloudflare R2**: 10 GB/month storage + zero egress fees on the free tier. *(Note: Cloudflare requires activating R2 once in the Cloudflare Dashboard before `wrangler r2 bucket create` works.)*
- **Local tools**: Node.js **22.12+**, pnpm **10.7+** (`corepack enable`), and `openssl` (or any random hex generator).

---

## 2. 5-Minute Deployment

### Step 1: Install Workspace Dependencies (from Repository Root)

`cloudflare/worker.ts` imports shared workspace packages (`@umeda/device-link`, `@umeda/maker-shared`, `@umeda/device-link-protocol`), so install dependencies from the **repository root** first.

If you **only** want to deploy the relay (and already use a prebuilt Umeda Desktop installer), skip Electron and agent binary downloads:

```bash
# Run from the repository root
ELECTRON_SKIP_BINARY_DOWNLOAD=1 XDT_SKIP_AGENT_BIN_INSTALL=1 pnpm install --filter @umeda/device-link-relay...
```

*(If you already ran full `pnpm install` at the repository root for desktop/mobile development, you can skip this step.)*

### Step 2: Configure `wrangler.jsonc`

In the public repository, `packages/device-link-relay/wrangler.jsonc` already exists. (If missing, copy `packages/device-link-relay/wrangler.jsonc.example` to `packages/device-link-relay/wrangler.jsonc`.)

Edit `packages/device-link-relay/wrangler.jsonc` and choose a unique Worker name and R2 bucket name:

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

### Step 3: Log In & Create the R2 Bucket

```bash
pnpm --filter @umeda/device-link-relay exec wrangler login
pnpm --filter @umeda/device-link-relay exec wrangler r2 bucket create umeda-vault-yourname
```

*(Using `pnpm --filter @umeda/device-link-relay exec wrangler` runs the pinned Wrangler version in `package.json` without downloading a different global copy.)*

### Step 4: Set Your Shared Relay Secret (Required — Fail-Closed by Default!)

> **Security**: In `UMEDA_AUTH_MODE = "none"` mode, the Worker **fails closed (HTTP 503)** on all private API routes (`/api/device-link/*`, `/api/vaults/*`, `/api/work/*`) until you set `UMEDA_RELAY_SECRET`.

Generate a strong 256-bit random secret and upload it as an encrypted Cloudflare Worker Secret:

```bash
SECRET="$(openssl rand -hex 32)"
echo "$SECRET"   # Save this in your password manager — never commit it to git!
printf '%s' "$SECRET" | pnpm --filter @umeda/device-link-relay exec wrangler secret put UMEDA_RELAY_SECRET
```

### Step 5: Deploy & Bind a Custom Domain (Recommended in Mainland China)

```bash
pnpm --filter @umeda/device-link-relay exec wrangler deploy
```

Wrangler prints your live URL, e.g.:
`https://umeda-relay-yourname.<your-subdomain>.workers.dev`

> **Mainland China Note**: `*.workers.dev` is typically blocked or unreliable from mainland China. Bind your own domain in **Cloudflare Dashboard → Workers & Pages → `<worker>` → Settings → Domains & Routes → Add → Custom Domain** (e.g. `relay.yourdomain.com`), and use `https://relay.yourdomain.com` below.

### Step 6: Verify Deployment & Auth Enforcement

Replace `<RELAY_URL>` with your Worker URL (or custom domain):

```bash
# 1. Public health check -> expects HTTP 200 with "service":"umeda-relay"
curl -sS -w "\nHTTP %{http_code}\n" "<RELAY_URL>/health"

# 2. Private route WITHOUT secret -> expects HTTP 401 (RELAY_SECRET_REQUIRED)
#    (If you get HTTP 503 RELAY_SECRET_NOT_CONFIGURED, repeat Step 4.)
curl -sS -w "\nHTTP %{http_code}\n" "<RELAY_URL>/api/device-link/relay/info"

# 3. Private route WITH secret -> expects HTTP 200 with "relayId" and "vault-sync"
curl -sS -w "\nHTTP %{http_code}\n" -H "x-umeda-relay-secret: $SECRET" "<RELAY_URL>/api/device-link/relay/info"
```

---

## 3. Connect Desktop & Mobile

1. **Desktop**: Open **Umeda → Settings → Remote Connection → Configure self-hosted relay**.
   - **Cloudflare Worker URL**: `<RELAY_URL>`
   - **Relay secret (optional)**: paste your `UMEDA_RELAY_SECRET` (encrypted in your OS keychain via Electron `safeStorage`).
   - Click **Connect**.
2. **Mobile**: On Desktop, click **Mobile QR**, then scan the QR code with your phone camera (or click **Copy setup link** and paste it into **Umeda Mobile → Settings → Relay Service → Configure Self-Hosted Relay** → **Test & Save**).

> **Linux Without Keyring**: Desktop refuses plaintext disk storage for the relay secret. On minimal Linux setups without GNOME Keyring / KWallet (`SECURE_STORAGE_UNAVAILABLE`), either unlock a keyring service or start Umeda with `UMEDA_RELAY_SECRET="<secret>"` in the environment.

---

## 4. Security Architecture

- **Fail-Closed Secret Gate**: Every private HTTP/WebSocket endpoint validates `x-umeda-relay-secret` (or `?secret=` for WebSockets/native downloads) using constant-time comparison (`crypto.timingSafeEqual`).
- **Public Health & Signed Media Blobs**: Only `/`, `/health`, `/endpoint.json`, and HMAC-signed `/api/device-link/relay/blob/*` URLs bypass the secret header.
- **Zero Plaintext Disk Storage**: Desktop stores the secret in OS Keychain (`Electron safeStorage`); Mobile stores it in `expo-secure-store` (`WHEN_UNLOCKED_THIS_DEVICE_ONLY`).
- **Local Testing Only**: Local Miniflare tests explicitly opt into `UMEDA_ALLOW_UNAUTHENTICATED_RELAY = "1"` only on `127.0.0.1`. Never enable that flag on an internet-facing Worker.
