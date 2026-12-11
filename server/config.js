const fs = require("node:fs");
const path = require("node:path");
const dotenv = require("dotenv");

const ENV_PATH = path.join(__dirname, "..", ".env");

// Catat env yang berasal dari luar .env (shell/OS) agar reload .env tidak menimpanya.
const externalEnvKeys = new Set(Object.keys(process.env));
const loadedFromDotenv = new Set();

/**
 * Registry provider. Kunci dipilih otomatis dari host `AI_BASE_URL`,
 * jadi cukup mengganti base URL untuk berpindah provider.
 *
 * `AI_API_KEY` tetap didukung sebagai fallback/override generik.
 * `AI_KEY_ENV` bisa dipakai untuk menunjuk nama variabel secara eksplisit.
 */
const PROVIDERS = [
  {
    id: "ngebug",
    label: "ngebug",
    baseURL: "https://ngebug.id/v1",
    hosts: ["ngebug.id"],
    keyEnv: "NGEBUG_API_KEY",
    modelEnv: "NGEBUG_MODEL",
    defaultModel: "ngebug/bug-vela",
  },
  {
    id: "artbloom",
    label: "artbloom",
    baseURL: "https://api.artbloom.tech/v1",
    hosts: ["artbloom.tech"],
    keyEnv: "ARTBLOOM_API_KEY",
    modelEnv: "ARTBLOOM_MODEL",
    defaultModel: "",
  },
  {
    id: "openai",
    label: "OpenAI",
    baseURL: "https://api.openai.com/v1",
    hosts: ["openai.com"],
    keyEnv: "OPENAI_API_KEY",
    modelEnv: "OPENAI_MODEL",
    defaultModel: "gpt-4o-mini",
  },
  {
    id: "openrouter",
    label: "OpenRouter",
    baseURL: "https://openrouter.ai/api/v1",
    hosts: ["openrouter.ai"],
    keyEnv: "OPENROUTER_API_KEY",
    modelEnv: "OPENROUTER_MODEL",
    defaultModel: "",
  },
  {
    id: "deepseek",
    label: "DeepSeek",
    baseURL: "https://api.deepseek.com/v1",
    hosts: ["deepseek.com"],
    keyEnv: "DEEPSEEK_API_KEY",
    modelEnv: "DEEPSEEK_MODEL",
    defaultModel: "deepseek-chat",
  },
  {
    id: "groq",
    label: "Groq",
    baseURL: "https://api.groq.com/openai/v1",
    hosts: ["groq.com"],
    keyEnv: "GROQ_API_KEY",
    modelEnv: "GROQ_MODEL",
    defaultModel: "",
  },
  {
    id: "gemini",
    label: "Gemini",
    baseURL: "https://generativelanguage.googleapis.com/v1beta/openai",
    hosts: ["generativelanguage.googleapis.com"],
    keyEnv: "GEMINI_API_KEY",
    modelEnv: "GEMINI_MODEL",
    defaultModel: "",
  },
  {
    id: "mistral",
    label: "Mistral",
    baseURL: "https://api.mistral.ai/v1",
    hosts: ["mistral.ai"],
    keyEnv: "MISTRAL_API_KEY",
    modelEnv: "MISTRAL_MODEL",
    defaultModel: "",
  },
  {
    id: "xai",
    label: "xAI",
    baseURL: "https://api.x.ai/v1",
    hosts: ["x.ai"],
    keyEnv: "XAI_API_KEY",
    modelEnv: "XAI_MODEL",
    defaultModel: "",
  },
  {
    id: "together",
    label: "Together",
    baseURL: "https://api.together.xyz/v1",
    hosts: ["together.xyz"],
    keyEnv: "TOGETHER_API_KEY",
    modelEnv: "TOGETHER_MODEL",
    defaultModel: "",
  },
  {
    id: "fireworks",
    label: "Fireworks",
    baseURL: "https://api.fireworks.ai/inference/v1",
    hosts: ["fireworks.ai"],
    keyEnv: "FIREWORKS_API_KEY",
    modelEnv: "FIREWORKS_MODEL",
    defaultModel: "",
  },
  {
    id: "ollama",
    label: "Ollama",
    baseURL: "http://localhost:11434/v1",
    hosts: ["localhost", "127.0.0.1"],
    keyEnv: "OLLAMA_API_KEY",
    modelEnv: "OLLAMA_MODEL",
    defaultModel: "",
    keyOptional: true,
  },
];

function readEnv(name) {
  if (!name) return "";
  const value = process.env[name];
  return typeof value === "string" ? value.trim() : "";
}

function syncDotenvFromDisk() {
  if (!fs.existsSync(ENV_PATH)) return;
  let parsed = {};
  try {
    parsed = dotenv.parse(fs.readFileSync(ENV_PATH, "utf8"));
  } catch {
    return;
  }

  for (const key of loadedFromDotenv) {
    if (!Object.prototype.hasOwnProperty.call(parsed, key) && !externalEnvKeys.has(key)) {
      delete process.env[key];
      loadedFromDotenv.delete(key);
    }
  }

  for (const [key, value] of Object.entries(parsed)) {
    if (!externalEnvKeys.has(key)) {
      process.env[key] = value;
      loadedFromDotenv.add(key);
    }
  }
}

function matchProvider(hostname) {
  const clean = String(hostname || "").toLowerCase();
  if (!clean) return null;
  return (
    PROVIDERS.find((provider) =>
      provider.hosts.some(
        (candidate) => clean === candidate || clean.endsWith(`.${candidate}`)
      )
    ) || null
  );
}

/**
 * Untuk host kustom yang belum ada di registry (mis. https://api.vendor.com/v1),
 * turunkan kandidat nama env seperti `VENDOR_API_KEY` dan `VENDOR_MODEL`.
 */
function inferHostEnvPrefix(hostname) {
  const clean = String(hostname || "").toLowerCase().replace(/^www\./, "");
  if (!clean || /^\d+\.\d+\.\d+\.\d+$/.test(clean)) return "";
  const parts = clean.split(".").filter(Boolean);
  const ignoredSubdomains = new Set(["api", "ai", "llm", "chat", "gateway", "v1", "app"]);
  while (parts.length > 2 && ignoredSubdomains.has(parts[0])) {
    parts.shift();
  }
  const primary = parts[0] || "";
  const normalized = primary.replace(/[^a-z0-9]+/gi, "_").replace(/^_+|_+$/g, "").toUpperCase();
  return normalized || "";
}

function envFlagDisabled(name) {
  const value = String(process.env[name] || "").toLowerCase();
  return value === "0" || value === "false" || value === "off";
}

function computeConfigState() {
  const baseURL = (readEnv("AI_BASE_URL") || "https://ngebug.id/v1").replace(/\/+$/, "");

  let providerHost = "custom";
  let providerHostname = "";
  try {
    const parsedUrl = new URL(baseURL);
    providerHost = parsedUrl.host;
    providerHostname = parsedUrl.hostname;
  } catch {
    // biarkan fallback "custom"
  }

  const providerInfo = matchProvider(providerHostname);
  const inferredPrefix = providerInfo ? "" : inferHostEnvPrefix(providerHostname);
  const inferredKeyEnv = inferredPrefix ? `${inferredPrefix}_API_KEY` : "";
  const inferredModelEnv = inferredPrefix ? `${inferredPrefix}_MODEL` : "";
  const expectedKeyEnv = providerInfo?.keyEnv || inferredKeyEnv || "AI_API_KEY";
  const forcedKeyEnv = readEnv("AI_KEY_ENV");

  let apiKey = "";
  let keySource = "";

  if (forcedKeyEnv) {
    // Pilihan eksplisit, mis. AI_KEY_ENV=ARTBLOOM_API_KEY
    apiKey = readEnv(forcedKeyEnv);
    keySource = forcedKeyEnv;
  } else if (providerInfo && readEnv(providerInfo.keyEnv)) {
    apiKey = readEnv(providerInfo.keyEnv);
    keySource = providerInfo.keyEnv;
  } else if (inferredKeyEnv && readEnv(inferredKeyEnv)) {
    apiKey = readEnv(inferredKeyEnv);
    keySource = inferredKeyEnv;
  } else if (readEnv("AI_API_KEY")) {
    // Fallback generik jika key spesifik provider tidak diset.
    apiKey = readEnv("AI_API_KEY");
    keySource = "AI_API_KEY";
  } else if (providerInfo?.keyOptional) {
    // Ollama menerima API key apa pun; jangan memaksa user mengisinya.
    apiKey = "ollama";
    keySource = `${providerInfo.keyEnv} (opsional)`;
  }

  const explicitModel =
    readEnv("AI_MODEL") ||
    (providerInfo?.modelEnv ? readEnv(providerInfo.modelEnv) : "") ||
    (inferredModelEnv ? readEnv(inferredModelEnv) : "");

  const defaultModel = explicitModel || providerInfo?.defaultModel || "";

  const dotenvKeyEnvs = [...loadedFromDotenv].filter((name) => /_API_KEY$/i.test(name));
  const configuredKeyEnvs = [
    "AI_API_KEY",
    forcedKeyEnv,
    inferredKeyEnv,
    ...PROVIDERS.map((provider) => provider.keyEnv),
    ...dotenvKeyEnvs,
  ].filter((name, index, list) => name && list.indexOf(name) === index && readEnv(name));

  const workspaceDefault = process.env.WORKSPACE_DIR
    ? path.resolve(process.env.WORKSPACE_DIR)
    : path.resolve(__dirname, "..");

  const providers = PROVIDERS.map((provider) => ({
    id: provider.id,
    label: provider.label,
    baseURL: provider.baseURL,
    hosts: provider.hosts,
    keyEnv: provider.keyEnv,
    keyOptional: Boolean(provider.keyOptional),
    configured: Boolean(readEnv(provider.keyEnv)),
  }));

  return {
    apiKey,
    hasApiKey: Boolean(apiKey),
    keySource,
    forcedKeyEnv,
    keyEnv: forcedKeyEnv || expectedKeyEnv,
    configuredKeyEnvs,
    providers,
    providerId: providerInfo?.id || "custom",
    providerLabel: providerInfo?.label || providerHost,
    baseURL,
    explicitModel,
    defaultModel,
    provider: providerHost,
    workspaceDefault,
    // UI tetap bisa mengaktifkan izin; set env ke 0/false untuk mematikan permanen.
    allowWriteEnabled: !envFlagDisabled("AGENT_ALLOW_WRITE"),
    allowCommandEnabled: !envFlagDisabled("AGENT_ALLOW_COMMAND"),
    allowFullAccessEnabled: !envFlagDisabled("AGENT_ALLOW_FULL_ACCESS"),
    agentMaxSteps: Number(process.env.AGENT_MAX_STEPS) || 8,
    port: Number(process.env.PORT) || 3001,
    host: process.env.HOST || "0.0.0.0",
    isProduction: process.env.NODE_ENV === "production",
  };
}

function formatEnvValue(value) {
  const str = String(value ?? "");
  if (/[\r\n]/.test(str)) {
    throw new Error("Nilai env tidak boleh mengandung baris baru");
  }
  return /[\s#"']/.test(str) ? JSON.stringify(str) : str;
}

function updateEnvFile(updates) {
  const exists = fs.existsSync(ENV_PATH);
  const raw = exists ? fs.readFileSync(ENV_PATH, "utf8") : "";
  const eol = raw.includes("\r\n") ? "\r\n" : "\n";
  const lines = raw ? raw.split(/\r?\n/) : [];
  const remaining = new Map(Object.entries(updates));
  const nextLines = [];

  for (const line of lines) {
    const match = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/);
    if (match && remaining.has(match[1])) {
      const key = match[1];
      const val = remaining.get(key);
      remaining.delete(key);
      if (val !== null && val !== undefined) {
        nextLines.push(`${key}=${formatEnvValue(val)}`);
      }
      continue;
    }
    nextLines.push(line);
  }

  for (const [key, val] of remaining.entries()) {
    if (val !== null && val !== undefined) {
      nextLines.push(`${key}=${formatEnvValue(val)}`);
    }
  }

  // Rapikan trailing newline tunggal
  while (nextLines.length > 0 && nextLines[nextLines.length - 1] === "") {
    nextLines.pop();
  }
  const output = nextLines.length ? `${nextLines.join(eol)}${eol}` : "";
  fs.writeFileSync(ENV_PATH, output, "utf8");
}

function normalizeBaseURL(input) {
  const raw = typeof input === "string" ? input.trim() : "";
  if (!raw) {
    const error = new Error("AI_BASE_URL tidak boleh kosong");
    error.statusCode = 400;
    throw error;
  }

  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    const error = new Error("AI_BASE_URL harus berupa URL yang valid, mis. https://api.artbloom.tech/v1");
    error.statusCode = 400;
    throw error;
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    const error = new Error("AI_BASE_URL harus memakai protokol http:// atau https://");
    error.statusCode = 400;
    throw error;
  }

  return raw.replace(/\/+$/, "");
}

syncDotenvFromDisk();
const config = computeConfigState();

function reloadConfig() {
  syncDotenvFromDisk();
  Object.assign(config, computeConfigState());
  return config;
}

function updateProviderConfig({ baseURL, keyEnv } = {}) {
  reloadConfig();

  const nextBaseURL =
    baseURL !== undefined ? normalizeBaseURL(baseURL) : config.baseURL;

  const rawKeyEnv = typeof keyEnv === "string" ? keyEnv.trim() : "";
  const nextForcedKeyEnv = rawKeyEnv.toLowerCase() === "auto" ? "" : rawKeyEnv;

  if (nextForcedKeyEnv) {
    const allowedKeys = new Set([
      ...config.configuredKeyEnvs,
      ...PROVIDERS.map((p) => p.keyEnv),
      "AI_API_KEY",
    ]);
    const isApiKeyPattern = /^[A-Z][A-Z0-9_]*_API_KEY$/i.test(nextForcedKeyEnv);
    if (!allowedKeys.has(nextForcedKeyEnv) && !isApiKeyPattern) {
      const error = new Error(`Nama variabel API key tidak valid: ${nextForcedKeyEnv}`);
      error.statusCode = 400;
      throw error;
    }
  }

  externalEnvKeys.delete("AI_BASE_URL");
  externalEnvKeys.delete("AI_KEY_ENV");

  updateEnvFile({
    AI_BASE_URL: nextBaseURL,
    AI_KEY_ENV: nextForcedKeyEnv || null,
  });

  process.env.AI_BASE_URL = nextBaseURL;
  loadedFromDotenv.add("AI_BASE_URL");
  if (nextForcedKeyEnv) {
    process.env.AI_KEY_ENV = nextForcedKeyEnv;
    loadedFromDotenv.add("AI_KEY_ENV");
  } else {
    delete process.env.AI_KEY_ENV;
    loadedFromDotenv.delete("AI_KEY_ENV");
  }

  return reloadConfig();
}

config.reloadConfig = reloadConfig;
config.updateProviderConfig = updateProviderConfig;

module.exports = config;
