import { Brain, Code2, PenLine, Sparkles, Terminal } from "lucide-react";

const suggestions = [
  {
    icon: Brain,
    title: "Jelaskan konsep RAG",
    prompt: "Jelaskan konsep RAG (Retrieval-Augmented Generation) dengan analogi sederhana dan contoh implementasinya.",
  },
  {
    icon: Code2,
    title: "Buat REST API Express",
    prompt: "Buatkan REST API sederhana dengan Express.js dan autentikasi JWT, lengkap dengan struktur folder dan penjelasan tiap file.",
  },
  {
    icon: Terminal,
    title: "Debug error React",
    prompt: "Saya punya error 'Too many re-renders' di React. Jelaskan penyebab umumnya dan cara memperbaikinya dengan contoh kode.",
  },
  {
    icon: PenLine,
    title: "Rencana konten 7 hari",
    prompt: "Buat rencana konten media sosial 7 hari untuk produk aplikasi AI, lengkap dengan hook, caption, dan call-to-action.",
  },
];

export default function EmptyState({ onPick, disabled, config }) {
  const expectedKey = config?.keyEnv || "AI_API_KEY";
  return (
    <div className="empty">
      <div className="empty__orb">
        <Sparkles size={26} />
      </div>
      <h2>
        Ada yang bisa <span className="gradient-text">saya bantu?</span>
      </h2>
      <p className="empty__lead">
        Tanyakan apa saja, minta bantuan menulis kode, atau mulai dari ide di bawah ini.
      </p>

      <div className="suggestions">
        {suggestions.map(({ icon: Icon, title, prompt }) => (
          <button
            key={title}
            type="button"
            className="suggestion"
            onClick={() => onPick(prompt)}
            disabled={disabled}
          >
            <span className="suggestion__icon">
              <Icon size={16} />
            </span>
            <span>{title}</span>
          </button>
        ))}
      </div>

      {disabled && (
        <p className="empty__warning">
          API key belum dikonfigurasi. Salin <code>.env.example</code> menjadi <code>.env</code>,
          isi <code>{expectedKey}</code> (atau <code>AI_API_KEY</code>), lalu restart server.
        </p>
      )}
    </div>
  );
}
