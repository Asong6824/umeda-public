<p align="right">
  <strong>English</strong> · <a href="mobile-guide.zh-CN.md">简体中文</a>
</p>

# Umeda Mobile — Build & Relay Pairing Guide

Umeda Mobile is a React Native / Expo companion app for **iOS, iPadOS, and Android**. It works **local-first out of the box** (offline Work tasks, Creation Studio drafting, and Knowledge browsing) and optionally pairs with your self-hosted Cloudflare Worker relay for real-time cross-device sync and remote desktop control.

---

## 1. Prerequisites

| Platform | Required Tools |
| --- | --- |
| All | Node.js **22.12+**, pnpm **10.7+** (`corepack enable`) |
| Android | Android Studio (SDK 35+), JDK 17 |
| iOS / iPadOS | macOS + Xcode **16+**, CocoaPods (`brew install cocoapods` or `gem install cocoapods --user-install`), and any Apple ID (free Personal Team works!) |
| Optional Cloud Build | [Expo EAS CLI](https://docs.expo.dev/eas/) (`npm i -g eas-cli`) |

Install workspace dependencies once from the repository root:

```bash
pnpm install
```

---

## 2. Build for Android (APK)

### Option A: Local Gradle Release APK (No Expo account needed)

```bash
cd apps/mobile
EXPO_PUBLIC_CINDY_AUTH_REGION=global npx expo prebuild --platform android --clean
cd android
./gradlew assembleRelease
```

The installable APK is written to:
`apps/mobile/android/app/build/outputs/apk/release/app-release.apk`

Transfer the `.apk` to your phone, or install over USB via `adb install -r app/build/outputs/apk/release/app-release.apk`. *(Optionally override the Android package name via `UMEDA_ANDROID_PACKAGE=com.yourname.umeda` before `expo prebuild`.)*

### Option B: EAS Cloud Build (APK)

```bash
cd apps/mobile
eas build --platform android --profile preview
```

---

## 3. Build for iOS / iPadOS (Xcode Personal Team — Free)

You do **not** need a paid \$99/year Apple Developer membership to install Umeda on your own iPhone or iPad.

1. Pick a globally unique Bundle Identifier (Apple requires unique bundle IDs across teams) and generate the native iOS project:
   ```bash
   cd apps/mobile
   UMEDA_IOS_BUNDLE_ID=com.yourname.umeda EXPO_PUBLIC_CINDY_AUTH_REGION=global npx expo prebuild --platform ios --clean
   open ios/Umeda.xcworkspace
   ```
   *(Alternatively, edit `expo.ios.bundleIdentifier` in `apps/mobile/app.json` — `app.config.js` respects both.)*
2. In Xcode:
   - Select the **Umeda** target → **Signing & Capabilities**.
   - Check **Automatically manage signing** and pick your **Personal Team** (your Apple ID).
   - `app.config.js` already removes Push Notifications and Sign in with Apple. On a **free** Personal Team, if Xcode flags **App Groups** or the **UmedaHomeWidgets** extension target, remove the **App Groups** capability (and remove or skip signing the widget target) — all core Umeda features and relay sync work without it.
   - Connect your iPhone/iPad via USB, select it in the top device bar, and press **Run (`⌘R`)**.
3. On iOS, trust your developer certificate once under **Settings → General → VPN & Device Management**.

> **Tip**: Apps signed with a free Personal Apple ID expire after 7 days; re-running from Xcode refreshes them without wiping local data. A paid Apple Developer account signs for 1 year (or TestFlight / Ad-Hoc).

---

## 4. Pair Mobile with Your Self-Hosted Relay

You do **not** need to bake any relay URL or secret into your mobile build! You can pair or switch relays at runtime.

### Step 1: Deploy Your Cloudflare Worker Relay
Follow [packages/device-link-relay/README.md](../packages/device-link-relay/README.md) to deploy your personal Worker and set `UMEDA_RELAY_SECRET`.

### Step 2: Connect Desktop & Generate a Mobile QR Code
1. Open **Umeda Desktop → Settings → Remote Connection**.
2. Expand **Configure self-hosted relay**, enter your Worker URL (or custom domain) and your `UMEDA_RELAY_SECRET`, and click **Connect**.
3. Once connected, click **Mobile QR** to show a one-step pairing QR code (`umeda://relay-setup?url=...&name=...&secret=...`).

### Step 3: Scan or Paste on Mobile
- **Scan QR**: Point your phone's camera at the Desktop QR code and tap the `umeda://` link. Umeda Mobile opens **Settings → Self-Hosted Relay** with your URL and secret pre-filled in memory (never logged or saved to navigation history). Tap **Test & Save**.
- **Manual / Paste**: Open **Umeda Mobile → Settings → Relay Service → Configure Self-Hosted Relay**, paste either your Worker URL + Secret or the copied `umeda://relay-setup?...` link, and tap **Test & Save**.

Your relay secret is encrypted in the device keychain (`iOS Keychain` / `Android Keystore` via `expo-secure-store`, device-only).

### Disconnect Back to Local-Only Mode
Open **Settings → Relay Service → Disconnect (Local Only)**. All local notes, tasks, and creation drafts remain intact on your device.
