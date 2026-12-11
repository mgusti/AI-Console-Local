import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Bot,
  Check,
  Cpu,
  FilePenLine,
  FolderOpen,
  KeyRound,
  Loader2,
  Plus,
  Power,
  RefreshCw,
  RotateCw,
  Server,
  ShieldAlert,
  SlidersHorizontal,
  Terminal,
  Trash2,
  X,
} from "lucide-react";

import { fetchHealth, restartServer, shutdownServer } from "../lib/api.js";

function matchProviderFromURL(urlValue, providers = []) {
  try {
    const hostname = new URL(String(urlValue || "").trim()).hostname.toLowerCase();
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

export default function SettingsModal({
  open,
  onClose,
  settings,
  onSave,
  onCheckWorkspace,
  workspaceInfo,
  models,
  modelsLoading,
  modelWarning,
  onRefreshModels,
  config,
  savedBaseURLs = [],
  onSaveBaseURL,
  onDeleteBaseURL,
  onRefreshConfig,
  onClearAll,
}) {
  const [draft, setDraft] = useState(settings);
  const [draftBaseURL, setDraftBaseURL] = useState("");
  const [draftKeyEnv, setDraftKeyEnv] = useState("");
  const [addingBaseURL, setAddingBaseURL] = useState(false);
  const [newLabel, setNewLabel] = useState("");
  const [newBaseURL, setNewBaseURL] = useState("");
  const [newKeyEnv, setNewKeyEnv] = useState("");
  const [newURLError, setNewURLError] = useState("");
  const [refreshingConfig, setRefreshingConfig] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [checking, setChecking] = useState(false);
  const [checkResult, setCheckResult] = useState(null);
  const [serverBusy, setServerBusy] = useState("");
  const [serverMessage, setServerMessage] = useState("");
  const [serverError, setServerError] = useState("");
  const [serverStopped, setServerStopped] = useState(false);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    const justOpened = open && !wasOpenRef.current;
    wasOpenRef.current = open;
    if (justOpened) {
      setDraft(settings);
      setDraftBaseURL(config?.baseURL || "");
      setDraftKeyEnv(config?.forcedKeyEnv || "");
      setAddingBaseURL(false);
      setNewLabel("");
      setNewBaseURL("");
      setNewKeyEnv("");
      setNewURLError("");
      setSaveError("");
      setCheckResult(null);
      setServerBusy("");
      setServerMessage("");
      setServerError("");
      setServerStopped(false);
    }
  }, [open, settings, config?.baseURL, config?.forcedKeyEnv]);

  useEffect(() => {
    if (open && !draftBaseURL && config?.baseURL) {
      setDraftBaseURL(config.baseURL);
      setDraftKeyEnv(config.forcedKeyEnv || "");
    }
  }, [open, draftBaseURL, config?.baseURL, config?.forcedKeyEnv]);

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  const providers = useMemo(() => config?.providers || [], [config?.providers]);
  const configuredKeyEnvs = useMemo(
    () => config?.configuredKeyEnvs || [],
    [config?.configuredKeyEnvs]
  );

  const matchedProvider = useMemo(
    () => matchProviderFromURL(draftBaseURL, providers),
    [draftBaseURL, providers]
  );

  const baseURLOptions = useMemo(() => {
    const cleanActive = String(draftBaseURL || "").trim().replace(/\/+$/, "");
    if (
      cleanActive &&
      !savedBaseURLs.some(
        (item) => item.baseURL.toLowerCase() === cleanActive.toLowerCase()
      )
    ) {
      return [
        {
          id: "__active__",
          label: matchedProvider?.label || cleanActive,
          baseURL: cleanActive,
          keyEnv: draftKeyEnv || "",
          temporary: true,
        },
        ...savedBaseURLs,
      ];
    }
    return savedBaseURLs;
  }, [draftBaseURL, draftKeyEnv, matchedProvider?.label, savedBaseURLs]);

  const selectedSavedItem = useMemo(() => {
    const clean = String(draftBaseURL || "").trim().replace(/\/+$/, "").toLowerCase();
    return savedBaseURLs.find((item) => item.baseURL.toLowerCase() === clean) || null;
  }, [draftBaseURL, savedBaseURLs]);

  const keyEnvOptions = useMemo(() => {
    if (draftKeyEnv && !configuredKeyEnvs.includes(draftKeyEnv)) {
      return [draftKeyEnv, ...configuredKeyEnvs];
    }
    return configuredKeyEnvs;
  }, [configuredKeyEnvs, draftKeyEnv]);

  const keyPreview = useMemo(() => {
    if (draftKeyEnv) {
      const present = configuredKeyEnvs.includes(draftKeyEnv);
      return {
        ok: present,
        text: present
          ? `Akan memakai ${draftKeyEnv} dari .env`
          : `${draftKeyEnv} belum ada nilainya di .env`,
      };
    }

    if (matchedProvider) {
      if (configuredKeyEnvs.includes(matchedProvider.keyEnv)) {
        return { ok: true, text: `Otomatis memilih ${matchedProvider.keyEnv}` };
      }
      if (configuredKeyEnvs.includes("AI_API_KEY")) {
        return { ok: true, text: `Otomatis memakai AI_API_KEY (fallback)` };
      }
      if (matchedProvider.keyOptional) {
        return { ok: true, text: `${matchedProvider.label} lokal (API key opsional)` };
      }
      return {
        ok: false,
        text: `${matchedProvider.keyEnv} belum diset di .env`,
      };
    }

    if (configuredKeyEnvs.includes("AI_API_KEY")) {
      return { ok: true, text: "Otomatis memakai AI_API_KEY" };
    }
    return {
      ok: false,
      text: "Pilih salah satu API key dari .env atau isi key untuk host ini",
    };
  }, [configuredKeyEnvs, draftKeyEnv, matchedProvider]);

  if (!open) return null;

  const modelOptions = models.includes(draft.model) || !draft.model
    ? models
    : [draft.model, ...models];

  const activeInfo =
    checkResult ||
    (workspaceInfo &&
    draft.workspace &&
    workspaceInfo.path &&
    workspaceInfo.path.toLowerCase() === draft.workspace.trim().toLowerCase()
      ? workspaceInfo
      : null);

  const handleCheckWorkspace = async () => {
    const pathValue = String(draft.workspace || "").trim();
    if (!pathValue) {
      setCheckResult({ error: "Isi path folder project terlebih dahulu" });
      return;
    }

    setChecking(true);
    setCheckResult(null);
    try {
      const info = await onCheckWorkspace(pathValue);
      setCheckResult(info);
      setDraft((current) => ({ ...current, workspace: info.path }));
    } catch (error) {
      setCheckResult({ error: error.message });
    } finally {
      setChecking(false);
    }
  };

  const handleRefreshEnv = async () => {
    if (!onRefreshConfig || refreshingConfig) return;
    setRefreshingConfig(true);
    try {
      await onRefreshConfig({ mergeConfiguredProviders: true });
    } catch (error) {
      setSaveError(error.message);
    } finally {
      setRefreshingConfig(false);
    }
  };

  const handleAddBaseURL = () => {
    const raw = String(newBaseURL || "").trim().replace(/\/+$/, "");
    if (!raw) {
      setNewURLError("Isi AI_BASE_URL terlebih dahulu");
      return;
    }

    let parsed;
    try {
      parsed = new URL(raw);
    } catch {
      setNewURLError("URL tidak valid (contoh: https://api.artbloom.tech/v1)");
      return;
    }

    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      setNewURLError("Gunakan protokol http:// atau https://");
      return;
    }

    const providerMatch = matchProviderFromURL(raw, providers);
    const label = String(newLabel || "").trim() || providerMatch?.label || parsed.host;

    onSaveBaseURL?.({
      label,
      baseURL: raw,
      keyEnv: newKeyEnv,
    });

    setDraftBaseURL(raw);
    setDraftKeyEnv(newKeyEnv);
    setNewLabel("");
    setNewBaseURL("");
    setNewKeyEnv("");
    setNewURLError("");
    setAddingBaseURL(false);
  };

  const handleRemoveSelectedBaseURL = () => {
    if (!selectedSavedItem || savedBaseURLs.length <= 1) return;
    const remaining = savedBaseURLs.filter((item) => item.id !== selectedSavedItem.id);
    onDeleteBaseURL?.(selectedSavedItem.id);
    const fallback = remaining[0];
    if (fallback) {
      setDraftBaseURL(fallback.baseURL);
      setDraftKeyEnv(fallback.keyEnv || "");
    }
  };

  const submit = async (event) => {
    event.preventDefault();
    if (saving) return;

    setSaving(true);
    setSaveError("");
    try {
      await onSave({
        ...draft,
        baseURL: String(draftBaseURL || "").trim(),
        keyEnv: draftKeyEnv,
        workspace: String(draft.workspace || "").trim(),
        temperature: Number(draft.temperature),
        maxTokens: Number(draft.maxTokens) || 0,
      });
      onClose();
    } catch (error) {
      setSaveError(error.message);
    } finally {
      setSaving(false);
    }
  };

  const waitForNewServer = async (oldPid) => {
    const deadline = Date.now() + 25_000;
    while (Date.now() < deadline) {
      try {
        const health = await fetchHealth();
        if (health?.ok && health.pid && health.pid !== oldPid) return health;
      } catch {
        // server sedang mati / belum siap
      }
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    return null;
  };

  const handleRestartServer = async () => {
    if (serverBusy) return;
    const confirmed = window.confirm(
      "Restart paksa server localhost:3001?\n\nPermintaan yang sedang berjalan akan terputus. Halaman dimuat ulang otomatis setelah server siap."
    );
    if (!confirmed) return;

    setServerBusy("restart");
    setServerError("");
    setServerMessage("Merestart server…");
    try {
      const info = await restartServer();
      const health = await waitForNewServer(info.pid);
      if (!health) {
        throw new Error("Server baru belum merespons. Cek terminal lalu jalankan npm start.");
      }
      setServerMessage(`Server aktif kembali (PID ${health.pid}). Memuat ulang…`);
      window.setTimeout(() => window.location.reload(), 500);
    } catch (error) {
      setServerMessage("");
      setServerError(error.message);
    } finally {
      setServerBusy("");
    }
  };

  const handleShutdownServer = async () => {
    if (serverBusy) return;
    const confirmed = window.confirm(
      "Matikan paksa server localhost:3001?\n\nPort 3001 akan dibebaskan. Jalankan npm start (atau npm run dev) untuk menyalakannya lagi."
    );
    if (!confirmed) return;

    setServerBusy("shutdown");
    setServerError("");
    setServerMessage("Mematikan server…");
    try {
      const info = await shutdownServer();
      setServerStopped(true);
      setServerMessage(
        `Server (PID ${info.pid}) dimatikan. Terminal proses Node juga berhenti. Jalankan npm start untuk menyalakan lagi.`
      );
    } catch (error) {
      setServerMessage("");
      setServerError(error.message);
    } finally {
      setServerBusy("");
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="settings-title">
        <header className="modal__header">
          <div>
            <h2 id="settings-title">Pengaturan</h2>
            <p>Atur model dan perilaku asisten untuk semua percakapan.</p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Tutup">
            <X size={18} />
          </button>
        </header>

        <form className="modal__body" onSubmit={submit}>
          <section className="form-section">
            <div className="form-section__title">
              <FolderOpen size={15} /> Workspace & coding agent
            </div>

            <label className="field">
              <span className="field__label">Folder project</span>
              <div className="field__row">
                <input
                  type="text"
                  value={draft.workspace || ""}
                  onChange={(event) => {
                    setCheckResult(null);
                    setDraft({ ...draft, workspace: event.target.value });
                  }}
                  placeholder="C:\path\ke\project"
                  spellCheck="false"
                />
                <button
                  type="button"
                  className="btn btn--ghost workspace-check"
                  onClick={handleCheckWorkspace}
                  disabled={checking}
                >
                  {checking ? <Loader2 size={14} className="spin" /> : "Cek"}
                </button>
              </div>

              {activeInfo?.error ? (
                <span className="field__hint field__hint--warn">
                  <AlertTriangle size={12} /> {activeInfo.error}
                </span>
              ) : activeInfo?.path ? (
                <span className="field__hint field__hint--ok">
                  <Check size={12} /> Folder valid: <span className="mono">{activeInfo.path}</span>
                </span>
              ) : (
                <span className="field__hint">
                  Path absolut ke folder project. Agent hanya bisa mengakses folder ini.
                </span>
              )}
            </label>

            <div className="toggle-list">
              <label className="toggle-row">
                <span className="toggle-row__text">
                  <strong>
                    <Bot size={14} /> Coding agent
                  </strong>
                  <small>
                    AI boleh membaca dan mencari file. Tanpa ini, chat berjalan seperti biasa.
                  </small>
                </span>
                <input
                  type="checkbox"
                  className="switch"
                  checked={Boolean(draft.agentMode)}
                  onChange={(event) =>
                    setDraft({ ...draft, agentMode: event.target.checked })
                  }
                />
              </label>

              <label className="toggle-row">
                <span className="toggle-row__text">
                  <strong>
                    <FilePenLine size={14} /> Izinkan mengubah file
                  </strong>
                  <small>
                    {config?.allowWriteEnabled === false
                      ? "Dimatikan permanen lewat AGENT_ALLOW_WRITE=0 di .env."
                      : "AI bisa membuat, menulis ulang, dan mengedit file project."}
                  </small>
                </span>
                <input
                  type="checkbox"
                  className="switch"
                  checked={Boolean(draft.allowWrite)}
                  disabled={!draft.agentMode || config?.allowWriteEnabled === false}
                  onChange={(event) =>
                    setDraft({ ...draft, allowWrite: event.target.checked })
                  }
                />
              </label>

              <label className="toggle-row">
                <span className="toggle-row__text">
                  <strong>
                    <Terminal size={14} /> Izinkan menjalankan command
                  </strong>
                  <small>
                    {config?.allowCommandEnabled === false
                      ? "Dimatikan permanen lewat AGENT_ALLOW_COMMAND=0 di .env."
                      : "Command berjalan di folder project (test, lint, build, git, dll)."}
                  </small>
                </span>
                <input
                  type="checkbox"
                  className="switch"
                  checked={Boolean(draft.allowCommand)}
                  disabled={!draft.agentMode || config?.allowCommandEnabled === false}
                  onChange={(event) =>
                    setDraft({ ...draft, allowCommand: event.target.checked })
                  }
                />
              </label>

              <label className="toggle-row toggle-row--danger">
                <span className="toggle-row__text">
                  <strong>
                    <ShieldAlert size={14} /> Akses penuh (file sensitif & folder terabaikan)
                  </strong>
                  <small>
                    {config?.allowFullAccessEnabled === false
                      ? "Dimatikan permanen lewat AGENT_ALLOW_FULL_ACCESS=0 di .env."
                      : "Membuka .env, kredensial, kunci privat, node_modules, .git, dan dist. Tool file tetap dibatasi di dalam workspace; command berjalan seperti terminal biasa. Gunakan hanya untuk project yang kamu percayai."}
                  </small>
                </span>
                <input
                  type="checkbox"
                  className="switch"
                  checked={Boolean(draft.fullAccess)}
                  disabled={!draft.agentMode || config?.allowFullAccessEnabled === false}
                  onChange={(event) =>
                    setDraft({ ...draft, fullAccess: event.target.checked })
                  }
                />
              </label>
            </div>

            {draft.agentMode && draft.fullAccess && (
              <p className="field__hint field__hint--danger">
                <ShieldAlert size={12} /> Akses penuh aktif. Agent bisa membaca file sensitif seperti
                .env, dan menulisnya jika izin ubah file aktif. Jangan aktifkan untuk project yang
                tidak kamu percayai.
              </p>
            )}

            {draft.agentMode && (draft.allowWrite || draft.allowCommand) && (
              <p className="field__hint field__hint--warn">
                <AlertTriangle size={12} /> Agent dapat mengubah file dan menjalankan command nyata.
                Pastikan folder dan instruksimu benar.
              </p>
            )}

            <p className="field__hint">
              Coding agent membutuhkan model yang mendukung function calling. Jika tidak didukung,
              AI Console otomatis kembali ke mode chat biasa.
            </p>
          </section>

          <section className="form-section">
            <div className="form-section__title">
              <Cpu size={15} /> Model
            </div>

            <label className="field">
              <span className="field__label">Model aktif</span>
              <div className="field__row">
                <select
                  value={draft.model}
                  onChange={(event) => setDraft({ ...draft, model: event.target.value })}
                >
                  <option value="">Default dari .env</option>
                  {modelOptions.map((model) => (
                    <option key={model} value={model}>
                      {model}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="icon-btn icon-btn--bordered"
                  onClick={onRefreshModels}
                  disabled={modelsLoading}
                  title="Muat ulang daftar model"
                  aria-label="Muat ulang daftar model"
                >
                  {modelsLoading ? <Loader2 size={16} className="spin" /> : <RefreshCw size={16} />}
                </button>
              </div>
              {modelWarning && (
                <span className="field__hint field__hint--warn">
                  <AlertTriangle size={12} /> {modelWarning}
                </span>
              )}
              {!modelsLoading && models.length <= 1 && !modelWarning && (
                <span className="field__hint">
                  Provider tidak mengembalikan daftar model. Isi nama model manual di bawah.
                </span>
              )}
            </label>

            <label className="field">
              <span className="field__label">Nama model kustom</span>
              <input
                type="text"
                value={draft.model}
                onChange={(event) => setDraft({ ...draft, model: event.target.value })}
                placeholder="contoh: ngebug/bug-vela"
                spellCheck="false"
              />
              <span className="field__hint">
                Harus sama persis dengan ID model dari provider. Kosongkan untuk memakai .env.
              </span>
            </label>
          </section>

          <section className="form-section">
            <div className="form-section__title">
              <SlidersHorizontal size={15} /> Perilaku
            </div>

            <label className="field">
              <span className="field__label">System prompt</span>
              <textarea
                rows={4}
                value={draft.systemPrompt}
                onChange={(event) => setDraft({ ...draft, systemPrompt: event.target.value })}
                placeholder="Instruksi dasar untuk asisten…"
              />
            </label>

            <div className="field-grid">
              <label className="field">
                <span className="field__label">
                  Temperature <span className="field__value">{Number(draft.temperature).toFixed(1)}</span>
                </span>
                <input
                  type="range"
                  min="0"
                  max="2"
                  step="0.1"
                  value={draft.temperature}
                  onChange={(event) => setDraft({ ...draft, temperature: event.target.value })}
                />
                <span className="field__hint">0 = fokus & konsisten, 2 = lebih kreatif.</span>
              </label>

              <label className="field">
                <span className="field__label">Maks. token</span>
                <input
                  type="number"
                  min="0"
                  max="32000"
                  step="128"
                  value={draft.maxTokens}
                  onChange={(event) => setDraft({ ...draft, maxTokens: event.target.value })}
                />
                <span className="field__hint">0 = ikut default provider.</span>
              </label>
            </div>
          </section>

          <section className="form-section form-section--info">
            <div className="form-section__title">
              <KeyRound size={15} /> Koneksi &amp; provider (.env)
            </div>

            <label className="field">
              <span className="field__label">AI_BASE_URL tersimpan</span>
              <div className="field__row">
                <select
                  value={String(draftBaseURL || "").trim().replace(/\/+$/, "")}
                  onChange={(event) => {
                    const nextURL = event.target.value;
                    const found = baseURLOptions.find((item) => item.baseURL === nextURL);
                    setDraftBaseURL(nextURL);
                    setDraftKeyEnv(found?.keyEnv || "");
                  }}
                >
                  {baseURLOptions.map((item) => (
                    <option key={item.id} value={item.baseURL}>
                      {item.label} — {item.baseURL}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="icon-btn icon-btn--bordered"
                  onClick={() => {
                    setNewURLError("");
                    setAddingBaseURL((prev) => !prev);
                  }}
                  title="Tambah AI_BASE_URL baru"
                  aria-label="Tambah AI_BASE_URL baru"
                >
                  <Plus size={16} />
                </button>
                <button
                  type="button"
                  className="icon-btn icon-btn--bordered"
                  onClick={handleRemoveSelectedBaseURL}
                  disabled={!selectedSavedItem || savedBaseURLs.length <= 1}
                  title="Hapus AI_BASE_URL terpilih dari daftar"
                  aria-label="Hapus AI_BASE_URL terpilih dari daftar"
                >
                  <Trash2 size={15} />
                </button>
                <button
                  type="button"
                  className="icon-btn icon-btn--bordered"
                  onClick={handleRefreshEnv}
                  disabled={refreshingConfig}
                  title="Muat ulang daftar key dari .env"
                  aria-label="Muat ulang daftar key dari .env"
                >
                  {refreshingConfig ? (
                    <Loader2 size={16} className="spin" />
                  ) : (
                    <RefreshCw size={16} />
                  )}
                </button>
              </div>
              <span className="field__hint">
                Pilih dari daftar tersimpan atau tekan <strong>+</strong> untuk menambah dan
                menyimpan URL baru.
              </span>
            </label>

            {addingBaseURL && (
              <div className="base-url-add">
                <div className="base-url-add__head">
                  <span>Tambah AI_BASE_URL baru</span>
                  <button
                    type="button"
                    className="icon-btn icon-btn--small"
                    onClick={() => setAddingBaseURL(false)}
                    aria-label="Tutup form tambah URL"
                  >
                    <X size={14} />
                  </button>
                </div>

                {providers.length > 0 && (
                  <div className="preset-chips" aria-label="Isi cepat preset provider">
                    {providers.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        className={`preset-chip ${item.configured ? "preset-chip--configured" : ""}`}
                        onClick={() => {
                          setNewLabel(item.label);
                          setNewBaseURL(item.baseURL);
                          setNewKeyEnv("");
                          setNewURLError("");
                        }}
                      >
                        {item.label}
                        {item.configured ? <Check size={11} /> : null}
                      </button>
                    ))}
                  </div>
                )}

                <label className="field">
                  <span className="field__label">Nama / label (opsional)</span>
                  <input
                    type="text"
                    value={newLabel}
                    onChange={(event) => setNewLabel(event.target.value)}
                    placeholder="contoh: artbloom, OpenAI, Proxy Lokal"
                  />
                </label>

                <label className="field">
                  <span className="field__label">Base URL</span>
                  <input
                    type="url"
                    value={newBaseURL}
                    onChange={(event) => {
                      setNewBaseURL(event.target.value);
                      setNewURLError("");
                    }}
                    placeholder="https://api.artbloom.tech/v1"
                    spellCheck="false"
                  />
                </label>

                <label className="field">
                  <span className="field__label">API key (.env)</span>
                  <select
                    value={newKeyEnv}
                    onChange={(event) => setNewKeyEnv(event.target.value)}
                  >
                    <option value="">Otomatis (sesuai host URL)</option>
                    {configuredKeyEnvs.map((envName) => (
                      <option key={envName} value={envName}>
                        {envName}
                      </option>
                    ))}
                  </select>
                </label>

                {newURLError && (
                  <span className="field__hint field__hint--warn">
                    <AlertTriangle size={12} /> {newURLError}
                  </span>
                )}

                <div className="base-url-add__actions">
                  <button
                    type="button"
                    className="btn btn--ghost btn--sm"
                    onClick={() => setAddingBaseURL(false)}
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    className="btn btn--primary btn--sm"
                    onClick={handleAddBaseURL}
                  >
                    Simpan ke daftar
                  </button>
                </div>
              </div>
            )}

            <label className="field">
              <span className="field__label">API key dari .env</span>
              <select
                value={draftKeyEnv}
                onChange={(event) => setDraftKeyEnv(event.target.value)}
              >
                <option value="">Otomatis (sesuai host AI_BASE_URL)</option>
                {keyEnvOptions.map((envName) => (
                  <option key={envName} value={envName}>
                    {envName}
                  </option>
                ))}
              </select>
              <span className={`field__hint ${keyPreview.ok ? "field__hint--ok" : "field__hint--warn"}`}>
                {keyPreview.ok ? <Check size={12} /> : <AlertTriangle size={12} />}
                <span>{keyPreview.text}</span>
              </span>
            </label>

            <dl className="info-grid">
              <div>
                <dt>Status aktif saat ini</dt>
                <dd>
                  {config?.hasApiKey ? (
                    <span className="badge badge--ok">
                      <Check size={11} /> {config.keySource || "Terkonfigurasi"}
                    </span>
                  ) : (
                    <span className="badge badge--danger">
                      Belum diset ({config?.keyEnv || "AI_API_KEY"})
                    </span>
                  )}
                </dd>
              </div>
              {configuredKeyEnvs.length > 0 && (
                <div>
                  <dt>Key tersedia di .env</dt>
                  <dd className="mono">{configuredKeyEnvs.join(", ")}</dd>
                </div>
              )}
            </dl>
          </section>

          <section className="form-section form-section--server">
            <div className="form-section__title">
              <Server size={15} /> Server lokal
            </div>

            <div className="server-meta">
              <span>
                Port <strong className="mono">{config?.serverPort || 3001}</strong>
              </span>
              <span>
                PID <strong className="mono">{config?.serverPid || "—"}</strong>
              </span>
            </div>

            <p className="field__hint">
              Restart mematikan proses yang sekarang lalu menyalakannya lagi di background.
              Matikan server membebaskan port 3001; nyalakan lagi dengan <code>npm start</code>.
            </p>

            <div className="server-actions">
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                onClick={handleRestartServer}
                disabled={Boolean(serverBusy) || serverStopped || saving}
              >
                {serverBusy === "restart" ? (
                  <Loader2 size={14} className="spin" />
                ) : (
                  <RotateCw size={14} />
                )}
                Restart server
              </button>
              <button
                type="button"
                className="btn btn--danger-ghost btn--sm"
                onClick={handleShutdownServer}
                disabled={Boolean(serverBusy) || serverStopped || saving}
              >
                {serverBusy === "shutdown" ? (
                  <Loader2 size={14} className="spin" />
                ) : (
                  <Power size={14} />
                )}
                Matikan server
              </button>
            </div>

            {serverMessage && (
              <p className="field__hint field__hint--ok" role="status">
                <Check size={12} /> <span>{serverMessage}</span>
              </p>
            )}
            {serverError && (
              <p className="field__hint field__hint--danger" role="alert">
                <AlertTriangle size={12} /> <span>{serverError}</span>
              </p>
            )}
          </section>

          {saveError && (
            <p className="modal__error" role="alert">
              <AlertTriangle size={13} /> {saveError}
            </p>
          )}

          <footer className="modal__footer">
            <button
              type="button"
              className="btn btn--danger-ghost"
              onClick={() => {
                if (
                  window.confirm(
                    "Hapus semua riwayat percakapan dari browser ini? Tindakan ini tidak bisa dibatalkan."
                  )
                ) {
                  onClearAll();
                  onClose();
                }
              }}
            >
              <Trash2 size={14} /> Hapus semua riwayat
            </button>
            <div className="modal__footer-actions">
              <button type="button" className="btn btn--ghost" onClick={onClose} disabled={saving}>
                Batal
              </button>
              <button type="submit" className="btn btn--primary" disabled={saving}>
                {saving ? (
                  <>
                    <Loader2 size={14} className="spin" /> Menyimpan…
                  </>
                ) : (
                  "Simpan"
                )}
              </button>
            </div>
          </footer>
        </form>
      </div>
    </div>
  );
}
