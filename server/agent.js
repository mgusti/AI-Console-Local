const { getClient, clampNumber, resolveModel } = require("./ai");
const config = require("./config");
const {
  getToolDefinitions,
  executeTool,
  describeToolCall,
  truncate,
  MAX_TOOL_OUTPUT,
} = require("./tools");

function buildSystemPrompt({ basePrompt, workspace, allowWrite, allowCommand, fullAccess }) {
  const rules = [
    "Anda adalah coding agent yang bekerja langsung di folder project pengguna.",
    `Workspace aktif: ${workspace.path}`,
    "Gunakan path relatif terhadap workspace pada semua tool. Jangan pernah memakai path absolut.",
    "Sebelum mengubah file, baca file tersebut terlebih dahulu dengan read_file. Jangan mengarang isi file.",
    "Gunakan list_directory dan search_files untuk memahami struktur project sebelum menyimpulkan sesuatu.",
    fullAccess
      ? "Akses penuh AKTIF: file sensitif (.env, kredensial, kunci privat) dan folder yang biasanya diabaikan (node_modules, .git, dist) bisa dibaca dan diubah. Hati-hati, jangan menampilkan rahasia tanpa diminta, dan jangan mengubah .env tanpa instruksi eksplisit."
      : "Jangan membaca atau menampilkan file sensitif seperti .env, kunci privat, atau kredensial. File tersebut dilindungi server.",
    "Untuk perubahan kecil, gunakan replace_in_file. Gunakan write_file hanya untuk file baru atau penulisan ulang total.",
    "Jangan menjalankan server long-running (dev server, watch mode) lewat run_command; minta pengguna menjalankannya.",
    "Setelah selesai, jelaskan secara ringkas file yang diubah, alasan perubahan, dan cara memverifikasinya.",
    "Jawab dalam bahasa yang dipakai pengguna. Tampilkan path file yang relevan.",
    allowWrite
      ? "Izin mengubah file AKTIF. Lakukan perubahan yang diminta dengan hati-hati."
      : "Izin mengubah file TIDAK aktif. Anda hanya boleh membaca dan mencari. Jika pengguna meminta perubahan, jelaskan bahwa izin ubah file perlu diaktifkan di Pengaturan.",
    allowCommand
      ? "Izin menjalankan command AKTIF. Gunakan command singkat untuk verifikasi (test, lint, build)."
      : "Izin menjalankan command TIDAK aktif. Jika perlu verifikasi, minta pengguna menjalankannya atau mengaktifkan izin command.",
  ];

  return [typeof basePrompt === "string" ? basePrompt.trim() : "", rules.join("\n")]
    .filter(Boolean)
    .join("\n\n");
}

function isToolUnsupportedError(error) {
  const text = `${error?.message || ""} ${JSON.stringify(error?.error || {})}`.toLowerCase();
  if (!text.includes("tool") && !text.includes("function")) return false;
  return (
    text.includes("not support") ||
    text.includes("unsupported") ||
    text.includes("not available") ||
    text.includes("unknown") ||
    text.includes("invalid") ||
    text.includes("does not support")
  );
}

function accumulateUsage(total, usage) {
  if (!usage) return total;
  return {
    prompt_tokens: (total.prompt_tokens || 0) + (usage.prompt_tokens || 0),
    completion_tokens: (total.completion_tokens || 0) + (usage.completion_tokens || 0),
    total_tokens: (total.total_tokens || 0) + (usage.total_tokens || 0),
  };
}

/**
 * Agent loop: model -> tool calls -> tool results -> model, sampai selesai.
 * Yield event: delta, tool, tool_result, notice, usage
 */
async function* runAgentStream({
  messages,
  model,
  temperature,
  maxTokens,
  systemPrompt,
  workspace,
  allowWrite = false,
  allowCommand = false,
  fullAccess = false,
  signal,
}) {
  const client = getClient();
  const resolvedModel = await resolveModel(model);
  const toolDefinitions = getToolDefinitions({ allowWrite, allowCommand });
  const conversation = [
    {
      role: "system",
      content: buildSystemPrompt({
        basePrompt: systemPrompt,
        workspace,
        allowWrite,
        allowCommand,
        fullAccess,
      }),
    },
    ...messages,
  ];

  const safeTemperature = clampNumber(temperature, 0, 2);
  const safeMaxTokens = clampNumber(maxTokens, 1, 32_000);
  let usageTotal = {};
  let step = 0;
  const maxSteps = config.agentMaxSteps;

  while (step < maxSteps) {
    if (signal?.aborted) {
      const error = new Error("Dibatalkan");
      error.name = "AbortError";
      throw error;
    }

    const stream = await client.chat.completions.create(
      {
        model: resolvedModel,
        messages: conversation,
        stream: true,
        ...(toolDefinitions.length ? { tools: toolDefinitions } : {}),
        ...(safeTemperature !== undefined ? { temperature: safeTemperature } : {}),
        ...(safeMaxTokens !== undefined ? { max_tokens: Math.round(safeMaxTokens) } : {}),
      },
      { signal }
    );

    let assistantContent = "";
    const callMap = new Map();

    for await (const chunk of stream) {
      const delta = chunk.choices?.[0]?.delta;
      if (!delta) continue;

      if (typeof delta.content === "string" && delta.content) {
        assistantContent += delta.content;
        yield { type: "delta", text: delta.content };
      }

      if (Array.isArray(delta.tool_calls)) {
        for (const partial of delta.tool_calls) {
          const index = Number.isInteger(partial.index) ? partial.index : callMap.size;
          const current = callMap.get(index) || {
            id: "",
            name: "",
            arguments: "",
          };

          if (partial.id) current.id = partial.id;
          if (partial.function?.name) current.name += partial.function.name;
          if (partial.function?.arguments) current.arguments += partial.function.arguments;

          callMap.set(index, current);
        }
      }

      if (chunk.usage) usageTotal = accumulateUsage(usageTotal, chunk.usage);
    }

    const calls = [...callMap.entries()]
      .sort(([a], [b]) => a - b)
      .map(([index, call], order) => ({
        id: call.id || `call_${step}_${order}_${Date.now()}`,
        type: "function",
        function: {
          name: call.name,
          arguments: call.arguments || "{}",
        },
      }))
      .filter((call) => call.function.name);

    if (calls.length === 0) {
      break;
    }

    conversation.push({
      role: "assistant",
      content: assistantContent || null,
      tool_calls: calls,
    });

    for (const call of calls) {
      const name = call.function.name;
      let args = {};
      let parseError = "";

      try {
        args = call.function.arguments ? JSON.parse(call.function.arguments) : {};
      } catch {
        parseError = "Argumen tool bukan JSON yang valid";
      }

      const described = describeToolCall(name, args);
      yield {
        type: "tool",
        tool: {
          id: call.id,
          name,
          summary: described.summary,
          args: described.args,
        },
      };

      const startedAt = Date.now();
      let result;
      if (parseError) {
        result = { ok: false, output: `Error: ${parseError}. Kirim ulang argumen yang valid.` };
      } else {
        result = await executeTool(name, args, {
          root: workspace.path,
          realRoot: workspace.realPath,
          allowWrite,
          allowCommand,
          fullAccess,
          signal,
        });
      }

      yield {
        type: "tool_result",
        tool_result: {
          id: call.id,
          name,
          ok: result.ok,
          ms: Date.now() - startedAt,
          output: truncate(result.output, 1500),
        },
      };

      conversation.push({
        role: "tool",
        tool_call_id: call.id,
        content: truncate(result.output, MAX_TOOL_OUTPUT),
      });
    }

    step += 1;
  }

  if (step >= maxSteps) {
    yield {
      type: "notice",
      notice: `Batas ${maxSteps} langkah agent tercapai. Persempit permintaan atau lanjutkan dengan pesan baru.`,
    };
  }

  if (usageTotal.total_tokens) {
    yield { type: "usage", usage: usageTotal };
  }
}

module.exports = {
  runAgentStream,
  isToolUnsupportedError,
};
