import { useLayoutEffect, useRef } from "react";
import { ArrowUp, Cpu, FileText, Image as ImageIcon, Loader2, Paperclip, Square, X } from "lucide-react";
import { attachmentAccept, formatFileSize } from "../lib/files.js";

export default function Composer({
  value,
  onChange,
  onSend,
  onStop,
  streaming,
  disabled,
  models = [],
  model = "",
  defaultModel = "",
  modelsLoading = false,
  onModelChange,
  attachments = [],
  onAddFiles,
  onRemoveAttachment,
}) {
  const textareaRef = useRef(null);
  const fileInputRef = useRef(null);

  useLayoutEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.style.height = "auto";
    textarea.style.height = `${Math.min(textarea.scrollHeight, 220)}px`;
  }, [value]);

  const canSend = (value.trim() || attachments.length > 0) && !streaming && !disabled;

  const submit = () => {
    if (!canSend) return;
    onSend(value);
  };

  const handleKeyDown = (event) => {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      submit();
    }
  };

  const handleFileChange = (event) => {
    const files = Array.from(event.target.files || []);
    if (files.length > 0) onAddFiles?.(files);
    event.target.value = "";
  };

  return (
    <div className="composer-wrap">
      <div className={`composer ${streaming ? "composer--streaming" : ""}`}>
        {attachments.length > 0 && (
          <div className="composer__attachments" aria-label="File terlampir">
            {attachments.map((file) => (
              <div
                key={file.id}
                className={`attachment-chip ${file.kind === "image" ? "attachment-chip--image" : ""}`}
                title={file.name}
              >
                {file.kind === "image" && file.dataUrl ? (
                  <img
                    className="attachment-chip__thumb"
                    src={file.dataUrl}
                    alt=""
                    width={34}
                    height={34}
                  />
                ) : (
                  <span className="attachment-chip__icon">
                    <FileText size={15} />
                  </span>
                )}
                <span className="attachment-chip__meta">
                  <span className="attachment-chip__name">{file.name}</span>
                  <span className="attachment-chip__size">
                    {formatFileSize(file.size)}
                    {file.truncated ? " · dipotong" : ""}
                  </span>
                </span>
                <button
                  type="button"
                  className="attachment-chip__remove"
                  onClick={() => onRemoveAttachment?.(file.id)}
                  aria-label={`Hapus ${file.name}`}
                  title="Hapus lampiran"
                >
                  <X size={13} />
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="composer__input">
          <textarea
            ref={textareaRef}
            value={value}
            onChange={(event) => onChange(event.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={
              disabled ? "Atur API key di .env untuk mulai…" : "Tulis pesan… (Enter untuk kirim)"
            }
            rows={1}
            disabled={disabled}
            aria-label="Pesan"
          />

          {streaming ? (
            <button
              type="button"
              className="send-btn send-btn--stop"
              onClick={onStop}
              aria-label="Hentikan balasan"
              title="Hentikan"
            >
              <Square size={16} fill="currentColor" />
            </button>
          ) : (
            <button
              type="button"
              className="send-btn"
              onClick={submit}
              disabled={!canSend}
              aria-label="Kirim pesan"
              title="Kirim (Enter)"
            >
              <ArrowUp size={18} />
            </button>
          )}
        </div>

        <div className="composer__toolbar">
          <div className="composer__toolbar-left">
            <input
              ref={fileInputRef}
              type="file"
              className="composer__file-input"
              accept={attachmentAccept()}
              multiple
              onChange={handleFileChange}
              tabIndex={-1}
              aria-hidden="true"
            />
            <button
              type="button"
              className="composer-tool-btn"
              onClick={() => fileInputRef.current?.click()}
              disabled={disabled || streaming}
              aria-label="Lampirkan file"
              title="Lampirkan file (gambar, kode, teks)"
            >
              <Paperclip size={14} />
              <span className="composer-tool-btn__label">File</span>
            </button>

            <label className="composer-model" title="Pilih model">
              <Cpu size={13} />
              <select
                value={model}
                onChange={(event) => onModelChange?.(event.target.value)}
                aria-label="Pilih model"
                disabled={disabled || !onModelChange}
              >
                <option value="">Default · {defaultModel || "…"}</option>
                {models.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
              {modelsLoading && <Loader2 size={12} className="spin" />}
            </label>
          </div>

          <span className="composer__shortcut">Enter kirim · Shift + Enter baris baru</span>
        </div>
      </div>

      <p className="composer-hint">
        Bisa lampirkan gambar atau file kode/teks. AI bisa membuat kesalahan, periksa informasi penting.
      </p>
    </div>
  );
}
