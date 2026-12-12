export function normalizeBaseURL(value) {
  return String(value || "").trim().replace(/\/+$/, "");
}

export function matchProviderFromURL(urlValue, providers = []) {
  try {
    const hostname = new URL(normalizeBaseURL(urlValue)).hostname.toLowerCase();
    if (!hostname) return null;
    return (
      providers.find((provider) =>
        (provider.hosts || []).some(
          (candidate) => hostname === candidate || hostname.endsWith(`.${candidate}`)
        )
      ) || null
    );
  } catch {
    return null;
  }
}

/**
 * Sama dengan logika server: turunkan kandidat env key dari hostname
 * kustom, mis. https://api.vendor.com/v1 -> VENDOR_API_KEY.
 */
export function inferKeyEnvFromURL(urlValue) {
  try {
    const hostname = new URL(normalizeBaseURL(urlValue)).hostname
      .toLowerCase()
      .replace(/^www\./, "");
    if (!hostname || /^\d+\.\d+\.\d+\.\d+$/.test(hostname)) return "";

    const parts = hostname.split(".").filter(Boolean);
    const ignored = new Set(["api", "ai", "llm", "chat", "gateway", "v1", "app"]);
    while (parts.length > 2 && ignored.has(parts[0])) parts.shift();

    const primary = parts[0] || "";
    const normalized = primary
      .replace(/[^a-z0-9]+/gi, "_")
      .replace(/^_+|_+$/g, "")
      .toUpperCase();
    return normalized ? `${normalized}_API_KEY` : "";
  } catch {
    return "";
  }
}

/**
 * Perkirakan apakah sebuah profil punya API key yang siap dipakai,
 * mengikuti urutan resolusi server: key eksplisit, key provider,
 * key turunan hostname, lalu AI_API_KEY.
 */
export function resolveProfileKey({ baseURL, keyEnv } = {}, config) {
  const providers = config?.providers || [];
  const configured = new Set(config?.configuredKeyEnvs || []);
  const match = matchProviderFromURL(baseURL, providers);
  const explicit = String(keyEnv || "").trim();
  const inferred = inferKeyEnvFromURL(baseURL);

  if (explicit) {
    return {
      keyEnv: explicit,
      keyOk: configured.has(explicit),
      keyOptional: false,
    };
  }

  const candidates = [match?.keyEnv, inferred, "AI_API_KEY"].filter(Boolean);
  const found = candidates.find((name) => configured.has(name));
  if (found) {
    return { keyEnv: found, keyOk: true, keyOptional: false };
  }

  if (match?.keyOptional) {
    return { keyEnv: match.keyEnv || "", keyOk: true, keyOptional: true };
  }

  return {
    keyEnv: match?.keyEnv || inferred || "AI_API_KEY",
    keyOk: false,
    keyOptional: false,
  };
}

/**
 * Gabungkan AI_BASE_URL yang tersimpan di browser dengan provider
 * bawaan yang key-nya sudah ada di .env. Hanya profil yang punya
 * key (atau key opsional seperti Ollama) yang bisa dipilih.
 */
export function buildProviderProfiles({ savedBaseURLs = [], config } = {}) {
  const providers = config?.providers || [];
  const list = [];
  const seen = new Set();

  const add = (item, source) => {
    const baseURL = normalizeBaseURL(item?.baseURL);
    if (!baseURL) return;

    const dedupe = baseURL.toLowerCase();
    if (seen.has(dedupe)) return;
    seen.add(dedupe);

    const match = matchProviderFromURL(baseURL, providers);
    const key = resolveProfileKey({ baseURL, keyEnv: item?.keyEnv }, config);
    const active = normalizeBaseURL(config?.baseURL).toLowerCase() === dedupe;

    list.push({
      id: item?.id || match?.id || dedupe,
      label: item?.label || match?.label || baseURL,
      providerLabel: match?.label || item?.label || baseURL,
      baseURL,
      forcedKeyEnv: String(item?.keyEnv || "").trim(),
      keyEnv: key.keyEnv,
      keyOk: active && config?.hasApiKey ? true : key.keyOk,
      keyOptional: key.keyOptional,
      source,
      active,
    });
  };

  for (const item of savedBaseURLs) add(item, "saved");

  for (const provider of providers) {
    if (!provider.configured) continue;
    add(
      {
        id: provider.id,
        label: provider.label,
        baseURL: provider.baseURL,
        keyEnv: "",
      },
      "registry"
    );
  }

  if (config?.baseURL) {
    add(
      {
        id: config.providerId,
        label: config.providerLabel,
        baseURL: config.baseURL,
        keyEnv: config.forcedKeyEnv || "",
      },
      "active"
    );
  }

  return list.sort(
    (a, b) =>
      Number(b.active) - Number(a.active) ||
      Number(b.keyOk) - Number(a.keyOk) ||
      a.providerLabel.localeCompare(b.providerLabel)
  );
}
