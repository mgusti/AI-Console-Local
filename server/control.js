const path = require("node:path");
const { spawn } = require("node:child_process");

const ROOT = path.join(__dirname, "..");
const ENTRY = path.join(__dirname, "index.js");

/**
 * Menjalankan proses Node baru secara detached setelah proses lama berhenti.
 * Dipakai endpoint /api/server/restart agar port 3001 sempat dilepas dulu.
 */
function scheduleRestart({ delayMs = 1500 } = {}) {
  const wait = Math.max(300, Number(delayMs) || 1500);
  const bootstrap = [
    "const { spawn } = require('node:child_process');",
    `setTimeout(() => {`,
    "  const child = spawn(process.execPath, [process.argv[1]], {",
    "    cwd: process.argv[2],",
    "    env: process.env,",
    "    detached: true,",
    "    stdio: 'ignore',",
    "    windowsHide: true,",
    "  });",
    "  child.on('error', () => {});",
    "  child.unref();",
    `}, ${wait});`,
  ].join("\n");

  try {
    const launcher = spawn(process.execPath, ["-e", bootstrap, ENTRY, ROOT], {
      cwd: ROOT,
      env: process.env,
      detached: true,
      stdio: "ignore",
      windowsHide: true,
    });
    launcher.on("error", () => {});
    launcher.unref();
    return { ok: true, launcherPid: launcher.pid || null };
  } catch (error) {
    return { ok: false, error: error.message };
  }
}

function stopCurrentProcess(delayMs = 300) {
  setTimeout(() => process.exit(0), Math.max(0, Number(delayMs) || 300));
}

module.exports = {
  scheduleRestart,
  stopCurrentProcess,
};
