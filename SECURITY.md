<p align="right">
  <strong>简体中文</strong> · <a href="SECURITY.en.md">English</a>
</p>

# 安全漏洞报告

请不要在公开 issue、Pull Request 或讨论区中披露未修复的安全漏洞、凭证、密钥（例如
`UMEDA_RELAY_SECRET`、OAuth 凭据）或可直接利用的详细信息。

## 报告渠道

请使用 GitHub 的私密漏洞报告入口：

<https://github.com/Asong6824/umeda-public/security/advisories/new>

## 报告内容

请尽量提供：

- 受影响的版本或 commit；
- 受影响的平台（macOS / Windows / Linux / iOS / Android / Cloudflare Worker）与配置；
- 可复现步骤、最小化 PoC 或脱敏后的日志（务必删除密钥与个人数据）；
- 潜在影响、利用条件和建议的修复方向。

## 处理方式

收到报告后维护者会尽快确认、复现并评估影响，修复发布后协调披露。

## 贡献者注意事项

- 不要把真实用户数据、访问令牌、私钥、中转密钥或个人域名写入 issue、测试夹具或提交。
- 普通缺陷、文档问题和功能请求请使用公开 GitHub Issue。
