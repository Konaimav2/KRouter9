# krouter9

FREE AI router & token saver. Connect Claude Code, Codex, Cursor, Cline, OpenCode, Antigravity,
Copilot, and any OpenAI-compatible tool to 40+ providers, with auto-fallback and RTK token saving.

Built on [decolua/9router](https://github.com/decolua/9router) v0.5.69 with 30 merged features
from SRouter, OmniRoute, 9router-v3, and ZenRouter. Full docs:
[github.com/Konaimav2/KRouter9](https://github.com/Konaimav2/KRouter9).

## Install

```bash
npm install -g krouter9
krouter9
```

The dashboard opens at `http://localhost:20128`, the API at `http://localhost:20128/v1`.

Default dashboard password is `123456`; change it in Settings.

## Use it in your coding tool

```
Claude Code / Codex / Cursor / Cline settings:
  Endpoint: http://localhost:20128/v1
  API Key:  [copy from dashboard]
  Model:    provider/model   e.g. antigravity/claude-sonnet-4-6
```

## 🔌 Connect to a Remote KRouter9

Already running KRouter9 on another machine (e.g. a team server on your LAN)? Point this machine's CLI tools at it — no local server is started:

```bash
npx krouter9 connect http://<server-host>:20128                       # pick tools interactively
npx krouter9 connect http://<server-host>:20128 --tools claude,codex  # or choose up front
npx krouter9 connect --reset --tools claude,codex                     # undo
```

It logs in with the dashboard password (hidden prompt), reuses or creates an API key named `cli-<hostname>`, and writes each tool's config (backing up the original once as `*.bak-krouter9`).

Supported: `claude`, `codex`, `opencode`, `droid`, `crush`, `kilo`, `cline`, or `all`. Other options: `--model`, `--opus/--sonnet/--haiku/--fable`, `--api-key`, `--key-name`, `--print-env`. See `krouter9 connect --help`.

> ⚠️ Over plain `http://` the password and API key are sent unencrypted — use a trusted LAN/VPN or put HTTPS in front. The API key is stored in each tool's config file.

---

## What the CLI does

`krouter9` starts the full router: dashboard, OpenAI-compatible API, RTK token saver,
account fallback, and background schedulers. State lives in `~/.krouter9/`
(`DATA_DIR` overrides it). The CLI downloads and manages its runtime; it does not need
this repository cloned.

## Docker

```bash
docker run -d --name krouter9 --restart unless-stopped \
  -p 20128:20128 \
  -v "$HOME/.krouter9:/app/data" \
  -e DATA_DIR=/app/data \
  ghcr.io/konaimav2/krouter9:latest
```

## License

MIT. Carries upstream [decolua/9router](https://github.com/decolua/9router) attribution.
