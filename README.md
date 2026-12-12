# AI Console

Antarmuka chat AI berbasis **React + Express** untuk provider yang mendukung API kompatibel dengan OpenAI. Aplikasi ini menyediakan streaming respons, riwayat percakapan, pemilihan model, dan coding agent dengan akses terbatas ke folder project.

<p>
  <a href="#fitur">Fitur</a> ·
  <a href="#mulai-cepat">Mulai Cepat</a> ·
  <a href="#konfigurasi">Konfigurasi</a> ·
  <a href="#coding-agent">Coding Agent</a> ·
  <a href="#api">API</a>
</p>

## Fitur

- Streaming respons secara real-time dengan kontrol **Stop**
- Riwayat percakapan multi-chat yang tersimpan di `localStorage`
- Dukungan provider OpenAI-compatible seperti OpenAI, Ngebug, Artbloom, OpenRouter, DeepSeek, Groq, Gemini, Ollama, dan lainnya
- Shortcut ganti provider cepat di sidebar berdasarkan `AI_BASE_URL` dan API key yang tersimpan
- Pemilihan model dari provider atau input model kustom
- Render Markdown, tabel, dan blok kode dengan tombol salin
- Lampiran file pada prompt: gambar (PNG/JPEG/GIF/WebP) dan file teks/kode
- Pengaturan system prompt, temperature, dan batas token
- Coding agent yang dapat membaca, mencari, membuat, atau mengubah file
- Eksekusi command dengan izin eksplisit dan batas waktu
- Tampilan responsif untuk desktop dan mobile
- API key disimpan di server dan tidak dikirim ke browser

## Mulai Cepat

### Prasyarat

- Node.js
- npm
- API key dari provider pilihan, atau Ollama yang berjalan secara lokal

### Instalasi

```bash
# Instal dependency
npm install

# Buat file konfigurasi
cp .env.example .env
```

Untuk Windows PowerShell:

```powershell
Copy-Item .env.example .env
```

Isi API key pada `.env`, lalu jalankan aplikasi:

```bash
npm run dev
```

Buka [http://localhost:5173](http://localhost:5173). Vite meneruskan request `/api` ke server Express di port `3001`.

### Mode Production

```bash
npm run build
npm start
```

Buka [http://localhost:3001](http://localhost:3001). Express akan menyajikan frontend dari folder `dist/`.

## Konfigurasi

Contoh konfigurasi minimal:

```env
AI_BASE_URL=https://api.artbloom.tech/v1
ARTBLOOM_API_KEY=isi_api_key_kamu
```

Server memilih API key berdasarkan host pada `AI_BASE_URL`. Anda dapat menyimpan beberapa key sekaligus dan berpindah provider hanya dengan mengubah `AI_BASE_URL`.

| Variable | Default | Keterangan |
| --- | --- | --- |
| `AI_BASE_URL` | `https://ngebug.id/v1` | Base URL provider, tanpa trailing slash |
| `AI_API_KEY` | — | Fallback atau override API key generik |
| `AI_KEY_ENV` | — | Memaksa penggunaan variabel key tertentu, misalnya `ARTBLOOM_API_KEY` |
| `AI_MODEL` | — | Override model global |
| `<PROVIDER>_MODEL` | — | Model khusus provider, misalnya `ARTBLOOM_MODEL` |
| `PORT` | `3001` | Port server Express |
| `HOST` | Semua interface | Alamat bind server |
| `CORS_ORIGIN` | — | Origin frontend terpisah, dipisahkan dengan koma |
| `WORKSPACE_DIR` | Root aplikasi | Folder default untuk coding agent |
| `AGENT_MAX_STEPS` | `8` | Batas langkah agent per permintaan |
| `AGENT_ALLOW_WRITE` | `1` | Set `0` untuk mematikan izin tulis secara permanen |
| `AGENT_ALLOW_COMMAND` | `1` | Set `0` untuk mematikan izin command secara permanen |
| `AGENT_ALLOW_FULL_ACCESS` | `1` | Set `0` untuk menyembunyikan opsi akses penuh secara permanen |

Provider bawaan:

| Provider | Base URL | Variable API key |
| --- | --- | --- |
| Ngebug | `https://ngebug.id/v1` | `NGEBUG_API_KEY` |
| Artbloom | `https://api.artbloom.tech/v1` | `ARTBLOOM_API_KEY` |
| OpenAI | `https://api.openai.com/v1` | `OPENAI_API_KEY` |
| OpenRouter | `https://openrouter.ai/api/v1` | `OPENROUTER_API_KEY` |
| DeepSeek | `https://api.deepseek.com/v1` | `DEEPSEEK_API_KEY` |
| Groq | `https://api.groq.com/openai/v1` | `GROQ_API_KEY` |
| Gemini | `https://generativelanguage.googleapis.com/v1beta/openai` | `GEMINI_API_KEY` |
| Mistral | `https://api.mistral.ai/v1` | `MISTRAL_API_KEY` |
| xAI | `https://api.x.ai/v1` | `XAI_API_KEY` |
| Together | `https://api.together.xyz/v1` | `TOGETHER_API_KEY` |
| Fireworks | `https://api.fireworks.ai/inference/v1` | `FIREWORKS_API_KEY` |
| Ollama | `http://localhost:11434/v1` | Opsional |

Untuk provider kustom, server mencoba menurunkan nama variabel dari hostname. Contohnya, `https://api.vendor.com/v1` menggunakan `VENDOR_API_KEY` sebelum fallback ke `AI_API_KEY`.

### Ganti provider cepat

Di bawah tombol **Pengaturan** pada sidebar ada kartu **Provider**. Klik kartu tersebut untuk membuka daftar:

- `AI_BASE_URL` yang tersimpan di browser (termasuk provider aktif), dan
- provider bawaan yang API key-nya sudah terisi di `.env`.

Pilih salah satu untuk langsung memperbarui `AI_BASE_URL` (dan `AI_KEY_ENV` bila key dipilih eksplisit), lalu daftar model dimuat ulang dan model default provider tersebut dipakai. Entri yang API key-nya belum ada di `.env` ditandai merah dan tidak bisa dipilih. Gunakan **Kelola provider & API key** untuk menambah URL atau memilih key lain.

## Lampiran File

Tombol **File** di toolbar composer (ikon paperclip) membuka pemilih file. Lampiran dikirim bersama pesan pada request yang sedang berjalan:

| Jenis | Format | Batas | Perlakuan |
| --- | --- | --- | --- |
| Gambar | PNG, JPEG, GIF, WebP | 2 MB per file | Dikirim sebagai `image_url` data URL (butuh model vision) |
| Teks/kode | `.txt`, `.md`, `.json`, `.js`, `.ts`, `.py`, `.css`, `.html`, `.env`, dll. | 300 KB per file | Disisipkan ke prompt sebagai blok kode |

- Maksimal 5 file per pesan. File yang lebih besar dipotong (teks) atau ditolak (gambar).
- File biner selain gambar belum didukung dan akan ditolak dengan pesan error.
- Metadata lampiran tersimpan di riwayat percakapan, tetapi data URL gambar tidak disimpan ke `localStorage` agar riwayat tidak membengkak. Gambar tetap dikirim ke API pada request terkait.
- Pada percakapan lanjutan, teks lampiran lama ikut dikirim ulang sebagai konteks; gambar lama hanya ditandai namanya.
- Batas ukuran body request server adalah 20 MB, dan server memvalidasi ulang tipe serta ukuran konten sebelum diteruskan ke provider.
- Isi lampiran dikirim ke provider AI yang sedang dipakai. Jangan lampirkan data sensitif ke provider yang tidak Anda percayai.

## Coding Agent

Coding agent dapat bekerja pada satu folder project yang dipilih pengguna.

1. Buka **Pengaturan** melalui ikon ⚙ atau `Ctrl+,`.
2. Masukkan path absolut folder project, lalu pilih **Cek**.
3. Aktifkan **Coding agent**.
4. Aktifkan **Izinkan mengubah file** dan/atau **Izinkan menjalankan command** bila diperlukan.
5. Aktifkan **Akses penuh** hanya jika agent perlu membaca/menulis file sensitif (`.env`, kredensial) atau folder yang biasanya diabaikan (`node_modules`, `.git`, `dist`).

Contoh perintah:

> Baca struktur project ini, jelaskan arsitekturnya, lalu tambahkan endpoint `/api/health`.

### Tool yang Tersedia

| Tool | Fungsi | Izin |
| --- | --- | --- |
| `list_directory` | Menampilkan isi folder | — |
| `read_file` | Membaca file dan rentang baris | — |
| `search_files` | Mencari teks atau nama file | — |
| `write_file` | Membuat atau menimpa file | Tulis |
| `replace_in_file` | Mengganti bagian teks tertentu | Tulis |
| `run_command` | Menjalankan command pada root workspace | Command |

> [!WARNING]
> Dengan izin tulis atau command aktif, AI dapat mengubah file dan menjalankan perintah nyata. Gunakan folder yang aman, idealnya repository dengan Git, lalu tinjau setiap perubahan.

### Batasan Keamanan

- Path absolut dan traversal `../` ditolak.
- Symlink yang keluar dari workspace ditolak.
- Secara default, `.env`, `.git`, dan `node_modules` tidak dapat ditulis.
- Secara default, file sensitif seperti `.env*`, kunci privat, `.npmrc`, dan kredensial tidak dapat dibaca oleh tool file.
- **Akses penuh** membuka pembatasan di atas; tool file tetap dibatasi di dalam workspace. `run_command` berjalan dengan hak pengguna seperti terminal biasa. Aktifkan hanya untuk project yang dipercaya; server dapat mematikannya permanen dengan `AGENT_ALLOW_FULL_ACCESS=0`.
- Ukuran baca, tulis, pencarian, dan output dibatasi (batas lebih besar saat akses penuh aktif).
- Command memiliki timeout dan dibatalkan ketika pengguna menekan **Stop**.
- Model harus mendukung function calling agar coding agent dapat digunakan.

## Kontrol Server

Buka **Pengaturan → Server lokal** untuk mematikan atau me-restart paksa proses `localhost:3001` tanpa mencari PID di Task Manager.

- **Restart server** — proses lama dihentikan, lalu proses baru dijalankan di background dan halaman dimuat ulang otomatis setelah server siap.
- **Matikan server** — port `3001` dibebaskan dan proses Node berhenti. Nyalakan lagi dengan `npm start` atau `npm run dev`.

Endpoint kontrol hanya menerima request dari `localhost` dan membutuhkan header `X-Console-Action: server-control`, sehingga tidak bisa dipanggil dari situs lain.

## Scripts

| Perintah | Fungsi |
| --- | --- |
| `npm run dev` | Menjalankan server dan Vite sekaligus dengan hot reload |
| `npm run build` | Membuat build frontend di folder `dist/` |
| `npm start` | Menjalankan server production |
| `npm run preview` | Menampilkan hasil build Vite secara lokal |
| `npm run cli` | Menjalankan script CLI lama dari `index.js` |

## Struktur Project

```text
.
├── server/
│   ├── config.js          # Konfigurasi provider dan environment
│   ├── ai.js              # Client, model, dan streaming
│   ├── agent.js           # Loop function-calling
│   ├── tools.js           # Tool file dan command
│   ├── control.js         # Restart/matikan proses server
│   └── index.js           # Express API dan static server
├── src/
│   ├── components/        # Komponen antarmuka chat
│   ├── hooks/             # State percakapan dan localStorage
│   ├── lib/               # API, format, dan storage helper
│   ├── App.jsx
│   ├── main.jsx
│   └── styles.css
├── public/
├── .env.example
├── index.js               # Script CLI lama
├── test.js                # Pemeriksaan model lama
└── vite.config.mjs
```

## API

| Method | Endpoint | Keterangan |
| --- | --- | --- |
| `GET` | `/api/health` | Status server, uptime, PID, port, dan provider |
| `GET` | `/api/config` | Konfigurasi publik dan status API key |
| `PUT` | `/api/config` | Memperbarui provider dan variabel API key |
| `GET` | `/api/models` | Daftar model; gunakan `?force=1` untuk melewati cache |
| `GET` | `/api/workspace?path=` | Memvalidasi folder workspace |
| `POST` | `/api/chat` | Chat streaming dengan opsi agent dan workspace |
| `POST` | `/api/server/restart` | Restart paksa server (localhost saja) |
| `POST` | `/api/server/shutdown` | Matikan paksa server (localhost saja) |

`POST /api/chat` menggunakan Server-Sent Events (SSE). Field `content` pada setiap pesan boleh berupa string atau array multimodal OpenAI (`text` dan `image_url`); server memvalidasi ulang ukuran dan tipe sebelum meneruskan ke provider. Contoh event:

```text
data: {"delta":"Halo"}
data: {"tool":{"id":"call_1","name":"read_file","summary":"src/App.jsx"}}
data: {"tool_result":{"id":"call_1","name":"read_file","ok":true,"ms":12}}
data: {"usage":{"prompt_tokens":10,"completion_tokens":5}}
data: {"done":true}
```

Jika error terjadi setelah stream dimulai, server mengirim:

```text
data: {"error":"Pesan error"}
```

## Troubleshooting

| Masalah | Solusi |
| --- | --- |
| API key belum dikonfigurasi | Isi key yang sesuai dengan `AI_BASE_URL` pada `.env`, lalu restart server |
| Daftar model hanya satu item | Provider tidak mendukung endpoint `/models`; masukkan model secara manual |
| Respons `401` atau `403` | Periksa API key, masa berlaku, dan akses ke model |
| Halaman 404 pada port `3001` | Jalankan `npm run build` sebelum `npm start` |
| Streaming terputus | Pastikan reverse proxy meneruskan SSE dan tidak melakukan buffering |
| Agent tidak memakai tool | Gunakan model yang mendukung function calling |
| Folder workspace tidak ditemukan | Masukkan path absolut yang valid lalu pilih **Cek** |
| Tool ditolak | Aktifkan izin yang diperlukan atau periksa variabel `AGENT_ALLOW_*` |

## Keamanan Deployment

- Jangan commit `.env` atau API key.
- Semua request provider dijalankan dari server, bukan browser.
- API secara default hanya menerima request same-origin.
- Atur `CORS_ORIGIN` hanya jika frontend benar-benar dipisah.
- Tambahkan autentikasi di depan `/api/*` sebelum deploy publik.
- Gunakan HTTPS atau reverse proxy yang aman.
- Jangan mengaktifkan izin tulis atau command pada server publik yang tidak dipercaya.

---

<p align="center">
  Dibuat sebagai fondasi ringan untuk aplikasi chat AI dengan React, Express, dan CSS murni.
</p>
