# Endpoint Manifest Configuration (`config/`)

- **Open-Source Public Edition (`endpoint.global.json.example`, pre-copied to `endpoint.global.json` in `umeda-public`)**:
  All service URLs default to `""` (empty strings). Desktop (`pnpm dev:desktop:remote` and packaged installers) and Mobile boot straight into **Local-First Mode** with zero network calls and let you configure your own Cloudflare Worker relay at runtime in **Settings → Remote Connection** (Desktop) or **Settings → Relay Service** (Mobile).
- **Optional Self-Hosted Default Overlay (`endpoint.global.json`)**:
  If you build installers for your own devices, you may optionally pre-fill `deviceLinkApiBaseUrl` (and `cdnBaseUrl`) with your own Cloudflare Worker URL so fresh installs connect without typing the URL manually.

**Never** commit secrets (`UMEDA_RELAY_SECRET`, OAuth tokens, API keys) into `config/`.
