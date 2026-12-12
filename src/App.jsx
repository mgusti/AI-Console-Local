import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Menu, Sparkles, X } from "lucide-react";

import Sidebar from "./components/Sidebar.jsx";
import ChatMessage from "./components/ChatMessage.jsx";
import Composer from "./components/Composer.jsx";
import EmptyState from "./components/EmptyState.jsx";
import SettingsModal from "./components/SettingsModal.jsx";
import { useChatStore } from "./hooks/useChatStore.js";
import { fetchConfig, fetchModels, fetchWorkspace, streamChat, updateConfig } from "./lib/api.js";
import { uid } from "./lib/format.js";
import { buildApiContent, MAX_ATTACHMENTS, readFileAttachment } from "./lib/files.js";
import { KEYS, readJSON, writeJSON } from "./lib/storage.js";

function normalizeBaseURLValue(value) {
  return String(value || "").trim().replace(/\/+$/, "");
}

function mergeSavedBaseURLs(existing, configData, { includeConfigured = false } = {}) {
  const list = Array.isArray(existing) ? [...existing] : [];
  const hasURL = (url) =>
    list.some((item) => normalizeBaseURLValue(item?.baseURL).toLowerCase() === url.toLowerCase());

  const activeURL = normalizeBaseURLValue(configData?.baseURL);
  if (activeURL && !hasURL(activeURL)) {
    list.unshift({
      id: configData?.providerId && configData.providerId !== "custom" ? configData.providerId : uid(),
      label: configData?.providerLabel || configData?.provider || activeURL,
      baseURL: activeURL,
      keyEnv: configData?.forcedKeyEnv || "",
    });
  }

  if (includeConfigured) {
    for (const provider of configData?.providers || []) {
      const clean = normalizeBaseURLValue(provider.baseURL);
      if (provider.configured && clean && !hasURL(clean)) {
        list.push({
          id: provider.id,
          label: provider.label,
          baseURL: clean,
          keyEnv: "",
        });
      }
    }
  }

  return list;
}

export default function App() {
  const {
    conversations,
    activeId,
    activeConversation,
    settings,
    setSettings,
    setActiveId,
    createNewConversation,
    updateConversation,
    updateMessage,
    deleteConversation,
    clearConversations,
  } = useChatStore();

  const [config, setConfig] = useState(null);
  const [savedBaseURLs, setSavedBaseURLs] = useState(() => {
    const saved = readJSON(KEYS.savedBaseURLs, null);
    return Array.isArray(saved) ? saved : [];
  });
  const [models, setModels] = useState([]);
  const [modelsLoading, setModelsLoading] = useState(true);
  const [modelWarning, setModelWarning] = useState("");
  const [workspaceInfo, setWorkspaceInfo] = useState(null);
  const [draft, setDraft] = useState("");
  const [composerAttachments, setComposerAttachments] = useState([]);
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState("");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const abortRef = useRef(null);
  const scrollRef = useRef(null);
  const nearBottomRef = useRef(true);

  const messages = activeConversation?.messages || [];
  const activeModel = settings.model || config?.defaultModel || "";

  const loadModels = useCallback(
    async (force = false, { resetModel = false } = {}) => {
      setModelsLoading(true);
      try {
        let data;
        let lastError;

        // Server dev memakai `node --watch`: menyimpan provider ke .env bisa
        // memicu restart singkat. Coba lagi sebentar agar daftar model tetap termuat.
        for (let attempt = 0; attempt < 3; attempt += 1) {
          try {
            data = await fetchModels({ force });
            lastError = null;
            break;
          } catch (fetchError) {
            lastError = fetchError;
            if (attempt < 2) {
              await new Promise((resolve) => setTimeout(resolve, 800 * (attempt + 1)));
            }
          }
        }

        if (lastError) throw lastError;

        const list = Array.isArray(data.models) ? data.models : [];
        setModels(list);
        setModelWarning(data.warning || "");
        setSettings((prev) => ({
          ...prev,
          model: (resetModel ? "" : prev.model) || data.defaultModel || list[0] || "",
        }));
      } catch (loadError) {
        setModelWarning(loadError.message);
      } finally {
        setModelsLoading(false);
      }
    },
    [setSettings]
  );

  const persistBaseURLs = useCallback((nextList) => {
    setSavedBaseURLs(nextList);
    writeJSON(KEYS.savedBaseURLs, nextList);
  }, []);

  const syncSavedBaseURLs = useCallback(
    (configData, { includeConfigured = false } = {}) => {
      const stored = readJSON(KEYS.savedBaseURLs, null);
      const isInitialSeed = !Array.isArray(stored) || stored.length === 0;
      const merged = mergeSavedBaseURLs(stored, configData, {
        includeConfigured: isInitialSeed || includeConfigured,
      });
      persistBaseURLs(merged);
    },
    [persistBaseURLs]
  );

  const handleSaveBaseURL = useCallback(
    ({ label, baseURL, keyEnv = "" }) => {
      const clean = normalizeBaseURLValue(baseURL);
      if (!clean) return;
      const current = readJSON(KEYS.savedBaseURLs, []);
      const list = Array.isArray(current) ? [...current] : [];
      const idx = list.findIndex(
        (item) => normalizeBaseURLValue(item?.baseURL).toLowerCase() === clean.toLowerCase()
      );
      if (idx >= 0) {
        list[idx] = {
          ...list[idx],
          label: label || list[idx].label,
          baseURL: clean,
          keyEnv,
        };
      } else {
        list.push({
          id: uid(),
          label: label || clean,
          baseURL: clean,
          keyEnv,
        });
      }
      persistBaseURLs(list);
    },
    [persistBaseURLs]
  );

  const handleDeleteBaseURL = useCallback(
    (id) => {
      const current = readJSON(KEYS.savedBaseURLs, []);
      const list = Array.isArray(current) ? current.filter((item) => item.id !== id) : [];
      persistBaseURLs(list);
    },
    [persistBaseURLs]
  );

  const refreshConfig = useCallback(
    async ({ mergeConfiguredProviders = false } = {}) => {
      const data = await fetchConfig();
      setConfig(data);
      syncSavedBaseURLs(data, { includeConfigured: mergeConfiguredProviders });
      return data;
    },
    [syncSavedBaseURLs]
  );

  // Muat ulang daftar key .env saat dialog Pengaturan dibuka.
  useEffect(() => {
    if (!settingsOpen) return;
    refreshConfig().catch(() => {});
  }, [settingsOpen, refreshConfig]);

  // Muat konfigurasi provider dan daftar model sekali saat aplikasi dibuka.
  useEffect(() => {
    let cancelled = false;

    fetchConfig()
      .then((data) => {
        if (cancelled) return;
        const prevBaseURL = readJSON(KEYS.providerBaseURL, "");
        const providerChanged = Boolean(prevBaseURL && data.baseURL && prevBaseURL !== data.baseURL);
        if (data.baseURL) writeJSON(KEYS.providerBaseURL, data.baseURL);

        setConfig(data);
        syncSavedBaseURLs(data);
        setSettings((prev) => ({
          ...prev,
          model: (providerChanged ? "" : prev.model) || data.defaultModel || "",
          workspace: prev.workspace || data.defaultWorkspace || "",
        }));
        loadModels(false, { resetModel: providerChanged });
      })
      .catch((configError) => {
        if (!cancelled) setError(configError.message);
        loadModels();
      });

    return () => {
      cancelled = true;
      abortRef.current?.abort();
    };
  }, [loadModels, setSettings, syncSavedBaseURLs]);

  // Validasi folder workspace setiap kali berubah (mis. setelah disimpan).
  useEffect(() => {
    const pathValue = settings.workspace?.trim();
    if (!pathValue) {
      setWorkspaceInfo(null);
      return undefined;
    }

    let cancelled = false;
    fetchWorkspace(pathValue)
      .then((info) => {
        if (!cancelled) setWorkspaceInfo(info);
      })
      .catch((workspaceError) => {
        if (!cancelled) {
          setWorkspaceInfo({
            path: pathValue,
            name: pathValue.split(/[\\/]/).filter(Boolean).pop() || pathValue,
            error: workspaceError.message,
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [settings.workspace]);

  const checkWorkspace = useCallback(async (pathValue) => {
    const info = await fetchWorkspace(pathValue);
    setWorkspaceInfo(info);
    return info;
  }, []);

  // Auto-scroll ke bawah saat ada pesan baru / token baru.
  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    if (nearBottomRef.current) {
      element.scrollTop = element.scrollHeight;
    }
  }, [messages, streaming, activeId]);

  useEffect(() => {
    nearBottomRef.current = true;
    setError("");
    const element = scrollRef.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [activeId]);

  useEffect(() => {
    document.title = activeConversation?.title
      ? `${activeConversation.title} · AI Console`
      : "AI Console";
  }, [activeConversation?.title]);

  const stop = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  const runCompletion = useCallback(
    async (conversationId, history) => {
      const model = settings.model || config?.defaultModel || "";
      const assistantId = uid();

      updateConversation(conversationId, (conversation) => ({
        ...conversation,
        updatedAt: Date.now(),
        messages: [
          ...conversation.messages,
          {
            id: assistantId,
            role: "assistant",
            content: "",
            createdAt: Date.now(),
            model: model || "default",
            pending: true,
          },
        ],
      }));

      const controller = new AbortController();
      abortRef.current = controller;
      setStreaming(true);
      setError("");

      let acc = "";
      let toolList = [];

      try {
        await streamChat({
          messages: history.map(({ role, content, attachments }) => ({
            role,
            content: buildApiContent(content, attachments),
          })),
          model,
          temperature: settings.temperature,
          maxTokens: settings.maxTokens,
          systemPrompt: settings.systemPrompt,
          workspace: settings.workspace,
          agent: settings.agentMode,
          allowWrite: settings.allowWrite,
          allowCommand: settings.allowCommand,
          fullAccess: settings.fullAccess,
          signal: controller.signal,
          onDelta: (delta) => {
            acc += delta;
            updateMessage(conversationId, assistantId, { content: acc });
          },
          onUsage: (usage) => {
            updateMessage(conversationId, assistantId, { usage });
          },
          onTool: (tool) => {
            toolList = [
              ...toolList.filter((item) => item.id !== tool.id),
              { ...tool, status: "running" },
            ];
            updateMessage(conversationId, assistantId, { tools: toolList });
          },
          onToolResult: (result) => {
            toolList = toolList.map((item) =>
              item.id === result.id
                ? {
                    ...item,
                    status: result.ok ? "ok" : "error",
                    output: result.output,
                    ms: result.ms,
                  }
                : item
            );
            updateMessage(conversationId, assistantId, { tools: toolList });
          },
          onNotice: (notice) => {
            updateMessage(conversationId, assistantId, { notice });
          },
        });

        updateMessage(conversationId, assistantId, { pending: false });
      } catch (streamError) {
        if (controller.signal.aborted) {
          updateMessage(conversationId, assistantId, {
            pending: false,
            stopped: true,
            content: acc,
          });
        } else {
          updateMessage(conversationId, assistantId, {
            pending: false,
            content: acc,
            error: streamError.message,
          });
          setError(streamError.message);
        }
      } finally {
        setStreaming(false);
        abortRef.current = null;
      }
    },
    [config?.defaultModel, settings, updateConversation, updateMessage]
  );

  const handleAddFiles = useCallback(async (fileList) => {
    const files = Array.from(fileList || []);
    if (files.length === 0) return;

    const remaining = MAX_ATTACHMENTS - composerAttachments.length;
    if (remaining <= 0) {
      setError(`Maksimal ${MAX_ATTACHMENTS} file per pesan.`);
      return;
    }

    const selected = files.slice(0, remaining);
    const results = await Promise.allSettled(selected.map((file) => readFileAttachment(file)));
    const next = [];
    const errors = [];

    for (const result of results) {
      if (result.status === "fulfilled") next.push(result.value);
      else errors.push(result.reason?.message || "Gagal membaca file");
    }

    if (next.length > 0) {
      setComposerAttachments((prev) => [...prev, ...next].slice(0, MAX_ATTACHMENTS));
    }
    if (files.length > remaining) {
      errors.push(`Hanya ${remaining} file pertama yang ditambahkan (maks. ${MAX_ATTACHMENTS}).`);
    }
    if (errors.length > 0) setError(errors.join(" "));
  }, [composerAttachments.length]);

  const handleRemoveAttachment = useCallback((id) => {
    setComposerAttachments((prev) => prev.filter((file) => file.id !== id));
  }, []);

  const handleSend = useCallback(
    (rawText, pendingAttachments = composerAttachments) => {
      const content = rawText.trim();
      const attachments = Array.isArray(pendingAttachments) ? pendingAttachments : [];
      if ((!content && attachments.length === 0) || streaming) return;

      // Simpan metadata lampiran ke riwayat. Data URL gambar TIDAK disimpan
      // ke localStorage agar tidak membengkak; gambar tetap dikirim ke API.
      const storedAttachments = attachments.map((file) => {
        if (file.kind === "image") {
          return { id: file.id, kind: "image", name: file.name, size: file.size, type: file.type };
        }
        return { ...file };
      });

      setDraft("");
      setComposerAttachments([]);
      setError("");
      setSidebarOpen(false);

      let target = activeConversation;
      if (!target) {
        target = createNewConversation();
      }

      const conversationId = target.id;
      const userMessage = {
        id: uid(),
        role: "user",
        content,
        attachments: storedAttachments,
        createdAt: Date.now(),
      };

      // Untuk request saat ini, pakai attachments lengkap (termasuk dataUrl gambar).
      const history = [...(target.messages || []), { ...userMessage, attachments }];
      const isFirstMessage = (target.messages || []).length === 0;
      const titleSource = content || attachments[0]?.name || "Percakapan baru";

      updateConversation(conversationId, (conversation) => ({
        ...conversation,
        title: isFirstMessage
          ? titleSource.replace(/\s+/g, " ").slice(0, 48).trimEnd() +
            (titleSource.length > 48 ? "…" : "")
          : conversation.title,
        updatedAt: Date.now(),
        messages: [...conversation.messages, userMessage],
      }));

      nearBottomRef.current = true;
      runCompletion(conversationId, history);
    },
    [activeConversation, composerAttachments, createNewConversation, runCompletion, streaming, updateConversation]
  );

  const handleRegenerate = useCallback(() => {
    if (!activeConversation || streaming) return;

    const currentMessages = activeConversation.messages;
    let lastUserIndex = -1;
    for (let index = currentMessages.length - 1; index >= 0; index -= 1) {
      if (currentMessages[index].role === "user") {
        lastUserIndex = index;
        break;
      }
    }
    if (lastUserIndex === -1) return;

    const history = currentMessages.slice(0, lastUserIndex + 1);
    updateConversation(activeConversation.id, (conversation) => ({
      ...conversation,
      messages: history,
    }));
    nearBottomRef.current = true;
    runCompletion(activeConversation.id, history);
  }, [activeConversation, runCompletion, streaming, updateConversation]);

  const handleNewChat = useCallback(() => {
    stop();
    setDraft("");
    setComposerAttachments([]);
    setError("");
    createNewConversation();
    setSidebarOpen(false);
  }, [createNewConversation, stop]);

  const handleSelectConversation = useCallback(
    (id) => {
      if (id === activeId) {
        setSidebarOpen(false);
        return;
      }
      stop();
      setActiveId(id);
      setComposerAttachments([]);
      setSidebarOpen(false);
    },
    [activeId, setActiveId, stop]
  );

  const handleDeleteConversation = useCallback(
    (id) => {
      const target = conversations.find((conversation) => conversation.id === id);
      if (!window.confirm(`Hapus percakapan "${target?.title || "ini"}"?`)) return;
      if (id === activeId) stop();
      deleteConversation(id);
    },
    [activeId, conversations, deleteConversation, stop]
  );

  const handleClearAll = useCallback(() => {
    stop();
    clearConversations();
    createNewConversation();
  }, [clearConversations, createNewConversation, stop]);

  const handleSaveSettings = useCallback(
    async (nextSettings) => {
      const { baseURL, keyEnv, ...restSettings } = nextSettings;
      const normalized = {
        ...restSettings,
        workspace: String(restSettings.workspace || "").trim(),
      };

      if (normalized.agentMode && !normalized.workspace) {
        throw new Error("Pilih folder project terlebih dahulu untuk mengaktifkan coding agent");
      }

      if (normalized.workspace) {
        const info = await fetchWorkspace(normalized.workspace);
        normalized.workspace = info.path;
        setWorkspaceInfo(info);
      }

      const nextBaseURL = normalizeBaseURLValue(baseURL);
      const nextKeyEnv = String(keyEnv || "").trim();
      const baseURLChanged = Boolean(nextBaseURL && nextBaseURL !== (config?.baseURL || ""));
      const keyEnvChanged = nextKeyEnv !== (config?.forcedKeyEnv || "");

      if (nextBaseURL) {
        const currentList = readJSON(KEYS.savedBaseURLs, []);
        const existing = Array.isArray(currentList)
          ? currentList.find(
              (item) => normalizeBaseURLValue(item?.baseURL).toLowerCase() === nextBaseURL.toLowerCase()
            )
          : null;
        if (existing && existing.keyEnv !== nextKeyEnv) {
          handleSaveBaseURL({
            label: existing.label,
            baseURL: existing.baseURL,
            keyEnv: nextKeyEnv,
          });
        }
      }

      if (baseURLChanged || keyEnvChanged) {
        const updatedConfig = await updateConfig({
          baseURL: nextBaseURL || config?.baseURL,
          keyEnv: nextKeyEnv,
        });
        setConfig(updatedConfig);
        syncSavedBaseURLs(updatedConfig);
        if (updatedConfig.baseURL) {
          writeJSON(KEYS.providerBaseURL, updatedConfig.baseURL);
        }

        const modelEdited = normalized.model !== settings.model;
        if (baseURLChanged && !modelEdited) {
          normalized.model = updatedConfig.defaultModel || "";
        }

        setSettings(normalized);
        await loadModels(true, { resetModel: baseURLChanged && !modelEdited });
        return;
      }

      setSettings(normalized);
    },
    [
      config?.baseURL,
      config?.forcedKeyEnv,
      handleSaveBaseURL,
      loadModels,
      setSettings,
      settings.model,
      syncSavedBaseURLs,
    ]
  );

  const handleSwitchProvider = useCallback(
    async (profile) => {
      const nextBaseURL = normalizeBaseURLValue(profile?.baseURL);
      if (!nextBaseURL) throw new Error("AI_BASE_URL tidak valid");

      if (nextBaseURL === normalizeBaseURLValue(config?.baseURL)) return;

      const nextKeyEnv = String(profile?.forcedKeyEnv || "").trim();
      const updatedConfig = await updateConfig({
        baseURL: nextBaseURL,
        keyEnv: nextKeyEnv,
      });

      setConfig(updatedConfig);
      syncSavedBaseURLs(updatedConfig);
      if (updatedConfig.baseURL) {
        writeJSON(KEYS.providerBaseURL, updatedConfig.baseURL);
      }

      if (!updatedConfig.hasApiKey) {
        setError(
          `API key untuk ${updatedConfig.keyEnv || "provider"} belum diset di .env. ` +
            "Tambahkan key tersebut atau pilih provider lain."
        );
      } else {
        setError("");
      }

      // Model lama belum tentu ada di provider baru; mulai dari default provider.
      setSettings((prev) => ({ ...prev, model: updatedConfig.defaultModel || "" }));
      // Muat model di latar belakang agar popover langsung tertutup.
      loadModels(true, { resetModel: true }).catch(() => {});
    },
    [config?.baseURL, loadModels, setSettings, syncSavedBaseURLs]
  );

  const handleScroll = (event) => {
    const element = event.currentTarget;
    nearBottomRef.current =
      element.scrollHeight - element.scrollTop - element.clientHeight < 140;
  };

  // Shortcut: Ctrl/Cmd + K (chat baru), Ctrl/Cmd + , (pengaturan)
  useEffect(() => {
    const onKeyDown = (event) => {
      const meta = event.ctrlKey || event.metaKey;
      if (!meta) return;

      if (event.key.toLowerCase() === "k") {
        event.preventDefault();
        handleNewChat();
      } else if (event.key === ",") {
        event.preventDefault();
        setSettingsOpen(true);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleNewChat]);

  const modelOptions = useMemo(() => {
    if (settings.model && !models.includes(settings.model)) {
      return [settings.model, ...models];
    }
    return models;
  }, [models, settings.model]);

  const apiDisabled = config ? !config.hasApiKey : false;

  return (
    <div className={`app ${sidebarOpen ? "app--sidebar-open" : ""}`}>
      <Sidebar
        conversations={conversations}
        activeId={activeId}
        config={config}
        workspaceInfo={workspaceInfo}
        settings={settings}
        savedBaseURLs={savedBaseURLs}
        streaming={streaming}
        onSelect={handleSelectConversation}
        onNew={handleNewChat}
        onDelete={handleDeleteConversation}
        onOpenSettings={() => setSettingsOpen(true)}
        onSwitchProvider={handleSwitchProvider}
        onRefreshConfig={refreshConfig}
        onClose={() => setSidebarOpen(false)}
      />

      <main className="main">
        <header className="topbar">
          <button
            type="button"
            className="icon-btn topbar__menu"
            onClick={() => setSidebarOpen(true)}
            aria-label="Buka menu"
          >
            <Menu size={19} />
          </button>

          <div className="topbar__title">
            <h1>{activeConversation?.title || "AI Console"}</h1>
            <span>
              {streaming ? (
                <>
                  <span className="dot dot--ok dot--pulse" /> sedang menulis…
                </>
              ) : (
                <>
                  <Sparkles size={11} /> {activeModel || "model default"}
                </>
              )}
            </span>
          </div>
        </header>

        <div className="chat-scroll" ref={scrollRef} onScroll={handleScroll}>
          <div className="chat">
            {messages.length === 0 ? (
              <EmptyState onPick={handleSend} disabled={apiDisabled} config={config} />
            ) : (
              messages.map((message, index) => (
                <ChatMessage
                  key={message.id}
                  message={message}
                  isLast={index === messages.length - 1}
                  onRegenerate={handleRegenerate}
                  onStop={stop}
                />
              ))
            )}
          </div>
        </div>

        {error && (
          <div className="error-banner" role="alert">
            <AlertTriangle size={15} />
            <span>{error}</span>
            <button
              type="button"
              className="icon-btn icon-btn--small"
              onClick={() => setError("")}
              aria-label="Tutup peringatan"
            >
              <X size={14} />
            </button>
          </div>
        )}

        <Composer
          value={draft}
          onChange={setDraft}
          onSend={handleSend}
          onStop={stop}
          streaming={streaming}
          disabled={apiDisabled}
          models={modelOptions}
          model={settings.model}
          defaultModel={config?.defaultModel || ""}
          modelsLoading={modelsLoading}
          onModelChange={(value) =>
            setSettings((prev) => ({ ...prev, model: value }))
          }
          attachments={composerAttachments}
          onAddFiles={handleAddFiles}
          onRemoveAttachment={handleRemoveAttachment}
        />
      </main>

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        onSave={handleSaveSettings}
        onCheckWorkspace={checkWorkspace}
        workspaceInfo={workspaceInfo}
        models={models}
        modelsLoading={modelsLoading}
        modelWarning={modelWarning}
        onRefreshModels={() => loadModels(true)}
        config={config}
        savedBaseURLs={savedBaseURLs}
        onSaveBaseURL={handleSaveBaseURL}
        onDeleteBaseURL={handleDeleteBaseURL}
        onRefreshConfig={refreshConfig}
        onClearAll={handleClearAll}
      />
    </div>
  );
}
