// App update check: the web app (private package `krouter9-app`) is released
// via GitHub Releases, not the npm `krouter9` package (that is the CLI and has
// its own different version line). Fetch the latest release tag_name (`vX.Y.Z`),
// cache it for 1h, and degrade to `latestVersion: null` when offline/erroring.
import https from "https";
import pkg from "../../../../package.json" with { type: "json" };

const GITHUB_REPO = "Konaimav2/KRouter9";
const GITHUB_LATEST_RELEASE_URL = `https://api.github.com/repos/${GITHUB_REPO}/releases/latest`;
const VERSION_CACHE_TTL_MS = 3600000; // cache release lookup for 1h

// Survive hot reload; one cache per process
const versionCache = (global.__npmVersionCache ??= { value: null, fetchedAt: 0 });

export function extractReleaseVersion(tagName) {
  if (typeof tagName !== "string") return null;
  const match = tagName.trim().match(/^v?(\d+)\.(\d+)\.(\d+)$/i);
  if (!match) return null;
  return `${Number(match[1])}.${Number(match[2])}.${Number(match[3])}`;
}

export function parseLatestReleaseBody(body) {
  try {
    return extractReleaseVersion(JSON.parse(body)?.tag_name);
  } catch {
    return null;
  }
}

// Fetch latest app release tag from GitHub Releases
function fetchLatestVersion() {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };
    const req = https.get(
      GITHUB_LATEST_RELEASE_URL,
      {
        timeout: 4000,
        headers: {
          "User-Agent": "krouter9",
          "Accept": "application/vnd.github+json",
        },
      },
      (res) => {
        if (res.statusCode && (res.statusCode < 200 || res.statusCode >= 300)) {
          try { res.resume?.(); } catch { /* ignore */ }
          finish(null);
          return;
        }
        let data = "";
        res.on("data", (chunk) => (data += chunk));
        res.on("end", () => finish(parseLatestReleaseBody(data)));
        res.on("error", () => finish(null));
      }
    );
    req.on("error", () => finish(null));
    req.on("timeout", () => { req.destroy(); finish(null); });
  });
}

export function compareVersions(a, b) {
  const pa = String(a).split(".").map(Number);
  const pb = String(b).split(".").map(Number);
  for (let i = 0; i < 3; i++) {
    if (pa[i] > pb[i]) return 1;
    if (pa[i] < pb[i]) return -1;
  }
  return 0;
}

async function getLatestVersionCached() {
  if (versionCache.value && Date.now() - versionCache.fetchedAt < VERSION_CACHE_TTL_MS) {
    return versionCache.value;
  }
  const latest = await fetchLatestVersion();
  if (latest) {
    versionCache.value = latest;
    versionCache.fetchedAt = Date.now();
  }
  return latest;
}

export const __test__ = {
  extractReleaseVersion,
  parseLatestReleaseBody,
  compareVersions,
  resetCache() {
    versionCache.value = null;
    versionCache.fetchedAt = 0;
  },
};

export async function GET() {
  const latestVersion = await getLatestVersionCached();
  const currentVersion = pkg.version;
  const hasUpdate = latestVersion ? compareVersions(latestVersion, currentVersion) > 0 : false;

  return Response.json({ currentVersion, latestVersion, hasUpdate });
}
