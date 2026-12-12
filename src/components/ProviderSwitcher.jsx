import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeftRight,
  Check,
  ChevronUp,
  KeyRound,
  Loader2,
  Settings2,
} from "lucide-react";

import { buildProviderProfiles } from "../lib/providers.js";

export default function ProviderSwitcher({
  config,
  savedBaseURLs = [],
  onSwitch,
  onOpenSettings,
  onRefresh,
  disabled = false,
}) {
  const [open, setOpen] = useState(false);
  const [switchingId, setSwitchingId] = useState("");
  const [switchError, setSwitchError] = useState("");
  const rootRef = useRef(null);

  const profiles = useMemo(
    () => buildProviderProfiles({ savedBaseURLs, config }),
    [savedBaseURLs, config]
  );

  const active = profiles.find((profile) => profile.active) || null;
  const activeLabel =
    active?.providerLabel || config?.providerLabel || config?.provider || "Memuat provider…";
  const activeURL = active?.baseURL || config?.baseURL || "";
  const activeKeyOk = active ? active.keyOk : Boolean(config?.hasApiKey);
  const activeKeyLabel =
    active?.keyOptional && !active?.keyEnv
      ? "API key opsional"
      : active?.keyEnv || config?.keySource || "API key";

  useEffect(() => {
    if (disabled) setOpen(false);
  }, [disabled]);

  useEffect(() => {
    if (!open) return undefined;

    const handlePointer = (event) => {
      if (!rootRef.current?.contains(event.target)) setOpen(false);
    };
    const handleKey = (event) => {
      if (event.key === "Escape") setOpen(false);
    };

    document.addEventListener("mousedown", handlePointer);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handlePointer);
      document.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  const toggle = () => {
    if (disabled) return;
    const nextOpen = !open;
    setSwitchError("");
    setOpen(nextOpen);

    // Muat ulang daftar key .env supaya provider yang baru ditambahkan langsung muncul.
    if (nextOpen && onRefresh) {
      onRefresh().catch((refreshError) => setSwitchError(refreshError.message));
    }
  };

  const selectProfile = async (profile) => {
    if (!profile || switchingId) return;
    if (profile.active) {
      setOpen(false);
      return;
    }
    if (!profile.keyOk) {
      setSwitchError(`API key ${profile.keyEnv || "provider"} belum ada di .env.`);
      return;
    }

    const key = profile.id || profile.baseURL;
    setSwitchingId(key);
    setSwitchError("");
    try {
      await onSwitch?.(profile);
      setOpen(false);
    } catch (switchFailure) {
      setSwitchError(switchFailure.message);
    } finally {
      setSwitchingId("");
    }
  };

  return (
    <div className={`provider-switch ${open ? "provider-switch--open" : ""}`} ref={rootRef}>
      <button
        type="button"
        className="provider-switch__trigger"
        onClick={toggle}
        disabled={disabled}
        aria-haspopup="menu"
        aria-expanded={open}
        title={disabled ? "Tunggu balasan selesai untuk mengganti provider" : "Ganti provider cepat"}
      >
        <span className="provider-switch__icon">
          <ArrowLeftRight size={15} />
        </span>
        <span className="provider-switch__text">
          <span className="provider-switch__label">Provider</span>
          <strong>{activeLabel}</strong>
          <small title={activeURL}>{activeURL || "—"}</small>
        </span>
        <span className="provider-switch__aside">
          <span
            className={`dot ${activeKeyOk ? "dot--ok" : "dot--danger"}`}
            title={activeKeyOk ? activeKeyLabel : `Butuh ${activeKeyLabel}`}
            aria-hidden="true"
          />
          <ChevronUp size={14} />
        </span>
      </button>

      {open && (
        <div className="provider-switch__panel" role="menu" aria-label="Ganti provider">
          <div className="provider-switch__head">
            <span>Ganti provider</span>
            <span className="provider-switch__count">{profiles.length}</span>
          </div>

          <div className="provider-switch__list">
            {profiles.length === 0 && (
              <p className="provider-switch__empty">Belum ada AI_BASE_URL yang tersimpan.</p>
            )}

            {profiles.map((profile) => {
              const itemKey = profile.id || profile.baseURL;
              const busy = switchingId === itemKey;

              return (
                <button
                  key={`${profile.id}-${profile.baseURL}`}
                  type="button"
                  role="menuitemradio"
                  aria-checked={profile.active}
                  className={`provider-switch__item ${profile.active ? "is-active" : ""} ${
                    profile.keyOk ? "" : "is-locked"
                  }`}
                  onClick={() => selectProfile(profile)}
                  disabled={Boolean(switchingId) || (!profile.keyOk && !profile.active)}
                  title={
                    profile.keyOk
                      ? `Beralih ke ${profile.baseURL}`
                      : `Tambahkan ${profile.keyEnv || "API key"} di .env, lalu muat ulang Pengaturan`
                  }
                >
                  <span className="provider-switch__item-head">
                    <strong>{profile.providerLabel}</strong>
                    {busy ? (
                      <Loader2 size={12} className="spin" />
                    ) : profile.active ? (
                      <span className="provider-switch__active">
                        <Check size={11} /> Aktif
                      </span>
                    ) : null}
                  </span>

                  <span className="provider-switch__item-url">{profile.baseURL}</span>

                  <span
                    className={`provider-switch__item-key ${
                      profile.keyOk ? "is-ok" : "is-missing"
                    }`}
                  >
                    <KeyRound size={10} />
                    {profile.keyOk
                      ? profile.keyOptional && !profile.keyEnv
                        ? "API key opsional"
                        : profile.keyEnv || "API key siap"
                      : `Belum ada ${profile.keyEnv || "API key"}`}
                  </span>
                </button>
              );
            })}
          </div>

          {switchError && (
            <p className="provider-switch__error">
              <AlertTriangle size={11} /> {switchError}
            </p>
          )}

          <button
            type="button"
            className="provider-switch__manage"
            onClick={() => {
              setOpen(false);
              onOpenSettings?.();
            }}
          >
            <Settings2 size={13} /> Kelola provider &amp; API key
          </button>
        </div>
      )}
    </div>
  );
}
