import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { Cause, Effect, Exit, Option } from "effect";
import { codegenCommand } from "src/commands/codegenCommand";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import packageJson from "../../package.json";

let directory = "";

beforeEach(() => {
  directory = mkdtempSync(path.join(tmpdir(), "simulcast-codegen-cli-"));

  const files = {
    "tsconfig.json": '{ "compilerOptions": { "strict": true, "noLib": true } }',
    "events.ts":
      "export type Events = { created: { channel: `rooms:${string}`; payload: string } };",
    "runtime.ts": "export const useChannelEvent = () => {};\n",
    "realtime.config.json": JSON.stringify({
      events: { file: "events.ts", type: "Events" },
      dispatcher: { file: "runtime.ts", export: "useChannelEvent" },
      output: "generated",
    }),
  };

  for (const [name, content] of Object.entries(files)) {
    writeFileSync(path.join(directory, name), content);
  }

  vi.spyOn(process, "cwd").mockReturnValue(directory);
});

afterEach(() => {
  vi.restoreAllMocks();
  rmSync(directory, { recursive: true, force: true });
});

/** What the command prints, and the message it fails with. */
const run = async (...args: string[]) => {
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  const exit = await Effect.runPromiseExit(codegenCommand(args));
  const printed = log.mock.calls.map(([line]) => String(line)).join("\n");
  log.mockRestore();

  if (Exit.isSuccess(exit)) {
    return { printed, failure: null };
  }

  const failure = Option.getOrThrow(Cause.failureOption(exit.cause));

  return { printed, failure: failure.message };
};

const config = () => path.join(directory, "realtime.config.json");
const isGenerated = () => existsSync(path.join(directory, "generated"));

test("without a command, it generates from realtime.config.json of the folder it runs in", async () => {
  expect(await run()).toEqual({
    printed: "Generated 1 event hooks.",
    failure: null,
  });
  expect(isGenerated()).toBe(true);
});

test("the configuration can come before the command, and with an equals sign", async () => {
  await run("generate", "--config", config());

  expect(await run(`--config=${config()}`, "check")).toEqual({
    printed: "Checked 1 event hooks.",
    failure: null,
  });
});

test("check fails on stale hooks and writes nothing", async () => {
  const { failure } = await run("check", "--config", config());

  expect(failure).toContain("Generated hooks are stale");
  expect(isGenerated()).toBe(false);
});

test("a missing configuration is a message, not a stack", async () => {
  const { failure } = await run("--config", path.join(directory, "none.json"));

  expect(failure).toContain("none.json");
});

test.each([
  [["publish"], "Unknown command: publish. Use one of generate, check, watch."],
  [["generate", "now"], "Unknown command: generate now."],
  [["toString"], "Unknown command: toString."],
  [["--confg", "x.json"], "--confg"],
  [["generate", "--config"], "--config"],
])("%j is refused before anything is generated", async (args, message) => {
  const { failure } = await run(...args);

  expect(failure).toContain(message);
  expect(isGenerated()).toBe(false);
});

test("--help and --version print and generate nothing", async () => {
  const help = await run("check", "-h");

  expect(help.printed).toMatch(/generate[^]*check[^]*watch[^]*--config/);
  expect(await run("--version")).toEqual({
    printed: packageJson.version,
    failure: null,
  });
  expect(isGenerated()).toBe(false);
});
