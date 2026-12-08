import { createHash } from "node:crypto";
import { appendFileSync, existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { StringDecoder } from "node:string_decoder";
import { fidelityText } from "./message-fidelity.mjs";

const args = process.argv.slice(2);
const arg = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const file = arg("--session");
const entries =
  file && existsSync(file) ? readFileSync(file, "utf8").trim().split("\n").map(JSON.parse) : [];
const promptCommands = args
  .flatMap((a, i) => (a === "--prompt-template" && existsSync(args[i + 1]) ? [args[i + 1]] : []))
  .flatMap((dir) => readdirSync(dir).filter((name) => name.endsWith(".md")))
  .map((name) => ({ name: name.slice(0, -3), source: "prompt" }));
const skillCommands = args
  .flatMap((a, i) => {
    const path = args[i + 1];
    if (a === "--skill" && existsSync(path)) return [path];
    if (a !== "--extension" || !existsSync(join(path, "package.json"))) return [];
    const manifest = JSON.parse(readFileSync(join(path, "package.json"), "utf8"));
    return (manifest.pi?.skills ?? []).map((entry) => join(path, entry));
  })
  .flatMap((dir) =>
    readdirSync(dir)
      .filter((name) => existsSync(join(dir, name, "SKILL.md")))
      .map((name) => ({ name: `skill:${name}`, source: "skill" })),
  );
const sessionId = entries[0]?.id ?? arg("--session-id") ?? "probe";
const sessionFile =
  file ?? join(process.env.PI_CODING_AGENT_SESSION_DIR ?? process.cwd(), `${sessionId}.jsonl`);
const messages = entries
  .filter((e) => e.type === "message" || e.type === "compaction")
  .map((e) =>
    e.type === "compaction"
      ? { role: "compactionSummary", summary: e.summary, tokensBefore: e.tokensBefore }
      : e.message,
  );
const settings = (() => {
  try {
    return JSON.parse(
      readFileSync(join(process.env.PI_CODING_AGENT_DIR ?? "", "settings.json"), "utf8"),
    );
  } catch {
    return {};
  }
})();
const saved =
  settings.defaultProvider === "fake" && ["alpha", "gamma"].includes(settings.defaultModel)
    ? `fake/${settings.defaultModel}`
    : undefined;
const [provider, id] = (arg("--model") ?? saved ?? "fake/alpha").split("/");
let model = { provider, id };
let thinkingLevel = arg("--thinking") ?? settings.defaultThinkingLevel ?? "medium";
let sessionName = arg("--name");
let streaming = false;
let streamTimer;
let refuseStop = false;
const steering = [],
  followUp = [];
const queueUpdate = () =>
  out({ type: "queue_update", steering: [...steering], followUp: [...followUp] });

const out = (record) => process.stdout.write(`${JSON.stringify(record)}\n`);
const respond = (cmd, data, error) =>
  out({
    id: cmd.id,
    type: "response",
    command: cmd.type,
    success: !error,
    ...(error ? { error } : { data }),
  });
const audit = (record) => {
  if (process.env.PIANO_TEST_AUDIT)
    appendFileSync(process.env.PIANO_TEST_AUDIT, `${JSON.stringify(record)}\n`);
};
audit({ command: "start", args, sessionId, cwd: process.cwd(), pid: process.pid });
const cost = () => messages.reduce((sum, m) => sum + (m.usage?.cost?.total ?? 0), 0);

function reply(text) {
  const usage = {
    input: 1200,
    output: 300,
    cacheRead: 0,
    cacheWrite: 0,
    totalTokens: 1500,
    cost: { input: 0.0018, output: 0.0045, cacheRead: 0, cacheWrite: 0, total: 0.0063 },
  };
  const message = {
    role: "assistant",
    content: [{ type: "text", text }],
    api: "fake",
    provider: model.provider,
    model: model.id,
    usage,
    stopReason: "stop",
    timestamp: Date.now(),
  };
  out({ type: "message_start", message: { ...message, content: [] } });
  out({
    type: "message_update",
    assistantMessageEvent: { type: "text_delta", contentIndex: 0, delta: text },
  });
  messages.push(message);
  out({ type: "message_end", message });
  out({ type: "turn_end", message, toolResults: [] });
  out({ type: "agent_end", messages: [message], willRetry: false });
  streaming = false;
  out({ type: "agent_settled" });
}

function handle(cmd) {
  audit({
    command: cmd.type,
    text: cmd.message,
    sessionId,
    ...(cmd.images
      ? {
          images: cmd.images.map((i) => ({
            mimeType: i.mimeType,
            bytes: Buffer.from(i.data, "base64").length,
            hash: createHash("sha256").update(Buffer.from(i.data, "base64")).digest("hex"),
          })),
          streamingBehavior: cmd.streamingBehavior,
        }
      : {}),
    ...(cmd.type === "extension_ui_response" ? { answer: cmd } : {}),
  });
  switch (cmd.type) {
    case "extension_ui_response":
      return reply(`Answer: ${cmd.cancelled ? "cancelled" : cmd.value}`);
    case "get_state":
      if (
        sessionId !== "probe" &&
        !file &&
        process.env.PIANO_TEST_STARTUP_FAILURE &&
        existsSync(process.env.PIANO_TEST_STARTUP_FAILURE)
      ) {
        setTimeout(
          () =>
            out({
              type: "response",
              command: cmd.type,
              id: cmd.id,
              success: false,
              error: "Fixture: Pi could not become ready",
            }),
          4000,
        );
        return;
      }
      return respond(cmd, {
        sessionId,
        sessionFile,
        sessionName,
        model,
        thinkingLevel,
        isStreaming: streaming,
        isCompacting: false,
      });
    case "get_messages":
      return respond(cmd, { messages });
    case "get_entries": {
      const all = [
        ...entries.filter((e) => e.type === "custom"),
        ...messages.map((message, i) => ({ type: "message", id: `e${i}`, message })),
      ];
      const since = cmd.since === undefined ? -1 : all.findIndex((e) => e.id === cmd.since);
      return respond(cmd, { entries: all.slice(since + 1), leafId: all.at(-1)?.id ?? null });
    }
    case "get_session_stats":
      return respond(cmd, {
        cost: cost(),
        contextUsage: {
          tokens: 1500 * messages.length,
          contextWindow: 200000,
          percent: 0.75 * messages.length,
        },
      });
    case "get_commands":
      return respond(cmd, { commands: [...promptCommands, ...skillCommands] });
    case "get_available_models":
      return respond(cmd, {
        models: [
          { provider: "fake", id: "alpha", reasoning: true, contextWindow: 200000 },
          { provider: "fake", id: "gamma", reasoning: true, contextWindow: 400000 },
        ],
      });
    case "set_model":
      model = { provider: cmd.provider, id: cmd.modelId };
      return respond(cmd, model);
    case "set_thinking_level":
      thinkingLevel = cmd.level;
      out({ type: "thinking_level_changed", level: cmd.level });
      return respond(cmd);
    case "set_session_name":
      sessionName = cmd.name;
      return respond(cmd, {});
    case "clear_queue": {
      const restored = { steering: [...steering], followUp: [...followUp] };
      steering.length = 0;
      followUp.length = 0;
      queueUpdate();
      return respond(cmd, restored);
    }
    case "abort":
      if (refuseStop) {
        refuseStop = false;
        return respond(cmd, undefined, "fake Pi refused to stop");
      }
      clearInterval(streamTimer);
      streaming = false;
      out({ type: "agent_end", messages: [], willRetry: false });
      out({ type: "agent_settled" });
      return respond(cmd);
    case "prompt": {
      if (cmd.message === "Follow up without credentials")
        return respond(cmd, undefined, "No API key found for the selected model");
      if (streaming) {
        if (!["steer", "followUp"].includes(cmd.streamingBehavior))
          return respond(cmd, undefined, "Agent is streaming");
        (cmd.streamingBehavior === "steer" ? steering : followUp).push(cmd.message);
        queueUpdate();
        return respond(cmd, { disposition: "queued" });
      }
      respond(cmd, { disposition: "started" });
      streaming = true;
      const user = {
        role: "user",
        content: cmd.images?.length
          ? [{ type: "text", text: cmd.message }, ...cmd.images]
          : cmd.message,
        timestamp: Date.now(),
      };
      messages.push(user);
      out({ type: "agent_start" });
      out({ type: "turn_start" });
      out({ type: "message_start", message: user });
      out({ type: "message_end", message: user });
      if (cmd.message === "question") {
        out({
          type: "extension_ui_request",
          id: "browser-question",
          method: "select",
          title: "Which checks?",
          options: ["Quick checks", "Full suite"],
        });
      } else if (cmd.message === "stream" || cmd.message === "stream-fidelity") {
        out({ type: "message_start", message: { role: "assistant", content: [] } });
        if (cmd.message === "stream-fidelity")
          out({
            type: "message_update",
            assistantMessageEvent: {
              type: "text_delta",
              contentIndex: 0,
              delta: `${fidelityText}\n\n`,
            },
          });
        let line = 0;
        streamTimer = setInterval(() => {
          line += 1;
          audit({ command: "stream", sessionId, line, pid: process.pid });
          out({
            type: "message_update",
            assistantMessageEvent: {
              type: "text_delta",
              contentIndex: 0,
              delta: `Streaming line ${line}. ${"Variable height output. ".repeat(12)}\n\n`,
            },
          });
        }, 120);
      } else if (cmd.message === "hold until released") {
        const release = join(dirname(process.env.PIANO_TEST_AUDIT ?? ""), "release-hold");
        streamTimer = setInterval(() => {
          if (!existsSync(release)) return;
          clearInterval(streamTimer);
          reply("released");
        }, 50);
      } else if (cmd.message === "hold, refuse stop") refuseStop = true;
      else if (cmd.message !== "hold") reply(`echo: ${cmd.message}`);
      return;
    }
    default:
      return respond(cmd, undefined, `fake Pi does not handle ${cmd.type}`);
  }
}

const decoder = new StringDecoder("utf8");
let buffer = "";
process.stdin.on("data", (chunk) => {
  buffer += decoder.write(chunk);
  for (let end = buffer.indexOf("\n"); end >= 0; end = buffer.indexOf("\n")) {
    const line = buffer.slice(0, end);
    buffer = buffer.slice(end + 1);
    if (line.trim()) handle(JSON.parse(line));
  }
});
process.stdin.on("end", () => process.exit(0));
