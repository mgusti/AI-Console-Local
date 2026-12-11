const fs = require("node:fs");
const fsp = fs.promises;
const path = require("node:path");
const { spawn } = require("node:child_process");
const { workspaceDefault } = require("./config");

const IGNORED_DIRS = new Set([
  "node_modules",
  ".git",
  "dist",
  "build",
  "out",
  "coverage",
  ".next",
  ".nuxt",
  ".output",
  ".cache",
  ".vite",
  ".parcel-cache",
  ".turbo",
  "__pycache__",
  ".venv",
  "venv",
  ".idea",
  ".gradle",
  ".m2",
  "target",
]);

const MAX_READ_BYTES = 1024 * 1024;
const MAX_READ_BYTES_FULL = 5 * 1024 * 1024;
const MAX_READ_LINES = 400;
const MAX_READ_LINES_FULL = 2000;
const MAX_WRITE_CHARS = 400_000;
const MAX_WRITE_CHARS_FULL = 2_000_000;
const MAX_TOOL_OUTPUT = 40_000;
const MAX_LIST_ENTRIES = 300;
const MAX_LIST_ENTRIES_FULL = 1200;
const MAX_SEARCH_FILES = 4000;
const MAX_SEARCH_FILES_FULL = 20_000;
const MAX_SEARCH_MATCHES = 100;
const MAX_SEARCH_MATCHES_FULL = 250;
const MAX_SEARCH_DEPTH = 12;
const MAX_SEARCH_DEPTH_FULL = 40;
const MAX_SEARCH_BYTES = 400_000;
const MAX_SEARCH_BYTES_FULL = 2_000_000;
const MAX_COMMAND_OUTPUT = 30_000;

function toPosix(value) {
  return value.split(path.sep).join("/");
}

function formatSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function truncate(value, max = MAX_TOOL_OUTPUT) {
  const text = String(value ?? "");
  if (text.length <= max) return text;
  return `${text.slice(0, max)}\n…[dipotong ${text.length - max} karakter]`;
}

// Akses penuh memperbesar batas dan membuka folder/file yang biasanya diabaikan.
// Tetap dibatasi di dalam workspace oleh resolveInside/assertRealInside.
function getLimits(ctx = {}) {
  const full = Boolean(ctx.fullAccess);
  return {
    full,
    readBytes: full ? MAX_READ_BYTES_FULL : MAX_READ_BYTES,
    readLines: full ? MAX_READ_LINES_FULL : MAX_READ_LINES,
    writeChars: full ? MAX_WRITE_CHARS_FULL : MAX_WRITE_CHARS,
    listEntries: full ? MAX_LIST_ENTRIES_FULL : MAX_LIST_ENTRIES,
    searchFiles: full ? MAX_SEARCH_FILES_FULL : MAX_SEARCH_FILES,
    searchMatches: full ? MAX_SEARCH_MATCHES_FULL : MAX_SEARCH_MATCHES,
    searchDepth: full ? MAX_SEARCH_DEPTH_FULL : MAX_SEARCH_DEPTH,
    searchBytes: full ? MAX_SEARCH_BYTES_FULL : MAX_SEARCH_BYTES,
  };
}

async function getWorkspaceInfo(input) {
  const root = path.resolve(String(input || workspaceDefault));
  let stat;
  try {
    stat = await fsp.stat(root);
  } catch {
    throw new Error(`Folder workspace tidak ditemukan: ${root}`);
  }
  if (!stat.isDirectory()) {
    throw new Error(`Workspace bukan folder: ${root}`);
  }
  const realRoot = await fsp.realpath(root);
  return {
    path: root,
    realPath: realRoot,
    name: path.basename(root) || root,
    exists: true,
    isDirectory: true,
  };
}

function resolveInside(root, relativePath = ".") {
  if (typeof relativePath !== "string") {
    throw new Error("Path harus berupa string");
  }
  if (path.isAbsolute(relativePath)) {
    throw new Error("Gunakan path relatif terhadap workspace, bukan path absolut");
  }

  const target = path.resolve(root, relativePath || ".");
  const relCheck = path.relative(root, target);
  if (relCheck.startsWith("..") || path.isAbsolute(relCheck)) {
    throw new Error("Path keluar dari workspace dan ditolak");
  }
  return target;
}

async function assertRealInside(realRoot, target) {
  let realTarget;
  try {
    realTarget = await fsp.realpath(target);
  } catch (error) {
    if (error.code === "ENOENT") return;
    throw error;
  }
  const relCheck = path.relative(realRoot, realTarget);
  if (relCheck.startsWith("..") || path.isAbsolute(relCheck)) {
    throw new Error("Path mengarah keluar workspace (symlink) dan ditolak");
  }
}

function displayPath(root, target) {
  const rel = path.relative(root, target);
  return rel ? toPosix(rel) : ".";
}

function assertWritable(relativePath, ctx = {}) {
  if (ctx.fullAccess) return;
  const normalized = toPosix(String(relativePath || "")).toLowerCase();
  const segments = normalized.split("/");
  if (segments.includes(".git") || segments.includes("node_modules")) {
    throw new Error("Menulis ke .git atau node_modules tidak diizinkan");
  }
  const base = path.basename(normalized);
  if (base === ".env" || base.startsWith(".env.")) {
    throw new Error("File .env dilindungi. Minta pengguna mengubahnya secara manual");
  }
}

// File rahasia tidak boleh dibaca agent, walaupun mode read-only.
const SECRET_FILE_PATTERNS = [
  /^\.env(\..*)?$/i,
  /^\.npmrc$/i,
  /^\.netrc$/i,
  /^id_(rsa|dsa|ecdsa|ed25519)$/i,
  /\.(pem|key|pfx|p12)$/i,
  /^secrets?\.(json|ya?ml|toml)$/i,
  /^credentials?(\.json)?$/i,
];

function assertReadable(relativePath, ctx = {}) {
  if (ctx.fullAccess) return;
  const base = path.basename(toPosix(String(relativePath || "")));
  if (SECRET_FILE_PATTERNS.some((pattern) => pattern.test(base))) {
    throw new Error(
      `File sensitif dilindungi dan tidak bisa dibaca agent: ${base}. Minta pengguna membagikan nilainya secara manual jika perlu.`
    );
  }
}

async function listDirectory(args, ctx) {
  const limits = getLimits(ctx);
  const target = resolveInside(ctx.root, args.path || ".");
  await assertRealInside(ctx.realRoot, target);

  const stat = await fsp.stat(target);
  if (!stat.isDirectory()) {
    throw new Error(`${displayPath(ctx.root, target)} bukan folder`);
  }

  const entries = await fsp.readdir(target, { withFileTypes: true });
  const visible = entries
    .filter(
      (entry) =>
        limits.full || !(entry.isDirectory() && IGNORED_DIRS.has(entry.name))
    )
    .sort((a, b) => {
      if (a.isDirectory() !== b.isDirectory()) return a.isDirectory() ? -1 : 1;
      return a.name.localeCompare(b.name);
    });

  const lines = [];
  for (const entry of visible.slice(0, limits.listEntries)) {
    if (entry.isDirectory()) {
      lines.push(`${entry.name}/`);
    } else {
      let size = 0;
      try {
        size = (await fsp.stat(path.join(target, entry.name))).size;
      } catch {
        // file bisa hilang saat dibaca; abaikan
      }
      lines.push(`${entry.name}  (${formatSize(size)})`);
    }
  }

  const pathLabel = displayPath(ctx.root, target);
  const suffix =
    visible.length > limits.listEntries
      ? `\n…[${visible.length - limits.listEntries} entri lainnya tidak ditampilkan]`
      : "";

  return `Folder: ${pathLabel}\n${lines.join("\n") || "(kosong)"}${suffix}`;
}

async function readFile(args, ctx) {
  const limits = getLimits(ctx);
  const target = resolveInside(ctx.root, args.path);
  await assertRealInside(ctx.realRoot, target);
  assertReadable(args.path, ctx);

  const stat = await fsp.stat(target);
  if (stat.isDirectory()) throw new Error("Path adalah folder, gunakan list_directory");
  if (stat.size > limits.readBytes) {
    throw new Error(
      `File terlalu besar (${formatSize(stat.size)}). Maksimum ${formatSize(limits.readBytes)}`
    );
  }

  const content = await fsp.readFile(target, "utf8");
  if (content.includes("\u0000")) {
    throw new Error("File terdeteksi biner dan tidak bisa dibaca sebagai teks");
  }

  const lines = content.split(/\r?\n/);
  const requestedStart = Number(args.start_line) || 1;
  const start = Math.max(1, Math.min(requestedStart, lines.length || 1));
  const requestedEnd = Number(args.end_line) || start + limits.readLines - 1;
  const end = Math.max(start, Math.min(requestedEnd, start + limits.readLines - 1, lines.length));

  const width = String(end).length;
  const body = lines
    .slice(start - 1, end)
    .map((line, index) => `${String(start + index).padStart(width, " ")} | ${line}`)
    .join("\n");

  const truncatedNote =
    end < lines.length
      ? `\n\n…[menampilkan baris ${start}-${end} dari ${lines.length}. Baca lanjutan dengan start_line=${end + 1}]`
      : "";

  return `File: ${displayPath(ctx.root, target)} (baris ${start}-${end} dari ${lines.length})\n${body || "(kosong)"}${truncatedNote}`;
}

async function writeFile(args, ctx) {
  if (!ctx.allowWrite) throw new Error("Izin mengubah file belum diaktifkan");
  const limits = getLimits(ctx);
  const relativePath = String(args.path || "");
  if (!relativePath) throw new Error("Parameter path wajib diisi");
  assertWritable(relativePath, ctx);

  if (typeof args.content !== "string") throw new Error("Parameter content harus string");
  if (args.content.length > limits.writeChars) {
    throw new Error(`Konten terlalu besar. Maksimum ${limits.writeChars} karakter`);
  }

  const target = resolveInside(ctx.root, relativePath);
  await assertRealInside(ctx.realRoot, path.dirname(target));
  await fsp.mkdir(path.dirname(target), { recursive: true });
  await fsp.writeFile(target, args.content, "utf8");

  const lines = args.content ? args.content.split(/\r?\n/).length : 0;
  return `Berhasil menulis ${Buffer.byteLength(args.content, "utf8")} byte (${lines} baris) ke ${toPosix(relativePath)}`;
}

async function replaceInFile(args, ctx) {
  if (!ctx.allowWrite) throw new Error("Izin mengubah file belum diaktifkan");
  const limits = getLimits(ctx);
  const relativePath = String(args.path || "");
  if (!relativePath) throw new Error("Parameter path wajib diisi");
  assertWritable(relativePath, ctx);

  const oldString = args.old_string;
  const newString = args.new_string;
  if (typeof oldString !== "string" || !oldString) {
    throw new Error("Parameter old_string wajib diisi dan tidak boleh kosong");
  }
  if (typeof newString !== "string") throw new Error("Parameter new_string harus string");

  const target = resolveInside(ctx.root, relativePath);
  await assertRealInside(ctx.realRoot, target);

  const stat = await fsp.stat(target);
  if (stat.size > limits.readBytes) throw new Error("File terlalu besar untuk diedit dengan tool ini");

  const content = await fsp.readFile(target, "utf8");
  const occurrences = content.split(oldString).length - 1;

  if (occurrences === 0) {
    throw new Error("old_string tidak ditemukan di file. Baca ulang file untuk memastikan teksnya");
  }
  if (occurrences > 1 && !args.replace_all) {
    throw new Error(
      `old_string ditemukan ${occurrences} kali. Beri konteks lebih unik atau set replace_all=true`
    );
  }

  const updated = args.replace_all
    ? content.split(oldString).join(newString)
    : content.replace(oldString, newString);
  await fsp.writeFile(target, updated, "utf8");

  return `Berhasil mengganti ${args.replace_all ? occurrences : 1} kemunculan di ${toPosix(relativePath)}`;
}

async function searchFiles(args, ctx) {
  const limits = getLimits(ctx);
  const query = String(args.query || "").trim();
  if (query.length < 2) throw new Error("Query minimal 2 karakter");

  const target = resolveInside(ctx.root, args.path || ".");
  await assertRealInside(ctx.realRoot, target);
  const targetStat = await fsp.stat(target);
  if (!targetStat.isDirectory()) {
    throw new Error("Path pencarian harus berupa folder");
  }
  const needle = query.toLowerCase();

  const matches = [];
  let scanned = 0;
  let stopped = false;
  const stack = [{ dir: target, rel: displayPath(ctx.root, target), depth: 0 }];

  while (stack.length && !stopped) {
    const current = stack.pop();
    let entries;
    try {
      entries = await fsp.readdir(current.dir, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const entry of entries) {
      if (scanned >= limits.searchFiles || matches.length >= limits.searchMatches) {
        stopped = true;
        break;
      }

      const absolute = path.join(current.dir, entry.name);
      const relative = current.rel === "." ? entry.name : `${current.rel}/${entry.name}`;

      if (entry.isDirectory()) {
        if ((limits.full || !IGNORED_DIRS.has(entry.name)) && current.depth < limits.searchDepth) {
          stack.push({ dir: absolute, rel: relative, depth: current.depth + 1 });
        }
        continue;
      }

      if (!entry.isFile()) continue;
      scanned += 1;

      try {
        assertReadable(relative, ctx);
      } catch {
        continue;
      }

      if (entry.name.toLowerCase().includes(needle)) {
        matches.push(`${relative}  (nama file cocok)`);
        if (matches.length >= limits.searchMatches) {
          stopped = true;
          break;
        }
      }

      let stat;
      try {
        stat = await fsp.stat(absolute);
      } catch {
        continue;
      }
      if (stat.size > limits.searchBytes) continue;

      let content;
      try {
        content = await fsp.readFile(absolute, "utf8");
      } catch {
        continue;
      }
      if (content.includes("\u0000")) continue;

      const lines = content.split(/\r?\n/);
      for (let index = 0; index < lines.length; index += 1) {
        if (lines[index].toLowerCase().includes(needle)) {
          const snippet = lines[index].trim().slice(0, 240);
          matches.push(`${relative}:${index + 1}: ${snippet}`);
          if (matches.length >= limits.searchMatches) {
            stopped = true;
            break;
          }
        }
      }
    }
  }

  const suffix = stopped
    ? `\n…[pencarian dihentikan pada batas ${limits.searchFiles} file / ${limits.searchMatches} hasil]`
    : "";

  return `Pencarian "${query}" di ${displayPath(ctx.root, target)} (${scanned} file dipindai)\n${
    matches.join("\n") || "Tidak ada hasil."
  }${suffix}`;
}

function killProcessTree(child) {
  if (!child?.pid) return;
  if (process.platform === "win32") {
    try {
      spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], {
        windowsHide: true,
        stdio: "ignore",
      });
    } catch {
      // abaikan
    }
  } else {
    try {
      process.kill(-child.pid, "SIGKILL");
    } catch {
      try {
        child.kill("SIGKILL");
      } catch {
        // abaikan
      }
    }
  }
}

function runCommand(args, ctx) {
  if (!ctx.allowCommand) throw new Error("Izin menjalankan command belum diaktifkan");

  const command = String(args.command || "").trim();
  if (!command) throw new Error("Parameter command wajib diisi");
  if (command.length > 4000) throw new Error("Command terlalu panjang");

  const timeoutMs = Math.min(120_000, Math.max(1000, Number(args.timeout_ms) || 30_000));
  const isWindows = process.platform === "win32";
  const shell = isWindows ? "powershell.exe" : process.env.SHELL || "/bin/bash";
  const shellArgs = isWindows
    ? ["-NoProfile", "-NonInteractive", "-Command", command]
    : ["-lc", command];

  return new Promise((resolve) => {
    let child;
    try {
      child = spawn(shell, shellArgs, {
        cwd: ctx.root,
        env: { ...process.env, NO_COLOR: "1", FORCE_COLOR: "0" },
        windowsHide: true,
        detached: !isWindows,
      });
    } catch (error) {
      resolve(`Gagal menjalankan command: ${error.message}`);
      return;
    }

    let stdout = "";
    let stderr = "";
    let truncated = false;
    let settled = false;
    let timer;
    let onAbort = null;

    const append = (current, chunk) => {
      if (current.length >= MAX_COMMAND_OUTPUT) {
        truncated = true;
        return current;
      }
      const next = current + chunk;
      if (next.length > MAX_COMMAND_OUTPUT) {
        truncated = true;
        return next.slice(0, MAX_COMMAND_OUTPUT);
      }
      return next;
    };

    const finish = (code, signalName, note) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (onAbort) ctx.signal?.removeEventListener("abort", onAbort);

      const parts = [`$ ${command}`, `exit code: ${code ?? "—"}${signalName ? ` (${signalName})` : ""}`];
      parts.push(`stdout:\n${stdout.trim() || "(kosong)"}`);
      if (stderr.trim()) parts.push(`stderr:\n${stderr.trim()}`);
      if (truncated) parts.push(`[output dipotong pada ${MAX_COMMAND_OUTPUT} karakter]`);
      if (note) parts.push(`[${note}]`);

      resolve(truncate(parts.join("\n\n")));
    };

    onAbort = () => {
      killProcessTree(child);
      finish(null, "aborted", "command dihentikan karena percakapan dibatalkan");
    };

    if (ctx.signal) {
      if (ctx.signal.aborted) {
        killProcessTree(child);
        finish(null, "aborted", "command dibatalkan sebelum berjalan");
        return;
      }
      ctx.signal.addEventListener("abort", onAbort, { once: true });
    }

    timer = setTimeout(() => {
      killProcessTree(child);
      finish(null, "timeout", `timeout ${timeoutMs} ms tercapai`);
    }, timeoutMs);

    child.stdout.on("data", (chunk) => {
      stdout = append(stdout, chunk.toString());
    });
    child.stderr.on("data", (chunk) => {
      stderr = append(stderr, chunk.toString());
    });

    child.on("error", (error) => {
      finish(null, null, `gagal start: ${error.message}`);
    });
    child.on("close", (code, signalName) => {
      finish(code, signalName);
    });

    try {
      child.stdin.end();
    } catch {
      // abaikan
    }
  });
}

const ALL_TOOLS = [
  {
    definition: {
      type: "function",
      function: {
        name: "list_directory",
        description:
          "List files and folders inside the workspace. Use it to understand project structure before reading files.",
        parameters: {
          type: "object",
          properties: {
            path: {
              type: "string",
              description: "Relative folder path. Use '.' for workspace root.",
            },
          },
          additionalProperties: false,
        },
      },
    },
    execute: listDirectory,
    describe: (args) => args.path || ".",
    uiArgs: (args) => ({ path: args.path || "." }),
  },
  {
    definition: {
      type: "function",
      function: {
        name: "read_file",
        description:
          "Read a text file with line numbers. Read files before editing them. Supports line ranges.",
        parameters: {
          type: "object",
          properties: {
            path: { type: "string", description: "Relative file path." },
            start_line: { type: "integer", description: "First line (1-based)." },
            end_line: { type: "integer", description: "Last line (inclusive)." },
          },
          required: ["path"],
          additionalProperties: false,
        },
      },
    },
    execute: readFile,
    describe: (args) => String(args.path || ""),
    uiArgs: (args) => ({
      path: args.path,
      start_line: args.start_line,
      end_line: args.end_line,
    }),
  },
  {
    definition: {
      type: "function",
      function: {
        name: "search_files",
        description:
          "Search text or file names recursively inside the workspace. Ignores node_modules, .git and build folders unless full access is enabled.",
        parameters: {
          type: "object",
          properties: {
            query: { type: "string", description: "Text to search (case-insensitive)." },
            path: { type: "string", description: "Relative folder to search in. Default '.'." },
          },
          required: ["query"],
          additionalProperties: false,
        },
      },
    },
    execute: searchFiles,
    describe: (args) => `"${args.query || ""}" di ${args.path || "."}`,
    uiArgs: (args) => ({ query: args.query, path: args.path || "." }),
  },
  {
    definition: {
      type: "function",
      function: {
        name: "write_file",
        description:
          "Create or fully overwrite a text file inside the workspace. Prefer replace_in_file for small edits. Requires file-write permission.",
        parameters: {
          type: "object",
          properties: {
            path: { type: "string", description: "Relative file path." },
            content: { type: "string", description: "Full new file content." },
          },
          required: ["path", "content"],
          additionalProperties: false,
        },
      },
    },
    execute: writeFile,
    describe: (args) => String(args.path || ""),
    uiArgs: (args) => ({
      path: args.path,
      bytes: typeof args.content === "string" ? Buffer.byteLength(args.content, "utf8") : 0,
    }),
    requiresWrite: true,
  },
  {
    definition: {
      type: "function",
      function: {
        name: "replace_in_file",
        description:
          "Replace an exact text snippet in a file. old_string must be unique unless replace_all is true. Requires file-write permission.",
        parameters: {
          type: "object",
          properties: {
            path: { type: "string", description: "Relative file path." },
            old_string: { type: "string", description: "Exact existing text to replace." },
            new_string: { type: "string", description: "Replacement text." },
            replace_all: { type: "boolean", description: "Replace every occurrence." },
          },
          required: ["path", "old_string", "new_string"],
          additionalProperties: false,
        },
      },
    },
    execute: replaceInFile,
    describe: (args) => String(args.path || ""),
    uiArgs: (args) => ({ path: args.path, replace_all: Boolean(args.replace_all) }),
    requiresWrite: true,
  },
  {
    definition: {
      type: "function",
      function: {
        name: "run_command",
        description:
          "Run a shell command in the workspace root and return stdout/stderr. Do not start long-running servers. Requires command permission.",
        parameters: {
          type: "object",
          properties: {
            command: { type: "string", description: "Command to execute." },
            timeout_ms: {
              type: "integer",
              description: "Timeout in milliseconds (1000-120000, default 30000).",
            },
          },
          required: ["command"],
          additionalProperties: false,
        },
      },
    },
    execute: runCommand,
    describe: (args) => String(args.command || "").slice(0, 140),
    uiArgs: (args) => ({ command: args.command, timeout_ms: args.timeout_ms }),
    requiresCommand: true,
  },
];

function getToolDefinitions({ allowWrite = false, allowCommand = false } = {}) {
  return ALL_TOOLS.filter((tool) => {
    if (tool.requiresWrite && !allowWrite) return false;
    if (tool.requiresCommand && !allowCommand) return false;
    return true;
  }).map((tool) => tool.definition);
}

async function executeTool(name, args, ctx) {
  const tool = ALL_TOOLS.find((item) => item.definition.function.name === name);
  if (!tool) {
    return { ok: false, output: `Tool tidak dikenal: ${name}` };
  }
  if (tool.requiresWrite && !ctx.allowWrite) {
    return { ok: false, output: "Tool ditolak: izin mengubah file belum diaktifkan" };
  }
  if (tool.requiresCommand && !ctx.allowCommand) {
    return { ok: false, output: "Tool ditolak: izin menjalankan command belum diaktifkan" };
  }

  try {
    const output = await tool.execute(args || {}, ctx);
    return { ok: true, output: truncate(output) };
  } catch (error) {
    return { ok: false, output: `Error: ${error.message}` };
  }
}

function describeToolCall(name, args) {
  const tool = ALL_TOOLS.find((item) => item.definition.function.name === name);
  if (!tool) return { summary: name, args: {} };
  let summary;
  let uiArgs;
  try {
    summary = tool.describe(args || {});
    uiArgs = tool.uiArgs(args || {});
  } catch {
    summary = name;
    uiArgs = {};
  }
  return { summary: truncate(summary, 200), args: uiArgs };
}

module.exports = {
  getWorkspaceInfo,
  getToolDefinitions,
  executeTool,
  describeToolCall,
  truncate,
  MAX_TOOL_OUTPUT,
};
