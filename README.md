# AI Console

Starter **React + Node.js** yang siap dipakai untuk membangun antarmuka chat AI di berbagai project. Backend Express mem-proxy provider **OpenAI-compatible** (OpenAI, ngebug, artbloom, Ollama, OpenRouter, dan sejenisnya), sementara frontend React menyediakan console chat lengkap dengan streaming.

Project ini dikembangkan dari dua script Node.js sederhana di folder ini (`index.js` dan `test.js`), lalu dijadikan aplikasi web yang bisa dipakai berulang.

## Fitur

- Chat streaming token-per-token (SSE) dengan tombol **stop**.
- **Coding agent**: AI bisa membaca, mencari, menulis/mengedit file, dan menjalankan command di folder project pilihanmu.
- Aktivitas agent (tool call + hasil) tampil live dan bisa dibuka detailnya.
- Riwayat percakapan tersimpan di `localStorage` (multi-chat, cari, hapus).
- Pemilihan model dari provider, plus input model kustom.
- Pengaturan system prompt, temperature, dan maks. token.
- Render markdown + tabel + blok kode dengan tombol salin.
- Responsif (desktop & mobile), sidebar drawer, shortcut keyboard.
- API key hanya disimpan di server (`.env`), tidak pernah dikirim ke browser.
- Mendukung banyak API key sekaligus di `.env` — server otomatis memilih key sesuai host `AI_BASE_URL`.

## Mulai cepat

```bash
# 1. Install dependency
npm install

# 2. Siapkan environment
# Windows PowerShell:
Copy-Item .env.example .env
# macOS/Linux:
# cp .env.example .env

# 3. Isi API key provider di .env (mis. NGEBUG_API_KEY / ARTBLOOM_API_KEY), lalu jalankan mode development
npm run dev
```

Buka **http://localhost:5173**. Vite akan mem-proxy request `/api` ke server Express di port `3001`.

### Mode production

```bash
npm run build
npm start
```

Buka **http://localhost:3001**. Express otomatis menyajikan hasil build React dari folder `dist/`.

## Konfigurasi `.env`

| Variable        | Wajib | Default                 | Keterangan                                      |
| --------------- | :---: | ----------------------- | ----------------------------------------------- |
| `AI_BASE_URL`   | tidak | `https://ngebug.id/v1`  | Base URL OpenAI-compatible, tanpa trailing slash. |
| `NGEBUG_API_KEY` | opsional* | —                   | Dipakai otomatis saat `AI_BASE_URL` mengarah ke `ngebug.id`. |
| `ARTBLOOM_API_KEY` | opsional* | —                 | Dipakai otomatis saat `AI_BASE_URL` mengarah ke `artbloom.tech`. |
| `OPENAI_API_KEY` | opsional* | —                   | Dipakai otomatis saat `AI_BASE_URL` mengarah ke `openai.com`. |
| `AI_API_KEY`    | opsional* | —                   | Fallback / override generik untuk provider mana pun. |
| `AI_KEY_ENV`    | tidak | —                       | Paksa pakai nama env tertentu, mis. `ARTBLOOM_API_KEY`. |
| `AI_MODEL`      | tidak | —                       | Override model default global (atau pakai `<PROVIDER>_MODEL`). |
| `PORT`          | tidak | `3001`                  | Port server Express.                            |
| `HOST`          | tidak | semua interface        | Opsional untuk membatasi alamat bind.           |
| `CORS_ORIGIN`   | tidak | —                       | Origin frontend terpisah, pisahkan dengan koma. |
| `WORKSPACE_DIR` | tidak | root aplikasi           | Folder project default untuk coding agent.      |
| `AGENT_MAX_STEPS` | tidak | `8`                   | Batas langkah agent per permintaan.             |
| `AGENT_ALLOW_WRITE` | tidak | aktif               | Set `0` untuk melarang ubah file secara permanen. |
| `AGENT_ALLOW_COMMAND` | tidak | aktif             | Set `0` untuk melarang command secara permanen. |

*Minimal isi API key untuk provider yang sesuai dengan `AI_BASE_URL` (atau `AI_API_KEY`). Untuk Ollama lokal (`localhost` / `127.0.0.1`), API key bersifat opsional.

Contoh `.env` dengan beberapa API key sekaligus — cukup ubah `AI_BASE_URL` lalu restart server untuk berpindah provider:

```env
NGEBUG_API_KEY=API_KEY_NGEBUG
ARTBLOOM_API_KEY=API_KEY_ARTBLOOM
OPENAI_API_KEY=API_KEY_OPENAI

# Ubah AI_BASE_URL saja untuk pindah provider:
AI_BASE_URL=https://api.artbloom.tech/v1
```

Registry host bawaan meliputi `ngebug.id` (`NGEBUG_API_KEY`), `artbloom.tech` (`ARTBLOOM_API_KEY`), `openai.com` (`OPENAI_API_KEY`), `openrouter.ai` (`OPENROUTER_API_KEY`), `deepseek.com` (`DEEPSEEK_API_KEY`), `groq.com` (`GROQ_API_KEY`), `generativelanguage.googleapis.com` (`GEMINI_API_KEY`), `mistral.ai` (`MISTRAL_API_KEY`), `x.ai` (`XAI_API_KEY`), `together.xyz` (`TOGETHER_API_KEY`), `fireworks.ai` (`FIREWORKS_API_KEY`), dan `localhost`/`127.0.0.1` (`OLLAMA_API_KEY`). Untuk domain kustom lain seperti `https://api.vendor.com/v1`, server juga mengecek `VENDOR_API_KEY` sebelum fallback ke `AI_API_KEY`.

## Coding agent (akses folder project)

Buka **Pengaturan** (ikon ⚙ atau `Ctrl+,`) lalu:

1. Isi **Folder project** dengan path absolut, mis. `C:\data\project-saya`. Klik **Cek** untuk memastikan folder valid.
2. Aktifkan **Coding agent** — AI boleh membaca dan mencari file.
3. Opsional: aktifkan **Izinkan mengubah file** dan **Izinkan menjalankan command**.

Setelah itu, minta AI mengerjakan sesuatu langsung, misalnya:

> Baca struktur project ini, jelaskan arsitekturnya, lalu tambahkan endpoint `/api/health` di server.

Setiap tool call tampil di dalam pesan sebagai **Aktivitas agent** (bisa diklik untuk melihat argumen dan output). Agent hanya bisa menyentuh folder yang dipilih, memakai path relatif.

### Tool yang tersedia

| Tool | Fungsi | Butuh izin |
| --- | --- | --- |
| `list_directory` | Lihat isi folder | — |
| `read_file` | Baca file (dengan nomor baris & rentang baris) | — |
| `search_files` | Cari teks/nama file rekursif | — |
| `write_file` | Buat / timpa file | ubah file |
| `replace_in_file` | Ganti potongan teks tertentu | ubah file |
| `run_command` | Jalankan command di root workspace | command |

Izin bisa dimatikan permanen dari server lewat `AGENT_ALLOW_WRITE=0` / `AGENT_ALLOW_COMMAND=0`.

### Batasan keamanan

- Path absolut dan `../` ditolak; symlink yang keluar workspace juga ditolak.
- `.env` dan folder `.git` / `node_modules` tidak bisa ditulis. File sensitif (`.env*`, kunci privat, `.npmrc`, kredensial) juga tidak bisa dibaca lewat tool file.
- Ukuran baca/tulis dan output tool dibatasi; pencarian mengabaikan `node_modules`, `.git`, `dist`, dll.
- Command punya timeout (default 30 detik, maks 120 detik) dan ikut dibatalkan saat kamu menekan **stop**.
- Izin command memberi akses shell nyata di folder project — aktifkan hanya jika kamu percaya pada instruksinya.
- Coding agent butuh model yang mendukung **function calling**. Jika provider tidak mendukung, AI Console otomatis kembali ke chat biasa dan menampilkan pemberitahuan.

> **Penting:** dengan izin tulis/command aktif, AI dapat mengubah file dan menjalankan perintah nyata. Gunakan folder yang aman (idealnya repo dengan Git) dan periksa hasilnya.

## Scripts

| Perintah         | Fungsi                                              |
| ---------------- | --------------------------------------------------- |
| `npm run dev`    | Jalankan server + Vite sekaligus (hot reload).      |
| `npm run build`  | Build frontend React ke `dist/`.                    |
| `npm start`      | Jalankan server production (serve API + `dist/`).   |
| `npm run cli`    | Jalankan script lama `index.js` di terminal.        |

## Struktur project

```
.
├─ server/
│  ├─ config.js        # Baca .env, fallback API key lama, izin agent
│  ├─ ai.js            # OpenAI client, daftar model, streaming
│  ├─ agent.js         # Loop tool-calling model <-> tool
│  ├─ tools.js         # Tool file/command + validasi workspace
│  └─ index.js         # Express: /api/* + serve dist/
├─ src/
│  ├─ components/
│  │  ├─ ChatMessage.jsx    # Markdown, blok kode, aksi pesan
│  │  ├─ Composer.jsx       # Input pesan + stop
│  │  ├─ EmptyState.jsx     # Hero & saran prompt
│  │  ├─ SettingsModal.jsx  # Model, prompt, workspace & izin agent
│  │  ├─ Sidebar.jsx        # Riwayat, workspace, info provider
│  │  └─ ToolActivity.jsx   # Aktivitas tool coding agent
│  ├─ hooks/useChatStore.js # State percakapan + localStorage
│  ├─ lib/
│  │  ├─ api.js             # fetch config/model + parser SSE
│  │  ├─ format.js          # Helper uid, judul, waktu
│  │  └─ storage.js         # Helper localStorage
│  ├─ App.jsx
│  ├─ main.jsx
│  └─ styles.css
├─ public/favicon.svg
├─ .env.example
├─ index.js            # script CLI lama (tetap dipertahankan)
└─ test.js             # script cek model lama
```

## Endpoint API

| Method | Endpoint       | Keterangan                                              |
| ------ | -------------- | ------------------------------------------------------- |
| GET    | `/api/health`  | Status server, uptime, provider.                        |
| GET    | `/api/config`  | Provider, base URL, model default, status API key, izin agent. |
| GET    | `/api/models`  | Daftar model (`?force=1` untuk bypass cache 5 menit).   |
| GET    | `/api/workspace?path=` | Validasi folder workspace (path absolut).       |
| POST   | `/api/chat`    | Chat streaming. Body: `messages`, `model`, `temperature`, `maxTokens`, `systemPrompt`, dan opsional `agent`, `workspace`, `allowWrite`, `allowCommand`. |

Response `/api/chat` berupa **SSE**:

```
data: {"delta":"Halo"}
data: {"tool":{"id":"call_1","name":"read_file","summary":"src/App.jsx","args":{"path":"src/App.jsx"}}}
data: {"tool_result":{"id":"call_1","name":"read_file","ok":true,"ms":12,"output":"…"}}
data: {"notice":"…"}
data: {"usage":{...}}
data: {"done":true}
```

Jika terjadi error setelah stream dimulai, server mengirim `data: {"error":"..."}`.

## Memakai ulang di project lain

1. Salin folder `server/`, `src/`, `index.html`, `vite.config.mjs`, `package.json`, dan `.env.example`.
2. Jalankan `npm install`.
3. Ganti `AI_BASE_URL` / `AI_MODEL` sesuai provider project tersebut.
4. Kembangkan komponen di `src/components/` — semua state chat sudah terpusat di `useChatStore`.

Bagian yang paling mudah diganti:

- **System prompt & parameter** → `DEFAULT_SETTINGS` di `src/hooks/useChatStore.js` atau modal pengaturan.
- **Tampilan** → token warna dan komponen di `src/styles.css`.
- **Provider** → `server/config.js` + `server/ai.js`.

## Keamanan

- Jangan commit file `.env` (sudah masuk `.gitignore`).
- API key tidak pernah dikirim ke browser; semua request keluar dari server.
- Secara default API hanya menerima request same-origin. Isi `CORS_ORIGIN` hanya jika frontend memang dipisah.
- Coding agent default-nya hanya **read-only**; izin tulis/command harus diaktifkan manual di Pengaturan.
- Untuk deploy publik, tambahkan autentikasi di depan `/api/*` dan gunakan HTTPS/reverse proxy. Jangan biarkan izin tulis/command aktif di server yang bisa diakses publik.

## Troubleshooting

| Masalah | Solusi |
| --- | --- |
| `API key belum dikonfigurasi` | Isi env key sesuai `AI_BASE_URL` (mis. `ARTBLOOM_API_KEY`, `NGEBUG_API_KEY`, atau `AI_API_KEY`) di `.env`, lalu restart `npm run dev` / `npm start`. |
| Daftar model hanya 1 item | Provider tidak mendukung `/models`. Isi nama model manual di Pengaturan → Nama model kustom. |
| `401` / `403` | API key salah, kedaluwarsa, atau tidak punya akses ke model tersebut. |
| Halaman 404 di port 3001 | Jalankan `npm run build` dulu sebelum `npm start`. |
| Streaming terputus | Pastikan reverse proxy meneruskan SSE (`proxy_buffering off` di nginx) dan tidak memakai kompresi. |
| Agent tidak memakai tool | Model tidak mendukung function calling. Ganti model atau kembali ke mode chat biasa. |
| `Folder workspace tidak ditemukan` | Isi path absolut yang benar di Pengaturan, lalu klik **Cek**. |
| Tool ditolak | Aktifkan izin ubah file / command di Pengaturan, atau periksa `AGENT_ALLOW_WRITE` / `AGENT_ALLOW_COMMAND` di `.env`. |
| Command timeout | Naikkan `timeout_ms` (maks 120000) atau pecah command menjadi lebih kecil. |

---

Dibuat sebagai fondasi **AI Console** yang ringan, tanpa framework UI tambahan — React + Express + CSS murni.
#   A I - C o n s o l e  
 