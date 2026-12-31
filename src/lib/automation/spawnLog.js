// Spawn helpers for browser automation child processes: credentials go through
// environment variables (never argv) and the spawn log is mode 0600, redacted
// and bounded by single-file rotation.
import fs from "node:fs";
import path from "node:path";

export const SPAWN_SECRET_ENV = {
  password: "KR9_AUTOMATION_PASSWORD",
  ammailApiKey: "KR9_AMMAIL_API_KEY",
  captchaKey: "KR9_2CAPTCHA_KEY",
  proxyPass: "KR9_PROXY_PASS",
};

const SECRET_ARG = /^--(password|ammail-api-key|2captcha-key|proxy-pass|token|secret|api-key)(=|$)/i;

export function redactSpawnArgs(args = []) {
  return args.map((arg) => {
    const s = String(arg);
    const m = s.match(/^(--[^=]+)(=|$)/);
    if (m && SECRET_ARG.test(m[1])) return m[2] === "=" ? `${m[1]}=[REDACTED]` : m[1];
    return s;
  });
}

const MAX_LOG_BYTES = 5 * 1024 * 1024;

export function appendSpawnLog(logDir, line) {
  fs.mkdirSync(logDir, { recursive: true, mode: 0o700 });
  const logFile = path.join(logDir, "automation_spawn.log");
  try {
    const st = fs.statSync(logFile);
    if (st.size >= MAX_LOG_BYTES) {
      const rotated = `${logFile}.1`;
      try { fs.rmSync(rotated, { force: true }); } catch {}
      fs.renameSync(logFile, rotated);
      try { fs.chmodSync(rotated, 0o600); } catch {}
    }
  } catch {}
  const entry = line.endsWith("\n") ? line : `${line}\n`;
  if (fs.existsSync(logFile)) {
    fs.appendFileSync(logFile, entry, { mode: 0o600 });
  } else {
    fs.writeFileSync(logFile, entry, { mode: 0o600 });
  }
  try { fs.chmodSync(logFile, 0o600); } catch {}
}
