<p align="right">
  <a href="mobile-guide.md">English</a> · <strong>简体中文</strong>
</p>

# Umeda 移动端构建与中转配对指南

Umeda Mobile 是支持 **iOS、iPadOS 与 Android** 的原生伴侣客户端（基于 React Native / Expo）。安装后即可在**仅本地模式**下离线使用（工作管理、创作工坊、知识阅读），也可以随时扫码配对到你自己部署的 Cloudflare Worker 中转，实现 Mac / Windows / Linux 与手机的实时双向同步和远程任务控制。

---

## 1. 环境准备

| 平台 | 必备环境 |
| --- | --- |
| 通用 | Node.js **22.12+**、pnpm **10.7+**（`corepack enable`） |
| Android | Android Studio（SDK 35+）、JDK 17 |
| iOS / iPadOS | macOS + Xcode **16+**、CocoaPods（`brew install cocoapods` 或 `gem install cocoapods --user-install`），任意 Apple ID（免费个人账号即可） |
| 可选云构建 | [Expo EAS CLI](https://docs.expo.dev/eas/)（`npm i -g eas-cli`） |

在仓库根目录安装依赖：

```bash
pnpm install
```

---

## 2. 构建 Android 安装包（APK）

### 方式 A：本机 Gradle 编译（无需 Expo 账号）

```bash
cd apps/mobile
EXPO_PUBLIC_CINDY_AUTH_REGION=global npx expo prebuild --platform android --clean
cd android
./gradlew assembleRelease
```

生成的安装包位于：
`apps/mobile/android/app/build/outputs/apk/release/app-release.apk`

直接传到手机安装，或通过 USB 执行 `adb install -r app/build/outputs/apk/release/app-release.apk`。*（如需自定义 Android 包名，可在 `expo prebuild` 前传 `UMEDA_ANDROID_PACKAGE=com.yourname.umeda`。）*

### 方式 B：使用 EAS 云端打包 APK

```bash
cd apps/mobile
eas build --platform android --profile preview
```

---

## 3. 构建 iOS / iPadOS（Xcode 免费个人签名）

个人自用**不需要**购买 \$99/年的 Apple Developer 付费账号：

1. 指定一个全局唯一的 Bundle Identifier（Apple 要求跨账号唯一）并生成原生 iOS 工程：
   ```bash
   cd apps/mobile
   UMEDA_IOS_BUNDLE_ID=com.yourname.umeda EXPO_PUBLIC_CINDY_AUTH_REGION=global npx expo prebuild --platform ios --clean
   open ios/Umeda.xcworkspace
   ```
   *（也可以直接修改 `apps/mobile/app.json` 中的 `expo.ios.bundleIdentifier`，`app.config.js` 会同时支持环境变量与 `app.json`。）*
2. 在 Xcode 中配置签名并运行：
   - 选中 **Umeda** Target → **Signing & Capabilities**。
   - 勾选 **Automatically manage signing**，Team 选择自己的免费 **Personal Team**。
   - `app.config.js` 已自动移除 Push Notifications 与 Sign in with Apple。若免费个人账号在 Xcode 中提示 **App Groups** 或 **UmedaHomeWidgets** 扩展 Target 受限，移除 **App Groups** 能力（或跳过小组件 Target）即可，核心功能与自建中转完全不受影响。
   - 用数据线连接 iPhone / iPad，在顶部设备栏选中真机，按 **`⌘R`** 编译安装。
3. 首次在手机上打开前，前往 **设置 → 通用 → VPN 与设备管理** 信任你的开发者证书。

> **提示**：免费 Apple ID 签名有效期为 7 天，到期后重新在 Xcode 里点一次运行即可续签，不会清空本地数据。付费开发者账号可签 1 年或上传 TestFlight。

---

## 4. 扫码配对自建 Cloudflare 中转

移动端**无需在编译期写死中转地址或密钥**，安装后可在设置页随时配对或切换：

### 第 1 步：部署自己的 Cloudflare Worker 中转
按照 [packages/device-link-relay/README.zh-CN.md](../packages/device-link-relay/README.zh-CN.md) 部署免费套餐 Worker，并配置密钥 `UMEDA_RELAY_SECRET`（中国大陆用户建议同时绑定自定义域名）。

### 第 2 步：在桌面端连接并生成配对二维码
1. 打开 **Umeda 桌面端 → 设置 → 远程连接**。
2. 展开 **配置自建中转**，填写你的 Worker 地址（或自定义域名）与 `UMEDA_RELAY_SECRET`，点击 **连接**。
3. 连接成功后，点击 **手机配对码**，弹出二维码（格式为 `umeda://relay-setup?url=...&name=...&secret=...`）。

### 第 3 步：手机扫码或粘贴链接
- **相机扫码**：用手机系统相机扫描桌面端二维码，点开 `umeda://` 链接，手机端会自动跳到 **设置 → 自建中转设置** 并填入地址与密钥（密钥只保存在内存，不会进入路由参数或日志），点 **测试并保存** 即可。
- **手动粘贴**：进入 **Umeda 手机端 → 设置 → 中转服务 → 配置自建中转**，手动输入地址与密钥（或直接粘贴桌面端复制的 `umeda://relay-setup?...` 链接），点击 **测试并保存**。

密钥通过系统安全存储（iOS Keychain / Android Keystore，`expo-secure-store` 仅限本机）加密保存。

### 随时切回仅本地模式
进入 **设置 → 中转服务 → 断开（仅本地使用）**，即可断开中转连接，手机上所有本地任务、笔记与创作草稿均完整保留。
