import { useLayoutEffect, useRef } from "react";
import { ArrowUp, Cpu, Loader2, Square } from "lucide-react";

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
}) {
  const textareaRef = useRef(null);

  useLayoutEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.style.height = "auto";
    textarea.style.height = `${Math.min(textarea.scrollHeight, 220)}px`;
  }, [value]);

  const submit = () => {
    if (streaming || disabled) return;
    if (!value.trim()) return;
    onSend(value);
  };

  const handleKeyDown = (event) => {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      submit();
    }
  };

  return (
    <div className="composer-wrap">
      <div className={`composer ${streaming ? "composer--streaming" : ""}`}>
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
              disabled={!value.trim() || disabled}
              aria-label="Kirim pesan"
              title="Kirim (Enter)"
            >
              <ArrowUp size={18} />
            </button>
          )}
        </div>

        <div className="composer__toolbar">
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

          <span className="composer__shortcut">Enter kirim · Shift + Enter baris baru</span>
        </div>
      </div>

      <p className="composer-hint">
        AI bisa membuat kesalahan, periksa informasi penting.
      </p>
    </div>
  );
}
