<p align="right">
  <strong>English</strong> · <a href="agent-engines.zh-CN.md">简体中文</a>
</p>

# AI Agent Engines & Model Setup

Umeda starts in **Local-First Mode** without requiring any pre-installed Agent CLI. You can enable whichever AI engines and model providers you prefer at any time.

---

## Supported Agent Harnesses

| Harness | How Umeda Discovers It | Requirements |
| --- | --- | --- |
| **Pi (Built-in / BYOK)** | Auto-detected from `PATH` / `UMEDA_PI_PATH` or managed in **Settings → Providers** | Any Anthropic, OpenAI, Google Gemini, DeepSeek, OpenRouter, or Ollama-compatible API key |
| **Claude Code (`claude`)** | Auto-detected from `PATH`, standard install dirs, or `UMEDA_CLAUDE_PATH` | Anthropic API key or Claude subscription |
| **Codex (`codex`)** | Auto-detected from `PATH`, `UMEDA_CODEX_PATH`, `CINDY_DEV_CODEX_PACKAGE`, or ChatGPT Desktop app | OpenAI API key or ChatGPT subscription |

---

## 1. Quickest Path: Bring Your Own API Key (BYOK)

1. Open **Umeda → Settings → Providers**.
2. Add your API key for Anthropic, OpenAI, Google Gemini, DeepSeek, OpenRouter, or a local OpenAI-compatible server (such as **Ollama** at `http://localhost:11434/v1`).
3. API keys are encrypted locally using OS keychain storage (`Electron safeStorage`).

---

## 2. Using Existing Local CLIs (`claude` / `codex` / `pi`)

If you already use Claude Code, Codex, or Pi in your terminal, Umeda automatically detects them across standard installation paths (`PATH`, `~/.local/bin`, `~/.claude/local/claude`, Homebrew, Volta, mise, asdf, Scoop, npm global).

To pin a custom binary path explicitly:

```bash
# Optional environment overrides
export UMEDA_CLAUDE_PATH=/path/to/claude
export UMEDA_CODEX_PATH=/path/to/codex
export UMEDA_PI_PATH=/path/to/pi
```

If no CLI is installed, Umeda still launches cleanly — KOS Knowledge Base, Bookshelf, Work Management, Creation Studio, and BYOK API tasks all remain fully available.
