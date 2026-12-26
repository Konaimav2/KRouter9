// Provider icon paths under /public/providers.
// Alias related brands; session-cache 404s so one miss never spams again.

// Packaged icon ids — one entry per `/public/providers/<id>.png` file that
// actually ships. Keep in sync with `public/providers/*.png`; built-ins such
// as `runcrate` and `synthetic` (and any other id) have no PNG and must
// resolve to null instead of a guaranteed-404 request.
export const PROVIDER_ICON_IDS = new Set([
  "agentrouter",
  "agnes",
  "alicode",
  "alicode-intl",
  "alims-intl",
  "alitp-intl",
  "amp",
  "anthropic",
  "anthropic-m",
  "antigravity",
  "api-airforce",
  "assemblyai",
  "atria",
  "aws-polly",
  "azure",
  "bai-api",
  "baidu",
  "bazaarlink",
  "bedrock",
  "bedrock-xai",
  "black-forest-labs",
  "blackbox",
  "bluesminds",
  "brave-search",
  "byteplus",
  "cartesia",
  "cerebras",
  "chutes",
  "claude",
  "cline",
  "clinepass",
  "cloudflare-ai",
  "codebuddy-cn",
  "codebuddy-intl",
  "codex",
  "cohere",
  "comfyui",
  "commandcode",
  "continue",
  "copilot",
  "coqui",
  "crush",
  "cursor",
  "dahl",
  "deepgram",
  "deepseek",
  "deepseek-tui",
  "devin-cli",
  "droid",
  "edge-tts",
  "elevenlabs",
  "exa",
  "fal-ai",
  "featherless",
  "firecrawl",
  "fireworks",
  "fish-audio",
  "forge",
  "gemini",
  "gemini-cli",
  "github",
  "gitlab",
  "glm",
  "glm-cn",
  "google-pse",
  "google-tts",
  "grok-cli",
  "grok-web",
  "groq",
  "hermes",
  "huggingface",
  "hyperbolic",
  "iflow",
  "inworld",
  "jcode",
  "jina-ai",
  "jina-reader",
  "kilo-gateway",
  "kilocode",
  "kimchi",
  "kimi",
  "kimi-coding",
  "kiro",
  "linkup",
  "llm7",
  "local-device",
  "longcat",
  "mimo-free",
  "minimax",
  "minimax-cn",
  "mistral",
  "mmf",
  "morph",
  "nanobanana",
  "nebius",
  "nous",
  "novita",
  "nvidia",
  "oai-cc",
  "oai-r",
  "ollama",
  "ollama-local",
  "omp",
  "openai",
  "openclaw",
  "opencode",
  "opencode-go",
  "opendesign",
  "openrouter",
  "perplexity",
  "perplexity-agent",
  "perplexity-web",
  "playht",
  "poolside",
  "qoder",
  "qoder-cn",
  "qwen",
  "recraft",
  "reka",
  "roo",
  "runwayml",
  "sambanova",
  "sdwebui",
  "searchapi",
  "searxng",
  "selfhosted-embedding",
  "selfhosted-stt",
  "selfhosted-tts",
  "sensenova",
  "sensenova-intl",
  "serper",
  "siliconflow",
  "stability-ai",
  "tavily",
  "tencent",
  "tinyfish",
  "together",
  "tokenharbor",
  "tokenrouter",
  "topaz",
  "tortoise",
  "trae",
  "venice",
  "vercel",
  "vercel-ai-gateway",
  "vertex",
  "vertex-partner",
  "volcengine-ark",
  "voyage-ai",
  "windsurf",
  "workbuddy",
  "xai",
  "xiaomi-mimo",
  "xiaomi-tokenplan",
  "xquik",
  "youcom",
  "zed",
]);

const ICON_ALIASES = {
  "opencode-zen": "opencode",
  "perplexity-agent": "perplexity",
  "gitlab-duo": "gitlab",
  "vercel-ai-gateway": "vercel",
  "ollama-search": "ollama",
  "jina-reader-free": "jina-reader",
  // MiniMax Code rides the existing MiniMax brand mark
  "minimax-code": "minimax",
  "minimax-code-global": "minimax",
};

// Runtime only — first 404 remembers id for the whole session
const failedIds = new Set();

// Generated connection ids end in a UUID; those providers never ship a logo file.
const CUSTOM_CONNECTION_ID = /-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function normalizeId(providerId) {
  if (!providerId || typeof providerId !== "string") return "";
  return providerId.trim().toLowerCase();
}

/** Resolve icon file id (after alias). Empty if unpackaged or previously failed this session. */
export function resolveProviderIconId(providerId) {
  const id = normalizeId(providerId);
  if (!id) return "";
  if (failedIds.has(id)) return "";
  // Custom connections use generated UUID ids; there is no logo file for them,
  // so never issue a request that is guaranteed to 404.
  if (CUSTOM_CONNECTION_ID.test(id)) return "";
  const aliased = ICON_ALIASES[id] || id;
  if (failedIds.has(aliased)) return "";
  if (!PROVIDER_ICON_IDS.has(aliased)) return "";
  return aliased;
}

/** `/providers/{id}.png` or null when no logo can exist (unpackaged id, custom connection, or prior 404). */
export function getProviderIconSrc(providerId) {
  const id = resolveProviderIconId(providerId);
  if (!id) return null;
  return `/providers/${id}.png`;
}

/** Call from img onError so later mounts skip the request. */
export function markProviderIconMissing(providerId) {
  const id = normalizeId(providerId);
  if (id) failedIds.add(id);
  const aliased = ICON_ALIASES[id];
  if (aliased) failedIds.add(aliased);
}
