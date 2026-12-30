<p align="right">
  <a href="google-drive-setup.md">English</a> · <strong>简体中文</strong>
</p>

# Google Drive 云盘存储配置指南（自配 OAuth 客户端）

Umeda 创作工坊支持将视频、音频、封面等大文件素材通过断点续传直接上传到你自己的 **Google Drive**。Umeda **不内置任何官方 Google OAuth 密钥**——你使用自己在 Google Cloud Console 创建的桌面应用 OAuth JSON，所有令牌仅保存在本机与 Google 之间。

---

## 第 1 步：创建 Google Cloud 项目并启用 Drive API

1. 打开 [Google Cloud Console](https://console.cloud.google.com/)，新建一个项目（如 `Umeda Personal`）。
2. 进入 **API 和服务 → 库（Library）**，搜索 **Google Drive API** 并点击 **启用（Enable）**。

## 第 2 步：配置 OAuth 同意屏幕

1. 进入 **API 和服务 → OAuth 同意屏幕**（或 **Google Auth Platform → 受众 / Audience**）。
2. 选择 **外部（External）**（若使用 Google Workspace 可选内部），发布状态保持 **测试中（Testing）**。
3. 在 **测试用户（Test users）** 中添加你自己的 Google 邮箱。
4. 在 **数据访问权限 / 范围（Scopes）** 中添加 **`https://www.googleapis.com/auth/drive`** *（Umeda 实际请求该精确 scope 用于管理云盘根目录与断点续传）*。

## 第 3 步：创建桌面应用 OAuth 客户端 ID

1. 进入 **API 和服务 → 凭据（Credentials）→ 创建凭据 → OAuth 客户端 ID**。
2. 应用类型选择 **桌面应用（Desktop app）** *（无需手动填写回调地址——桌面应用类型默认允许本机 `127.0.0.1` 回环回调）*。
3. 名称填写 `Umeda Desktop`，点击 **创建**。
4. 点击 **下载 JSON**（文件名形如 `client_secret_...json`）。**切勿将此文件提交到 Git 仓库。**

## 第 4 步：在 Umeda 桌面端导入并授权

1. 打开 **Umeda → 创作 → 右上角 `⋯` 菜单 → 云盘存储设置**。
2. 导入刚下载的 `client_secret_...json`（直接支持 Google 导出的 `{ "installed": { ... } }` 格式，也可手动填写 Client ID 与 Client Secret）。
3. 点击 **连接 Google Drive**，浏览器会自动打开 Google 授权页并在确认后跳回 `127.0.0.1`。
4. 你的 Client Secret 与 Refresh Token 会经系统钥匙串（`Electron safeStorage`）加密保存，不会离开本机。

> **测试模式提示**：处于 `Testing` 状态的 Google OAuth 应用，Refresh Token 有效期为 7 天；过期后在界面一键重新授权即可，无需重新配置。
