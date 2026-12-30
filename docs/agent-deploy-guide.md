<p align="right">
  <strong>English</strong> · <a href="agent-deploy-guide.zh-CN.md">简体中文</a>
</p>

# Agent-Assisted Deployment Guide

This runbook is written for **AI coding agents** (Claude Code, Codex, Cursor, Antigravity, Cindy, etc.) helping a user install, configure, and deploy **Umeda** end-to-end. Every command is deterministic, specifies expected outputs, and clearly marks which interactive browser/GUI steps must be handed off to the user.

---

## Copy-Paste Prompt for Users

Clone this repository, open it in your AI coding agent, and paste:

> Read `docs/agent-deploy-guide.md` and help me set up Umeda step by step. First ask me which parts I want (Desktop local-only, Cloudflare Worker multi-device relay, Mobile iOS/Android build, AI agent engines/API keys, or Google Drive storage), then run all local commands, verify each step, and pause cleanly whenever I need to complete a browser login or UI action.

---

## 0. Non-Negotiable Rules for AI Agents

1. **Never leak or commit secrets**: Never write `UMEDA_RELAY_SECRET`, Google OAuth `client_secret_*.json`, API keys, or private tokens into tracked files, git commits, or `.env` files inside the repository.
2. **Fail-closed relay only**: Never set `UMEDA_ALLOW_UNAUTHENTICATED_RELAY="1"` on a deployed Cloudflare Worker. Every internet-facing `UMEDA_AUTH_MODE="none"` Worker **must** have `UMEDA_RELAY_SECRET` configured as a Cloudflare Worker Secret.
3. **Never bypass interactive authentication**: Do **not** automate or bypass OAuth screens, CAPTCHAs, Cloudflare Dashboard logins, Google Cloud Console logins, or Apple ID signing. Pause, give the user the exact URL/action, and continue once they confirm.
4. **Verify before advancing**: Run the exact verification command at the end of each track instead of assuming success.
5. **Confirm scope first**: Before running heavy builds, ask the user which tracks they want:
   - **Track A**: Desktop app (Local-First — prebuilt installer or run/build from source)
   - **Track B**: Self-hosted Cloudflare Worker Relay (multi-device KOS/Work/Creation sync + mobile remote control)
   - **Track C**: Mobile app (Android APK or iOS/iPadOS via Xcode)
   - **Track D**: AI Agent Engines & BYOK model setup
   - **Track E**: Google Drive large-asset storage for Creation Studio

---

## 1. Pre-Flight Environment Check

Run once to inspect what the user's machine already has:

```bash
node --version          # Required: >= 22.12
pnpm --version          # Required: >= 10.7 (if missing: corepack enable)
uname -sm               # Platform & arch
```

- If `pnpm` is missing or `< 10.7`, run `corepack enable && corepack prepare pnpm@10.33.2 --activate` (after confirming with the user).
- **Relay-only shortcut**: If the user already downloaded a prebuilt Desktop installer and **only** wants Track B (Cloudflare Worker Relay), skip the full monorepo install and use the lightweight install in Track B below.

---

## 2. Track A — Desktop App (Local-First)

### Option A1: Prebuilt Installer (Fastest — Recommended for Most Users)
Direct the user to download the latest installer from [GitHub Releases](https://github.com/Asong6824/umeda-public/releases):
- **macOS**: `.dmg` (`arm64` Apple Silicon / `x64` Intel)
- **Windows**: `Setup.exe` (`x64`)
- **Linux**: `.deb` (`x64`)

### Option A2: Run Desktop from Source (Local-First Mode)

```bash
pnpm install
pnpm dev:desktop:remote
```

> **Critical for Agents**: Use **`pnpm dev:desktop:remote`**, **not** `pnpm dev:desktop`.
> - `pnpm dev:desktop:remote` loads `config/endpoint.global.json`, which in the open-source edition has all empty `""` service URLs → boots directly into **Local-First Mode** with zero backend dependency.
> - `pnpm dev:desktop` generates `config/endpoint.local.json` pointing at legacy local dev backend ports (`localhost:3344` / `localhost:3335`), which do not exist in standalone deployments.

#### Linux (Ubuntu 23.10+) Electron Sandbox Fix
If Electron exits with `The SUID sandbox helper binary was found, but is not configured correctly`, run (do **not** use `--no-sandbox`):

```bash
cd node_modules/electron/dist
cp chrome-sandbox chrome-sandbox.tmp && mv -f chrome-sandbox.tmp chrome-sandbox
sudo chown root:root chrome-sandbox
sudo chmod 4755 chrome-sandbox
```

### Option A3: Build a Local Desktop Installer

Platform prerequisites:
- **macOS**: Xcode Command Line Tools (`xcode-select --install`)
- **Windows**: Rust toolchain (`cargo` via [rustup.rs](https://rustup.rs/)) to compile the updater binary
- **Linux**: `sudo apt-get install -y dpkg fakeroot rpm libarchive-tools`

```bash
pnpm install
pnpm install:ripgrep
# Replace <platform> with darwin | win32 | linux, and <arch> with arm64 | x64
pnpm run release:package -- --platform <platform> --arch <arch> --region global --no-sign --skip-smoke
```

Expected output: installer under `release/artifacts/global/unversioned/<platform>-<arch>/`.

---

## 3. Track B — Self-Hosted Cloudflare Worker Relay (5 Minutes)

Full reference: [packages/device-link-relay/README.md](../packages/device-link-relay/README.md).

### Step B1: Install Relay Dependencies
- If full `pnpm install` was already run at the repo root, skip this.
- If the user **only** wants to deploy the relay (skips Electron & agent binaries):
  ```bash
  ELECTRON_SKIP_BINARY_DOWNLOAD=1 XDT_SKIP_AGENT_BIN_INSTALL=1 pnpm install --filter @umeda/device-link-relay...
  ```

### Step B2: Customize `packages/device-link-relay/wrangler.jsonc`
- In the public repository, `packages/device-link-relay/wrangler.jsonc` already exists. (If missing, copy `wrangler.jsonc.example` to `wrangler.jsonc`.)
- Ask the user for a unique Worker name (e.g. `umeda-relay-<alias>`) and R2 bucket name (e.g. `umeda-vault-<alias>`), then update `"name"` and `"r2_buckets"[0]."bucket_name"` in `packages/device-link-relay/wrangler.jsonc`.
- Verify bundling locally before touching Cloudflare:
  ```bash
  pnpm --filter @umeda/device-link-relay exec wrangler deploy --dry-run
  ```
  Expected output: lists bindings `UMEDA_RELAY`, `UMEDA_WORK`, `UMEDA_VAULT`, and `UMEDA_AUTH_MODE ("none")`, exiting with code `0`.

### Step B3: Authenticate Wrangler & Enable R2 (Hand Off Browser Step to User)
1. Run `pnpm --filter @umeda/device-link-relay exec wrangler whoami`.
2. If not logged in, run `pnpm --filter @umeda/device-link-relay exec wrangler login` and ask the user to complete authorization in their browser.
3. Ask the user to confirm **Cloudflare R2** is enabled once in [Cloudflare Dashboard → R2](https://dash.cloudflare.com/) (Cloudflare requires enabling R2 in the dashboard before CLI bucket creation works, even for the 10 GB free tier).

### Step B4: Create R2 Bucket, Upload Secret, and Deploy

```bash
# 1. Create the R2 bucket matching wrangler.jsonc
pnpm --filter @umeda/device-link-relay exec wrangler r2 bucket create <your-bucket-name>

# 2. Generate a 256-bit random secret and upload it without committing it anywhere
SECRET="$(openssl rand -hex 32)"
printf '%s' "$SECRET" | pnpm --filter @umeda/device-link-relay exec wrangler secret put UMEDA_RELAY_SECRET

# 3. Deploy the Worker
pnpm --filter @umeda/device-link-relay exec wrangler deploy
```

> **Agent Secret Handling**: Give the generated `$SECRET` once directly to the user so they can paste it into Umeda Desktop Settings (and save it in their password manager). Do **not** write `$SECRET` into any file in the repository.

### Step B5: Mainland China Custom Domain (If Applicable)
If the user is in mainland China (where `*.workers.dev` is typically blocked or unstable):
1. Pause and ask the user to bind a custom domain in **Cloudflare Dashboard → Workers & Pages → `<worker-name>` → Settings → Domains & Routes → Add → Custom Domain** (e.g. `relay.yourdomain.com`).
2. Use `https://relay.yourdomain.com` instead of `https://<worker>.<subdomain>.workers.dev` in all checks and client settings below.

### Step B6: Automated 3-Probe Verification (Agent Must Run)

Replace `<RELAY_URL>` with the live Worker URL (or custom domain):

```bash
# Probe 1: Public health endpoint -> MUST return HTTP 200 with "authMode":"none"
curl -sS -w "\nHTTP %{http_code}\n" "<RELAY_URL>/health"

# Probe 2: Private endpoint WITHOUT secret -> MUST return HTTP 401 (RELAY_SECRET_REQUIRED)
# If this returns HTTP 503 (RELAY_SECRET_NOT_CONFIGURED), UMEDA_RELAY_SECRET was not set!
curl -sS -w "\nHTTP %{http_code}\n" "<RELAY_URL>/api/device-link/relay/info"

# Probe 3: Private endpoint WITH secret -> MUST return HTTP 200 with "relayId" and "vault-sync"
curl -sS -w "\nHTTP %{http_code}\n" -H "x-umeda-relay-secret: $SECRET" "<RELAY_URL>/api/device-link/relay/info"
```

### Step B7: Hand Off Client Pairing to User
Give the user these exact UI steps:
1. **Desktop**: Open **Umeda → Settings → Remote Connection → Configure self-hosted relay**.
   - Paste `<RELAY_URL>` into **Cloudflare Worker URL**.
   - Paste `$SECRET` into **Relay secret (optional)**.
   - Click **Connect** → verify status shows **Connected to your relay**.
2. **Mobile**: On Desktop, click **Mobile QR** → scan with the phone camera (or copy the `umeda://relay-setup?...` link and paste it into **Umeda Mobile → Settings → Relay Service → Configure Self-Hosted Relay** → **Test & Save**).

> **Linux Desktop Keychain Note**: Desktop encrypts the secret using the OS keychain (`Electron safeStorage`) and refuses plaintext disk storage. On minimal Linux environments without GNOME Keyring / KWallet (`SECURE_STORAGE_UNAVAILABLE`), either unlock a keyring daemon or launch Umeda with `UMEDA_RELAY_SECRET="<secret>"` in the environment.

---

## 4. Track C — Mobile App (Android / iOS)

Full reference: [docs/mobile-guide.md](mobile-guide.md).

### Android APK (Local Gradle — No Expo Account Required)
Verify `ANDROID_HOME` and JDK 17 exist, then run:

```bash
pnpm install
cd apps/mobile
EXPO_PUBLIC_CINDY_AUTH_REGION=global npx expo prebuild --platform android --clean
cd android
./gradlew assembleRelease
```

Expected artifact: `apps/mobile/android/app/build/outputs/apk/release/app-release.apk`.
If a device is connected over USB (`adb devices`), offer to install via `adb install -r app/build/outputs/apk/release/app-release.apk`.

### iOS / iPadOS (macOS + Xcode 16+, Free Apple ID Supported)
Verify `xcodebuild -version` and `pod --version` (or `"$(ruby -r rubygems -e 'puts Gem.user_dir')/bin/pod" --version`), ask the user for a unique reverse-DNS bundle ID (e.g. `com.<alias>.umeda`), then run:

```bash
pnpm install
cd apps/mobile
UMEDA_IOS_BUNDLE_ID=com.<alias>.umeda EXPO_PUBLIC_CINDY_AUTH_REGION=global npx expo prebuild --platform ios --clean
open ios/Umeda.xcworkspace
```

Hand off to the user in Xcode:
1. Select the **Umeda** target → **Signing & Capabilities** → enable **Automatically manage signing** → select their **Personal Team** (free Apple ID works).
2. `app.config.js` already removes Push Notifications and Sign in with Apple. If Xcode flags **App Groups** or the **UmedaHomeWidgets** extension target under a free Personal Team, remove the **App Groups** capability (and omit the widget target if prompted) — core Umeda sync and remote control work without them.
3. Connect iPhone/iPad via USB, select it, press **Run (`⌘R`)**, and trust the certificate under **iOS Settings → General → VPN & Device Management**.

---

## 5. Track D — AI Agent Engines & Model Setup

Full reference: [docs/agent-engines.md](agent-engines.md).

- **BYOK (fastest)**: Instruct the user to open **Umeda → Settings → Providers** and add API keys for Anthropic, OpenAI, Google Gemini, DeepSeek, OpenRouter, or a local Ollama endpoint (`http://localhost:11434/v1`).
- **Existing local CLIs**: Check `which claude codex pi`. Umeda auto-discovers standard paths; if installed in a non-standard location, the user can export `UMEDA_CLAUDE_PATH`, `UMEDA_CODEX_PATH`, or `UMEDA_PI_PATH`.

---

## 6. Track E — Google Drive Cloud Storage (BYO OAuth)

Full reference: [docs/google-drive-setup.md](google-drive-setup.md).

Hand off the Google Cloud Console steps to the user (never ask them to paste OAuth secrets into git):
1. Create a Google Cloud project and enable **Google Drive API**.
2. Configure OAuth Consent Screen (**External** → **Testing**, add their own Gmail under **Test users**, add scope **`https://www.googleapis.com/auth/drive`**).
3. Create an **OAuth client ID** of type **Desktop app** and download `client_secret_...json` (loopback `127.0.0.1` callback is handled automatically).
4. In Umeda Desktop, open **Creation → `⋯` menu → Cloud storage settings**, import the downloaded JSON file, and click **Connect Google Drive**.

---

## 7. Quick Troubleshooting Matrix

| Symptom / Error | Root Cause | Exact Fix |
| --- | --- | --- |
| `HTTP 503 RELAY_SECRET_NOT_CONFIGURED` | Worker deployed without `UMEDA_RELAY_SECRET` | Run `printf '%s' "$SECRET" \| pnpm --filter @umeda/device-link-relay exec wrangler secret put UMEDA_RELAY_SECRET` |
| `HTTP 401 RELAY_SECRET_REQUIRED` | Missing or mismatched `x-umeda-relay-secret` | Re-enter the exact secret in Desktop/Mobile settings or rotate it on the Worker |
| `wrangler r2 bucket create` fails with R2 not enabled | R2 has not been activated once in Cloudflare Dashboard | User activates R2 in Cloudflare Dashboard → R2, then retry |
| `*.workers.dev` times out in mainland China | `workers.dev` is blocked/throttled | Bind a custom domain under Worker → Settings → Domains & Routes |
| Desktop shows `SECURE_STORAGE_UNAVAILABLE` on Linux | No GNOME Keyring / KWallet daemon active | Unlock system keyring, or launch with `UMEDA_RELAY_SECRET=<secret>` |
| Desktop dev logs retry `localhost:3335` | Started with `pnpm dev:desktop` instead of `pnpm dev:desktop:remote` | Stop and restart with `pnpm dev:desktop:remote` |
| Ubuntu Electron `chrome-sandbox` SUID error | AppArmor unprivileged namespace restriction | Run the `cp && mv` + `chown root:root` + `chmod 4755` fix in Track A |
| Xcode signing fails on `app.umeda` or App Groups | Default bundle ID taken or free Personal Team App Groups limit | Re-run prebuild with `UMEDA_IOS_BUNDLE_ID=com.<alias>.umeda`; remove App Groups capability in Xcode if on free Personal Team |
