async function readError(response) {
  try {
    const data = await response.json();
    return data.error || `Permintaan gagal (HTTP ${response.status})`;
  } catch {
    return `Permintaan gagal (HTTP ${response.status})`;
  }
}

export async function fetchConfig() {
  const response = await fetch("/api/config");
  if (!response.ok) throw new Error(await readError(response));
  return response.json();
}

export async function updateConfig({ baseURL, keyEnv }) {
  const response = await fetch("/api/config", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ baseURL, keyEnv }),
  });
  if (!response.ok) throw new Error(await readError(response));
  return response.json();
}

export async function fetchModels({ force = false } = {}) {
  const response = await fetch(`/api/models${force ? "?force=1" : ""}`);
  if (!response.ok) throw new Error(await readError(response));
  return response.json();
}

export async function fetchWorkspace(pathValue) {
  const query = pathValue ? `?path=${encodeURIComponent(pathValue)}` : "";
  const response = await fetch(`/api/workspace${query}`);
  if (!response.ok) throw new Error(await readError(response));
  return response.json();
}

export async function fetchHealth() {
  const response = await fetch("/api/health", { cache: "no-store" });
  if (!response.ok) throw new Error(await readError(response));
  return response.json();
}

async function serverControl(action) {
  const response = await fetch(`/api/server/${action}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Console-Action": "server-control",
    },
    body: JSON.stringify({ confirm: action }),
  });
  if (!response.ok) throw new Error(await readError(response));
  return response.json();
}

export function restartServer() {
  return serverControl("restart");
}

export function shutdownServer() {
  return serverControl("shutdown");
}

/**
 * Kirim percakapan ke backend dan terima balasan streaming (SSE).
 * onDelta dipanggil setiap potongan teks; onUsage saat ada info token.
 * onTool / onToolResult dipanggil saat coding agent memakai tool.
 */
export async function streamChat({
  messages,
  model,
  temperature,
  maxTokens,
  systemPrompt,
  workspace,
  agent,
  allowWrite,
  allowCommand,
  fullAccess,
  signal,
  onDelta,
  onUsage,
  onTool,
  onToolResult,
  onNotice,
}) {
  const response = await fetch("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      messages,
      model,
      temperature,
      maxTokens,
      systemPrompt,
      workspace,
      agent,
      allowWrite,
      allowCommand,
      fullAccess,
    }),
    signal,
  });

  if (!response.ok) {
    throw new Error(await readError(response));
  }

  if (!response.body) {
    throw new Error("Browser tidak mendukung streaming response");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let finished = false;

  const processChunk = (raw) => {
    const lines = raw.split("\n");
    for (const line of lines) {
      if (!line.startsWith("data:")) continue;
      const data = line.slice(5).trim();
      if (!data) continue;

      let payload;
      try {
        payload = JSON.parse(data);
      } catch {
        continue;
      }

      if (payload.error) {
        const error = new Error(payload.error);
        error.status = payload.status;
        throw error;
      }
      if (payload.done) {
        finished = true;
        continue;
      }
      if (payload.delta) onDelta?.(payload.delta);
      if (payload.usage) onUsage?.(payload.usage);
      if (payload.tool) onTool?.(payload.tool);
      if (payload.tool_result) onToolResult?.(payload.tool_result);
      if (payload.notice) onNotice?.(payload.notice);
    }
  };

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });

      let boundary;
      while ((boundary = buffer.indexOf("\n\n")) !== -1) {
        const event = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        processChunk(event);
      }
    }

    if (buffer.trim()) processChunk(buffer);
    return { finished };
  } finally {
    try {
      await reader.cancel();
    } catch {
      // stream sudah selesai / sudah ditutup
    }
    reader.releaseLock();
  }
}
