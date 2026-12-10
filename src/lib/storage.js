export const KEYS = {
  conversations: "ai-console:conversations:v1",
  activeId: "ai-console:active:v1",
  settings: "ai-console:settings:v1",
  providerBaseURL: "ai-console:base-url:v1",
  savedBaseURLs: "ai-console:saved-base-urls:v1",
};

export function readJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

export function writeJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // localStorage penuh / private mode: abaikan, aplikasi tetap jalan.
  }
}
