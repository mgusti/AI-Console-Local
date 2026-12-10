import { AlertTriangle, Check, Loader2, Wrench } from "lucide-react";

const TOOL_LABELS = {
  list_directory: "Lihat folder",
  read_file: "Baca file",
  search_files: "Cari file",
  write_file: "Tulis file",
  replace_in_file: "Edit file",
  run_command: "Jalankan command",
};

export default function ToolActivity({ tools }) {
  if (!tools?.length) return null;

  return (
    <div className="tool-activity">
      <div className="tool-activity__head">
        <Wrench size={12} />
        <span>Aktivitas agent</span>
        <span className="tool-activity__count">{tools.length} langkah</span>
      </div>

      {tools.map((tool) => {
        const running = tool.status === "running";
        const failed = tool.status === "error";

        return (
          <details
            key={tool.id}
            className={`tool-row ${running ? "tool-row--running" : ""} ${
              failed ? "tool-row--error" : ""
            }`}
          >
            <summary>
              <span className="tool-row__icon">
                {running ? (
                  <Loader2 size={13} className="spin" />
                ) : failed ? (
                  <AlertTriangle size={13} />
                ) : (
                  <Check size={13} />
                )}
              </span>
              <span className="tool-row__name">{TOOL_LABELS[tool.name] || tool.name}</span>
              <span className="tool-row__summary">{tool.summary}</span>
              {tool.ms != null && <span className="tool-row__ms">{tool.ms} ms</span>}
            </summary>

            <div className="tool-row__detail">
              {tool.args && Object.keys(tool.args).length > 0 && (
                <pre>{JSON.stringify(tool.args, null, 2)}</pre>
              )}
              {tool.output && <pre className="tool-row__output">{tool.output}</pre>}
            </div>
          </details>
        );
      })}
    </div>
  );
}
