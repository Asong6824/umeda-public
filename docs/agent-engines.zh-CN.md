<p align="right">
  <a href="agent-engines.md">English</a> · <strong>简体中文</strong>
</p>

# AI Agent 引擎与模型配置指南

Umeda 以 **本地优先模式** 启动，**不强制**预先安装任何 Agent CLI。你可以按需随时接入任意大模型 API Key 或复用本机已有的 CLI 引擎。

---

## 支持的 Agent 执行引擎

| 引擎 | Umeda 发现方式 | 使用前提 |
| --- | --- | --- |
| **Pi（内置 / 自配 API Key）** | 自动检测 `PATH` / `UMEDA_PI_PATH`，或在 **设置 → 模型供应商** 中配置 | 任意 Anthropic、OpenAI、Google Gemini、DeepSeek、OpenRouter 或本机 Ollama API Key |
| **Claude Code（`claude`）** | 自动探测 `PATH`、常见安装目录或 `UMEDA_CLAUDE_PATH` | Anthropic API Key 或 Claude 订阅 |
| **Codex（`codex`）** | 自动探测 `PATH`、`UMEDA_CODEX_PATH`、`CINDY_DEV_CODEX_PACKAGE` 或 ChatGPT 桌面端自带 `codex-cli` | OpenAI API Key 或 ChatGPT 订阅 |

---

## 1. 最快上手：自配 API Key（BYOK）

1. 打开 **Umeda → 设置 → 模型供应商**。
2. 填入你的 Anthropic、OpenAI、Google Gemini、DeepSeek、OpenRouter 或本机 OpenAI 兼容服务（如 **Ollama**：`http://localhost:11434/v1`）的 API Key。
3. 所有 API Key 均通过系统钥匙串（`Electron safeStorage`）加密保存在本机。

---

## 2. 复用本机已安装的 CLI（`claude` / `codex` / `pi`）

如果你平时已经在终端使用 Claude Code、Codex 或 Pi，Umeda 会自动探测标准路径（`PATH`、`~/.local/bin`、`~/.claude/local/claude`、Homebrew、Volta、mise、asdf、Scoop、npm 全局目录）。

如需手动固定某个可执行文件路径，可设置环境变量：

```bash
# 可选：显式指定本机 CLI 路径
export UMEDA_CLAUDE_PATH=/path/to/claude
export UMEDA_CODEX_PATH=/path/to/codex
export UMEDA_PI_PATH=/path/to/pi
```

即便本机未安装任何外部 CLI，Umeda 依然可以正常启动——KOS 知识库、书架、工作管理、创作工坊以及自配 API Key 任务全部完整可用。
