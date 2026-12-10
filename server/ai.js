const OpenAI = require("openai");
const config = require("./config");

let client;
let clientSignature = "";
let modelCache = { at: 0, models: [], signature: "" };

const MODEL_CACHE_TTL = 5 * 60 * 1000;

function resetClient() {
  client = null;
  clientSignature = "";
  modelCache = { at: 0, models: [], signature: "" };
}

function getClient() {
  if (!config.apiKey) {
    const expected =
      config.keyEnv && config.keyEnv !== "AI_API_KEY"
        ? `${config.keyEnv} (atau AI_API_KEY)`
        : "AI_API_KEY";
    const error = new Error(
      `API key belum dikonfigurasi. Tambahkan ${expected} di file .env`
    );
    error.statusCode = 503;
    throw error;
  }

  const signature = `${config.baseURL}::${config.apiKey}`;
  if (!client || clientSignature !== signature) {
    client = new OpenAI({
      apiKey: config.apiKey,
      baseURL: config.baseURL,
      timeout: 120_000,
      maxRetries: 1,
    });
    clientSignature = signature;
  }

  return client;
}

/**
 * Ambil daftar model dari provider. Kalau provider tidak mendukung
 * endpoint /models, kembalikan model default supaya UI tetap bisa dipakai.
 */
async function listModels({ force = false } = {}) {
  const signature = `${config.baseURL}::${config.apiKey}`;
  const cacheValid =
    !force &&
    modelCache.signature === signature &&
    modelCache.models.length > 0 &&
    Date.now() - modelCache.at < MODEL_CACHE_TTL;

  if (cacheValid) {
    return {
      models: modelCache.models,
      source: "cache",
      defaultModel: config.defaultModel || modelCache.models[0] || "",
      provider: config.provider,
    };
  }

  try {
    const response = await getClient().models.list();
    const models = [...new Set((response.data || []).map((item) => item.id).filter(Boolean))].sort(
      (a, b) => a.localeCompare(b)
    );

    modelCache = { at: Date.now(), models, signature };

    return {
      models: models.length ? models : config.defaultModel ? [config.defaultModel] : [],
      source: "provider",
      defaultModel: config.defaultModel || models[0] || "",
      provider: config.provider,
    };
  } catch (error) {
    if (modelCache.signature === signature && modelCache.models.length) {
      return {
        models: modelCache.models,
        source: "cache",
        defaultModel: config.defaultModel || modelCache.models[0] || "",
        provider: config.provider,
        warning: error.message,
      };
    }

    return {
      models: config.defaultModel ? [config.defaultModel] : [],
      source: "fallback",
      defaultModel: config.defaultModel,
      provider: config.provider,
      warning: error.message,
    };
  }
}

/**
 * Tentukan model aktif: gunakan model permintaan/eksplisit jika ada,
 * atau ambil otomatis dari daftar /models provider (fallback ke defaultModel).
 */
async function resolveModel(requestedModel, { preferProviderModels = false } = {}) {
  const chosen = typeof requestedModel === "string" ? requestedModel.trim() : "";
  if (chosen) return chosen;
  if (config.explicitModel) return config.explicitModel;
  if (!preferProviderModels && config.defaultModel) return config.defaultModel;

  const { models } = await listModels();
  const resolved = models[0] || config.defaultModel || "";
  if (!resolved) {
    const error = new Error(
      "Model tidak ditemukan secara otomatis. Set AI_MODEL di file .env atau pilih model di UI."
    );
    error.statusCode = 400;
    throw error;
  }
  return resolved;
}

function sanitizeMessages(messages) {
  if (!Array.isArray(messages) || messages.length === 0) {
    const error = new Error("Messages tidak boleh kosong");
    error.statusCode = 400;
    throw error;
  }

  const cleaned = messages
    .filter(
      (message) =>
        message &&
        (message.role === "user" || message.role === "assistant") &&
        typeof message.content === "string" &&
        message.content.trim()
    )
    .map((message) => ({
      role: message.role,
      content: message.content.slice(0, 100_000),
    }))
    .slice(-80);

  if (!cleaned.length) {
    const error = new Error("Tidak ada pesan yang valid untuk dikirim");
    error.statusCode = 400;
    throw error;
  }

  return cleaned;
}

function clampNumber(value, min, max) {
  const number = Number(value);
  if (!Number.isFinite(number)) return undefined;
  return Math.min(max, Math.max(min, number));
}

/**
 * Stream balasan AI sebagai async generator.
 * Yield: { type: "delta", text } atau { type: "usage", usage }
 */
async function* streamChat({
  messages,
  model,
  temperature,
  maxTokens,
  systemPrompt,
  signal,
}) {
  const payload = [];

  if (typeof systemPrompt === "string" && systemPrompt.trim()) {
    payload.push({ role: "system", content: systemPrompt.trim().slice(0, 20_000) });
  }
  payload.push(...messages);

  const safeTemperature = clampNumber(temperature, 0, 2);
  const safeMaxTokens = clampNumber(maxTokens, 1, 32_000);
  const resolvedModel = await resolveModel(model);

  const stream = await getClient().chat.completions.create(
    {
      model: resolvedModel,
      messages: payload,
      stream: true,
      ...(safeTemperature !== undefined ? { temperature: safeTemperature } : {}),
      ...(safeMaxTokens !== undefined ? { max_tokens: Math.round(safeMaxTokens) } : {}),
    },
    { signal }
  );

  for await (const chunk of stream) {
    const choice = chunk.choices?.[0];
    const delta = choice?.delta?.content;

    if (delta) {
      yield { type: "delta", text: delta };
    }

    // Sebagian provider compat mengirim pemakaian token di chunk terakhir.
    if (chunk.usage) {
      yield { type: "usage", usage: chunk.usage };
    }
  }
}

module.exports = {
  getClient,
  resetClient,
  listModels,
  resolveModel,
  sanitizeMessages,
  clampNumber,
  streamChat,
};
