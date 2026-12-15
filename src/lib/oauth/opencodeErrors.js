// OpenCode Console auth error messages. Every string a client can see lives
// here, mirroring the Rust fork's `constants::providers::opencode` block.

export class OpenCodeAuthError extends Error {
  constructor(status, message) {
    super(message);
    this.name = "OpenCodeAuthError";
    this.status = status;
  }
}

export const OPENCODE_MESSAGES = {
  EMPTY_TOKEN: "OpenCode token registration returned an empty access token",
  INVALID_TOKEN_RESPONSE: "Invalid OpenCode token response",
  NOT_CONNECTED: "No active OpenCode connection found. Connect the OpenCode account in the Providers tab.",
  TOKEN_EXPIRED: "The OpenCode token has expired; reconnect the OpenCode account.",
  deviceAuthFailed: (status) => `OpenCode device authorization failed (${status})`,
  deviceAuthTransportFailed: (error) => `OpenCode device authorization failed: ${error}`,
  pollFailed: (status) => `OpenCode device token poll failed (${status})`,
  pollTransportFailed: (error) => `OpenCode device token poll failed: ${error}`,
  refreshFailed: (status) => `OpenCode token refresh failed (${status})`,
  refreshTransportFailed: (error) => `OpenCode token refresh failed: ${error}`,
};
