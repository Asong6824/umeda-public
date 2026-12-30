<p align="right">
  <strong>English</strong> · <a href="google-drive-setup.zh-CN.md">简体中文</a>
</p>

# Google Drive Setup (BYO OAuth Client)

Umeda Creation Studio lets you upload large media files (videos, audio, cover assets) directly to your own **Google Drive** using resumable uploads. Umeda ships with **no bundled Google OAuth credentials** — you bring your own Desktop OAuth Client JSON from Google Cloud Console so your tokens stay strictly between your machine and Google.

---

## Step 1: Create a Google Cloud Project & Enable Drive API

1. Open [Google Cloud Console](https://console.cloud.google.com/) and create a new project (e.g. `Umeda Personal`).
2. Go to **APIs & Services → Library**, search for **Google Drive API**, and click **Enable**.

## Step 2: Configure OAuth Consent Screen

1. Go to **APIs & Services → OAuth consent screen** (or **Google Auth Platform → Audience**).
2. Choose **External** (or Internal if using Google Workspace) and keep Publishing Status as **Testing**.
3. Under **Test users**, add your own Google account email address.
4. Under **Data Access / Scopes**, add **`https://www.googleapis.com/auth/drive`** *(Umeda requests this exact scope to manage its root folder and resumable media uploads)*.

## Step 3: Create a Desktop OAuth Client ID

1. Go to **APIs & Services → Credentials → Create Credentials → OAuth client ID**.
2. Application type: **Desktop app** *(no manual Redirect URI is needed — Google automatically allows loopback `127.0.0.1` callbacks for Desktop clients)*.
3. Name it `Umeda Desktop` and click **Create**.
4. Click **Download JSON** (`client_secret_...json`). **Never commit this file to git.**

## Step 4: Connect inside Umeda Desktop

1. Open **Umeda → Creation → `⋯` menu → Cloud storage settings**.
2. Import the downloaded `client_secret_...json` file (supports Google's `{ "installed": { ... } }` JSON directly, or paste Client ID & Client Secret).
3. Click **Connect Google Drive** — your browser opens Google's consent screen and redirects back to `127.0.0.1` automatically.
4. Your OAuth client secret and refresh token are encrypted in your OS keychain via Electron `safeStorage` and never leave your machine.

> **Note for Testing Mode**: Google OAuth apps in `Testing` status expire refresh tokens after 7 days unless you publish the app or re-authorize with one click when prompted.
