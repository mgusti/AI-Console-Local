export const MAX_TEXT_FILE_SIZE = 300 * 1024;
export const MAX_IMAGE_FILE_SIZE = 2 * 1024 * 1024;
export const MAX_ATTACHMENTS = 5;

const TEXT_EXTENSIONS = new Set([
  "txt", "md", "markdown", "mdx", "json", "js", "jsx", "ts", "tsx", "mjs", "cjs",
  "py", "java", "c", "cpp", "cc", "h", "hpp", "cs", "go", "rs", "php", "rb",
  "html", "htm", "css", "scss", "sass", "less", "sql", "graphql", "gql",
  "yml", "yaml", "xml", "csv", "tsv", "log", "env", "example",
  "sh", "bash", "zsh", "fish", "ps1", "bat", "cmd",
  "toml", "ini", "cfg", "conf", "properties",
  "gitignore", "gitattributes", "editorconfig", "dockerignore",
  "dockerfile", "makefile", "license",
  "vue", "svelte", "astro", "prisma",
  "kt", "kts", "swift", "scala", "r", "lua", "pl", "pm", "ex", "exs", "erl",
  "dart", "zig", "nim", "tf", "proto",
]);

function getExtension(name = "") {
  const lower = String(name).toLowerCase().trim();
  if (!lower) return "";
  const parts = lower.split(".");
  if (parts.length <= 1) return lower; // Dockerfile, Makefile
  return parts.pop() || "";
}

function getBaseName(name = "") {
  return String(name).toLowerCase().trim();
}

export function isImageFile(file) {
  return /^image\/(png|jpeg|gif|webp)$/i.test(file?.type || "");
}

export function isTextLikeFile(file) {
  const type = String(file?.type || "").toLowerCase();
  if (type.startsWith("text/")) return true;
  if (/(json|xml|javascript|typescript|yaml|csv|sql|graphql|x-sh|x-python|toml)/i.test(type)) return true;
  const ext = getExtension(file?.name);
  const base = getBaseName(file?.name);
  if (TEXT_EXTENSIONS.has(ext)) return true;
  if (["dockerfile", "makefile", "license", ".gitignore", ".env", ".npmrc"].includes(base)) return true;
  return false;
}

export function formatFileSize(bytes) {
  const value = Number(bytes) || 0;
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}

function readAsText(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error(`Gagal membaca file ${file.name}`));
    reader.readAsText(file);
  });
}

function readAsDataURL(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error(`Gagal membaca file ${file.name}`));
    reader.readAsDataURL(file);
  });
}

function looksBinary(text) {
  const sample = text.slice(0, 8000);
  let suspicious = 0;
  for (let i = 0; i < sample.length; i += 1) {
    const code = sample.charCodeAt(i);
    if (code === 0) return true;
    // control chars except common whitespace
    if (code < 7 || (code > 13 && code < 32)) suspicious += 1;
  }
  return sample.length > 0 && suspicious / sample.length > 0.1;
}

export async function readFileAttachment(file) {
  if (!file) throw new Error("File tidak valid");

  if (isImageFile(file)) {
    if (file.size > MAX_IMAGE_FILE_SIZE) {
      throw new Error(`Gambar "${file.name}" terlalu besar (maks. ${formatFileSize(MAX_IMAGE_FILE_SIZE)})`);
    }
    const dataUrl = await readAsDataURL(file);
    if (!dataUrl.startsWith("data:image/")) {
      throw new Error(`Format gambar tidak didukung: ${file.name}`);
    }
    return {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      kind: "image",
      name: file.name,
      size: file.size,
      type: file.type || "image/*",
      dataUrl,
    };
  }

  // text / code / unknown: try reading as text
  const maxSize = MAX_TEXT_FILE_SIZE;
  if (file.size > maxSize * 4) {
    // very large binary-ish file; reject early
    throw new Error(`File "${file.name}" terlalu besar (maks. ${formatFileSize(maxSize)} untuk file teks)`);
  }

  const raw = await readAsText(file);
  if (looksBinary(raw)) {
    throw new Error(
      `File "${file.name}" tampaknya biner dan belum didukung. Gunakan file teks/kode atau gambar (PNG/JPG/GIF/WebP).`
    );
  }

  let text = raw;
  let truncated = false;
  if (text.length > maxSize) {
    text = text.slice(0, maxSize);
    truncated = true;
  }

  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    kind: "text",
    name: file.name,
    size: file.size,
    type: file.type || "text/plain",
    text,
    truncated,
  };
}

/**
 * Build message content for the API.
 * - Text-only: returns string.
 * - With images: returns OpenAI multimodal content array.
 */
export function buildApiContent(text, attachments = []) {
  const parts = [];
  const trimmed = String(text || "").trim();
  if (trimmed) parts.push(trimmed);

  const textAttachments = (attachments || []).filter((a) => a && a.kind === "text" && a.text);
  for (const att of textAttachments) {
    const header = `File: ${att.name}`;
    const body = `\`\`\`\n${att.text}\n\`\`\``;
    const note = att.truncated ? "\n[File dipotong karena terlalu besar]" : "";
    parts.push(`${header}\n${body}${note}`);
  }

  const imageAttachments = (attachments || []).filter((a) => a && a.kind === "image" && a.dataUrl);
  const missingImages = (attachments || []).filter((a) => a && a.kind === "image" && !a.dataUrl);

  if (missingImages.length > 0) {
    parts.push(
      `[Gambar terlampir sebelumnya: ${missingImages.map((a) => a.name).join(", ")}. Data gambar tidak tersimpan di riwayat.]`
    );
  }

  const combinedText =
    parts.join("\n\n").trim() ||
    (imageAttachments.length > 0 ? "Tolong lihat gambar yang saya lampirkan." : "");

  if (imageAttachments.length === 0) return combinedText;

  return [
    { type: "text", text: combinedText },
    ...imageAttachments.map((att) => ({
      type: "image_url",
      image_url: { url: att.dataUrl },
    })),
  ];
}

export function attachmentAccept() {
  return [
    "image/png",
    "image/jpeg",
    "image/gif",
    "image/webp",
    ".txt,.md,.markdown,.mdx,.json,.js,.jsx,.ts,.tsx,.mjs,.cjs",
    ".py,.java,.c,.cpp,.h,.hpp,.cs,.go,.rs,.php,.rb",
    ".html,.htm,.css,.scss,.sass,.less,.sql,.graphql",
    ".yml,.yaml,.xml,.csv,.tsv,.log,.env,.sh,.ps1,.bat,.cmd",
    ".toml,.ini,.cfg,.conf,.gitignore,.dockerfile,.makefile",
    ".vue,.svelte,.astro,.prisma,.kt,.swift,.dart,.tf,.proto",
  ].join(",");
}
