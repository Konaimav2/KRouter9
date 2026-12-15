// Single source of the impersonated Codex CLI identity. Every layer that sends a
// codex_cli_rs User-Agent or a `version` field reads from here — the registry transport,
// the image handler, and the node-UA presets — so a bump cannot drift between them.
// Bump when the installed codex CLI is upgraded.
export const CODEX_CLI_VERSION = "0.167.1";
export const CODEX_USER_AGENT = `codex_cli_rs/${CODEX_CLI_VERSION}`;
