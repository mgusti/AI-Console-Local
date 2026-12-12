const path = require("node:path");
const fs = require("node:fs");
const express = require("express");
const cors = require("cors");

const config = require("./config");
const serverControl = require("./control");
const { listModels, resetClient, sanitizeMessages, streamChat } = require("./ai");
const { getWorkspaceInfo } = require("./tools");
const { runAgentStream, isToolUnsupportedError } = require("./agent");

function getPublicConfig() {
  return {
    provider: config.provider,
    providerId: config.providerId,
    providerLabel: config.providerLabel,
    baseURL: config.baseURL,
    defaultModel: config.defaultModel,
    explicitModel: config.explicitModel,
    hasApiKey: config.hasApiKey,
    keyEnv: config.keyEnv,
    keySource: config.keySource,
    forcedKeyEnv: config.forcedKeyEnv,
    configuredKeyEnvs: config.configuredKeyEnvs,
    providers: config.providers,
    defaultWorkspace: config.workspaceDefault,
    allowWriteEnabled: config.allowWriteEnabled,
    allowCommandEnabled: config.allowCommandEnabled,
    allowFullAccessEnabled: config.allowFullAccessEnabled,
    agentMaxSteps: config.agentMaxSteps,
    serverPid: process.pid,
    serverPort: config.port,
  };
}

const app = express();
const startedAt = Date.now();

app.disable("x-powered-by");

// Default: same-origin (Vite dev memakai proxy, production memakai Express).
// Set CORS_ORIGIN bila frontend memang dipisah ke domain/port lain.
if (process.env.CORS_ORIGIN) {
  app.use(
    cors({
      origin: process.env.CORS_ORIGIN.split(",").map((origin) => origin.trim()),
    })
  );
}

app.use(express.json({ limit: "20mb" }));

app.get("/api/health", (req, res) => {
  res.json({
    ok: true,
    uptime: Math.floor((Date.now() - startedAt) / 1000),
    provider: config.provider,
    pid: process.pid,
    port: config.port,
  });
});

// Kontrol proses hanya dari localhost dan hanya lewat header khusus.
function requireLocalControl(req, res, next) {
  const address = req.socket?.remoteAddress || "";
  const local = ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(address);
  if (!local) {
    return res.status(403).json({ error: "Kontrol server hanya tersedia dari localhost" });
  }
  if (req.get("x-console-action") !== "server-control") {
    return res.status(400).json({ error: "Header kontrol server tidak valid" });
  }
  return next();
}

app.post("/api/server/restart", requireLocalControl, (req, res) => {
  const result = serverControl.scheduleRestart();
  if (!result.ok) {
    return res.status(500).json({ error: `Gagal menjadwalkan restart: ${result.error}` });
  }
  res.json({
    ok: true,
    action: "restart",
    pid: process.pid,
    launcherPid: result.launcherPid,
  });
  serverControl.stopCurrentProcess(300);
});

app.post("/api/server/shutdown", requireLocalControl, (req, res) => {
  res.json({ ok: true, action: "shutdown", pid: process.pid });
  serverControl.stopCurrentProcess(300);
});

app.get("/api/config", (req, res) => {
  const prevBaseURL = config.baseURL;
  const prevApiKey = config.apiKey;
  config.reloadConfig();
  if (config.baseURL !== prevBaseURL || config.apiKey !== prevApiKey) {
    resetClient();
  }
  res.json(getPublicConfig());
});

app.put("/api/config", (req, res) => {
  const { baseURL, keyEnv } = req.body || {};
  try {
    config.updateProviderConfig({ baseURL, keyEnv });
    resetClient();
    res.json(getPublicConfig());
  } catch (error) {
    res.status(error.statusCode || 400).json({ error: error.message });
  }
});

app.get("/api/workspace", async (req, res) => {
  try {
    const info = await getWorkspaceInfo(req.query.path || config.workspaceDefault);
    res.json({
      path: info.path,
      name: info.name,
      exists: info.exists,
      isDirectory: info.isDirectory,
      defaultWorkspace: config.workspaceDefault,
    });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

app.get("/api/models", async (req, res, next) => {
  try {
    const force = req.query.force === "1" || req.query.force === "true";
    const result = await listModels({ force });
    res.json(result);
  } catch (error) {
    next(error);
  }
});

app.post("/api/chat", async (req, res) => {
  const {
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
  } = req.body || {};

  if (!config.hasApiKey) {
    const expected =
      config.keyEnv && config.keyEnv !== "AI_API_KEY"
        ? `${config.keyEnv} (atau AI_API_KEY)`
        : "AI_API_KEY";
    return res.status(503).json({
      error: `API key belum dikonfigurasi. Salin .env.example menjadi .env lalu isi ${expected}.`,
    });
  }

  let cleanedMessages;
  try {
    cleanedMessages = sanitizeMessages(messages);
  } catch (error) {
    return res.status(error.statusCode || 400).json({ error: error.message });
  }

  const agentEnabled = Boolean(agent);
  let workspaceInfo = null;

  if (agentEnabled) {
    try {
      workspaceInfo = await getWorkspaceInfo(workspace || config.workspaceDefault);
    } catch (error) {
      return res.status(400).json({
        error: `Workspace tidak valid: ${error.message}`,
      });
    }
  }

  const writeAllowed = agentEnabled && config.allowWriteEnabled && Boolean(allowWrite);
  const commandAllowed = agentEnabled && config.allowCommandEnabled && Boolean(allowCommand);
  const fullAccessAllowed =
    agentEnabled && config.allowFullAccessEnabled && Boolean(fullAccess);

  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  if (typeof res.flushHeaders === "function") res.flushHeaders();

  const controller = new AbortController();
  const handleClose = () => {
    if (!res.writableEnded) controller.abort();
  };
  res.on("close", handleClose);

  const send = (payload) => {
    res.write(`data: ${JSON.stringify(payload)}\n\n`);
  };

  const forward = async (generator) => {
    let sentAny = false;
    for await (const event of generator) {
      sentAny = true;
      switch (event.type) {
        case "delta":
          send({ delta: event.text });
          break;
        case "usage":
          send({ usage: event.usage });
          break;
        case "tool":
          send({ tool: event.tool });
          break;
        case "tool_result":
          send({ tool_result: event.tool_result });
          break;
        case "notice":
          send({ notice: event.notice });
          break;
        default:
          break;
      }
    }
    return sentAny;
  };

  try {
    const baseOptions = {
      messages: cleanedMessages,
      model,
      temperature,
      maxTokens,
      systemPrompt,
      signal: controller.signal,
    };

    if (!agentEnabled) {
      await forward(streamChat(baseOptions));
    } else {
      let sentAny = false;
      try {
        sentAny = await forward(
          runAgentStream({
            ...baseOptions,
            workspace: workspaceInfo,
            allowWrite: writeAllowed,
            allowCommand: commandAllowed,
            fullAccess: fullAccessAllowed,
          })
        );
      } catch (error) {
        // Sebagian model/provider belum mendukung tool calling.
        // Kalau belum ada output sama sekali, fallback ke chat biasa.
        if (!sentAny && isToolUnsupportedError(error)) {
          send({
            notice:
              "Model ini tidak mendukung tool calling. Beralih ke mode chat biasa; coding agent butuh model yang support tools.",
          });
          await forward(streamChat(baseOptions));
        } else {
          throw error;
        }
      }
    }

    send({ done: true });
    res.end();
  } catch (error) {
    if (controller.signal.aborted) {
      if (!res.writableEnded) res.end();
      return;
    }

    const message =
      error?.error?.message || error?.message || "Gagal menghubungi provider AI.";
    const status = error?.statusCode || error?.status || 502;

    if (!res.headersSent) {
      res.status(status).json({ error: message });
      return;
    }

    send({ error: message, status });
    res.end();
  } finally {
    res.off("close", handleClose);
  }
});

// --- Serve hasil build React (production) ---
const distDir = path.join(__dirname, "..", "dist");
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));

  app.get("*", (req, res, next) => {
    if (req.path.startsWith("/api/")) return next();
    res.sendFile(path.join(distDir, "index.html"));
  });
}

app.use((req, res) => {
  res.status(404).json({ error: "Endpoint tidak ditemukan" });
});

app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  res.status(error.statusCode || 500).json({
    error: error.message || "Terjadi kesalahan pada server",
  });
});

app.listen(config.port, config.host, () => {
  console.log("");
  console.log("  AI Console server siap");
  console.log(`  Local     : http://localhost:${config.port}`);
  console.log(`  Provider  : ${config.providerLabel} (${config.baseURL})`);
  console.log(`  Model     : ${config.defaultModel || "(otomatis dari /models)"}`);
  console.log(
    `  API key   : ${
      config.hasApiKey
        ? `terkonfigurasi (${config.keySource})`
        : `BELUM DISET (isi ${config.keyEnv || "AI_API_KEY"} di .env)`
    }`
  );
  if (config.configuredKeyEnvs.length > 0) {
    console.log(`  Key env   : ${config.configuredKeyEnvs.join(", ")}`);
  }
  console.log("");
});
