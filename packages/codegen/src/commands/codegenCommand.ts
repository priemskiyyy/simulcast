import path from "node:path";
import { parseArgs } from "node:util";
import { Console, Effect, Either, Stream } from "effect";
import { CodegenError } from "src/errors/CodegenError";
import { generateHooks } from "src/generateHooks";
import { tryCodegen } from "src/utils/tryCodegen";
import { watchHooks } from "src/utils/watchHooks";
import packageJson from "../../package.json";

const USAGE = `Generate typed hooks from a realtime event map.

Usage: simulcast-codegen [command] [--config <file>]

Commands:
  generate  Generate hooks from the application's TypeScript event map (default).
  check     Check generated hooks without changing files.
  watch     Regenerate when event types or configuration change.

Options:
  --config <file>  Path to the codegen configuration (default: realtime.config.json).
  --version        Show the version.
  -h, --help       Show this help.`;

const generate = (config: string) =>
  tryCodegen(() => generateHooks(config)).pipe(
    Effect.flatMap(({ events }) =>
      Console.log(`Generated ${events} event hooks.`),
    ),
  );

const check = (config: string) =>
  Effect.gen(function* () {
    const result = yield* tryCodegen(() =>
      generateHooks(config, { check: true }),
    );

    if (result.changed.length > 0) {
      return yield* new CodegenError({
        message: `Generated hooks are stale: ${result.changed.join(", ")}. Run simulcast-codegen generate.`,
      });
    }

    yield* Console.log(`Checked ${result.events} event hooks.`);
  });

const watch = (config: string) =>
  Effect.gen(function* () {
    const updates = yield* watchHooks(path.resolve(config));
    yield* Console.log(
      "Watching event types and configuration. Press Ctrl+C to stop.",
    );

    yield* Stream.runForEach(updates, (result) => {
      if (Either.isLeft(result)) {
        return Console.error(result.left.message);
      }

      const { events, changed } = result.right;

      if (changed.length === 0) {
        return Effect.void;
      }

      return Console.log(`Generated ${events} event hooks.`);
    });
  }).pipe(Effect.scoped);

const commands = new Map([
  ["generate", generate],
  ["check", check],
  ["watch", watch],
]);

const readArguments = (args: string[]) =>
  Effect.try({
    try: () =>
      parseArgs({
        args,
        allowPositionals: true,
        options: {
          config: { type: "string", default: "realtime.config.json" },
          version: { type: "boolean", default: false },
          help: { type: "boolean", short: "h", default: false },
        },
      }),
    catch: (cause) =>
      new CodegenError({
        message: cause instanceof Error ? cause.message : String(cause),
        cause,
      }),
  });

/** One run of the command line, without the name of the program. */
export const codegenCommand = (args: string[]) =>
  Effect.gen(function* () {
    const { values, positionals } = yield* readArguments(args);
    const [name = "generate", ...rest] = positionals;

    if (values.help) {
      return yield* Console.log(USAGE);
    }

    if (values.version) {
      return yield* Console.log(packageJson.version);
    }

    const command = commands.get(name);

    if (command === undefined || rest.length > 0) {
      return yield* new CodegenError({
        message: `Unknown command: ${positionals.join(" ")}. Use one of ${[...commands.keys()].join(", ")}.`,
      });
    }

    yield* command(values.config);
  });
