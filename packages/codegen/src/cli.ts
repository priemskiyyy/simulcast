#!/usr/bin/env node
import { Cause, Console, Effect, Exit } from "effect";
import { codegenCommand } from "src/commands/codegenCommand";

const stop = new AbortController();

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => stop.abort());
}

const program = codegenCommand(process.argv.slice(2)).pipe(
  Effect.tapErrorTag("CodegenError", (error) => Console.error(error.message)),
  Effect.tapDefect((cause) => Console.error(Cause.pretty(cause))),
);

const exit = await Effect.runPromiseExit(program, { signal: stop.signal });

if (Exit.isFailure(exit) && !Cause.isInterruptedOnly(exit.cause)) {
  process.exitCode = 1;
}
