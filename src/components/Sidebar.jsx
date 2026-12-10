import { useMemo, useState } from "react";
import {
  FolderOpen,
  KeyRound,
  MessageSquare,
  Plus,
  Search,
  Settings,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { formatRelative } from "../lib/format";

export default function Sidebar({
  conversations,
  activeId,
  config,
  workspaceInfo,
  settings,
  onSelect,
  onNew,
  onDelete,
  onOpenSettings,
  onClose,
}) {
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const sorted = [...conversations].sort((a, b) => b.updatedAt - a.updatedAt);
    if (!query.trim()) return sorted;
    const needle = query.toLowerCase();
    return sorted.filter(
      (conversation) =>
        conversation.title.toLowerCase().includes(needle) ||
        conversation.messages.some((message) => message.content.toLowerCase().includes(needle))
    );
  }, [conversations, query]);

  return (
    <>
      <div className="sidebar-overlay" onClick={onClose} aria-hidden="true" />

      <aside className="sidebar">
        <div className="sidebar__brand">
          <div className="brand-mark">
            <Sparkles size={18} />
          </div>
          <div className="brand-copy">
            <strong>AI Console</strong>
            <span>OpenAI-compatible</span>
          </div>
          <button
            type="button"
            className="icon-btn sidebar__close"
            onClick={onClose}
            aria-label="Tutup menu"
          >
            <X size={18} />
          </button>
        </div>

        <button type="button" className="new-chat" onClick={onNew}>
          <Plus size={17} />
          <span>Percakapan baru</span>
          <kbd>Ctrl K</kbd>
        </button>

        <div className="sidebar-search">
          <Search size={15} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Cari percakapan…"
            aria-label="Cari percakapan"
          />
        </div>

        <div className="sidebar__label">
          <span>Riwayat</span>
          <span className="count">{filtered.length}</span>
        </div>

        <nav className="conversation-list" aria-label="Riwayat percakapan">
          {filtered.length === 0 && (
            <p className="conversation-empty">
              {query ? "Tidak ada percakapan yang cocok." : "Belum ada percakapan."}
            </p>
          )}

          {filtered.map((conversation) => (
            <div
              key={conversation.id}
              className={`conversation ${conversation.id === activeId ? "conversation--active" : ""}`}
            >
              <button
                type="button"
                className="conversation__main"
                onClick={() => onSelect(conversation.id)}
                title={conversation.title}
              >
                <MessageSquare size={15} />
                <span className="conversation__text">
                  <span className="conversation__title">{conversation.title}</span>
                  <span className="conversation__time">
                    {formatRelative(conversation.updatedAt)} · {conversation.messages.length} pesan
                  </span>
                </span>
              </button>
              <button
                type="button"
                className="conversation__delete"
                onClick={() => onDelete(conversation.id)}
                aria-label={`Hapus ${conversation.title}`}
                title="Hapus percakapan"
              >
                <Trash2 size={14} />
              </button>
            </div>
          ))}
        </nav>

        <div className="sidebar__footer">
          <button type="button" className="workspace-entry" onClick={onOpenSettings}>
            <span className="workspace-entry__icon">
              <FolderOpen size={16} />
            </span>
            <span className="workspace-entry__text">
              <span className="workspace-entry__label">Workspace</span>
              <strong>
                {workspaceInfo?.error
                  ? "Folder tidak valid"
                  : workspaceInfo?.name || "Pilih folder project"}
              </strong>
              <small>{workspaceInfo?.path || "Klik untuk mengatur folder"}</small>
            </span>
            {settings?.agentMode && <span className="workspace-entry__badge">Agent</span>}
          </button>

          <button type="button" className="settings-entry" onClick={onOpenSettings}>
            <Settings size={16} />
            <span>Pengaturan</span>
          </button>

          <div className="provider-card">
            <div className="provider-card__row">
              <span
                className={`dot ${config?.hasApiKey ? "dot--ok" : "dot--danger"}`}
                aria-hidden="true"
              />
              <strong>{config ? config.providerLabel || config.provider : "memuat provider…"}</strong>
            </div>
            <p>{config?.baseURL || "—"}</p>
            <div className="provider-card__key">
              <KeyRound size={12} />
              {config?.hasApiKey
                ? config?.keySource
                  ? `Aktif · ${config.keySource}`
                  : "API key aktif"
                : `Belum diset (${config?.keyEnv || "AI_API_KEY"})`}
            </div>
          </div>
        </div>
      </aside>
    </>
  );
}
