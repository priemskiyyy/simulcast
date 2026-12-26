# Contributing

Use Node 22.18 or newer and the pnpm version in `package.json`. Run `pnpm install --frozen-lockfile`, then `pnpm check` before submitting a change. It builds the packages and generates the hooks, runs the unit tests alone, because they take every core, then everything else side by side, and ends with one line that says whether all of it passed.

## Layout

- `packages/core`: the runtime, adapter contract, and mock adapter, published as `@priemskiyyy/simulcast`.
- `packages/react`: the provider and hooks.
- `packages/vue`, `packages/solid`, `packages/svelte`: the same API as composables, primitives, and rune-based utilities.
- `packages/adapters/*`: one package per provider, from `packages/adapters/centrifugo` to `packages/adapters/broadcast-channel`.
- `packages/devtools`: the browser inspector.
- `packages/codegen`: the Effect CLI that generates named hooks.
- `examples/*`: one small application per binding, each with hooks generated for its runtime.
- `tests/providers`: local transport tests for Socket.IO, MQTT, WebSocket, SSE, and BroadcastChannel, plus Ably authentication failure tests.
- `tests/partykit`, `tests/pusher`, `tests/services`: official local PartyKit, Pusher-compatible Soketi, Phoenix, and Supabase fixtures.
- `scripts`: the gates. Each was tried on something deliberately broken, so keep that habit when changing one. `pnpm test:lint` writes a wrong line for each ESLint rule and expects the rule to say so. `pnpm test:any` fails on an `any` that TypeScript inferred and nobody wrote. `pnpm test:package` compiles and runs the packed packages in an application of their own, on TypeScript 5.8, 6 and 7.
- `scripts/lint-canon.mjs`: the owner's own ESLint rules, from a private package. `ASSAY_CANON=<checkout> pnpm lint:canon` needs a built checkout of it, so neither `pnpm check` nor CI runs it. A rule that does not fit here is switched off in that file, with its reason. Its `--fix` changes layout only.
- `tools/typescript-7`: TypeScript 7, beside the TypeScript 6 of the workspace. `pnpm lint:typescript` runs both, except for the Vue, Svelte and Expo examples, whose checkers run on one.
- `tests/browser`: a browser fixture backed by a real Centrifugo container.

Hooks live in `hooks/` (`composables/`, `primitives/`, and `utilities/` in the other bindings), runtime owners and helpers in `utils/`, constants in `utils/constants/`, and shared contracts in `types/`. Internal contracts belong in each folder's `internal/` directory. Package roots export the supported public API explicitly, one export per file.

## Code

Prefer descriptive names, early returns, `type` over `interface`, and exhaustive dispatch closed by `assertUnreachable`. Use `src/...` imports within each package, except in `packages/svelte`, which `svelte-package` builds from relative `.js` imports; its `files` list excludes the compiled `*.test.*`, `*.fixture.*`, and `*.contracts.*` outputs so only the library is published. Keep lifecycle decisions in the owner responsible for cleanup. Avoid introducing a shared abstraction for a single use.

An adapter maps one provider onto the contract and nothing more: its state maps live in `utils/constants/`, and `createRealtimeAdapter` supplies the shared bookkeeping. Every adapter runs the shared conformance suite from `@priemskiyyy/simulcast/testing` in `src/conformance.test.ts`; provider-specific behavior gets its own tests next to it. Add behavior tests for changes to subscription ownership, callbacks, or cleanup. Keep hook JSDoc short and include an example.

## Laws and planted mistakes

`packages/core/src/laws` checks what the runtime promises: `pnpm test:orders` on every short story of one channel, with something done inside of every callback, and `pnpm test:stories` on long random ones. A failure prints the law and the story. Look at the story by hand first: until now, the checker was wrong more often than the runtime.

`pnpm test:mutation` plants each mistake of `scripts/mutants.mjs` in what Vitest loads, so no file changes, and names those that no fixed test notices. `pnpm test:mutation websocket` runs one adapter. When you change a line that a mistake is written for, change the mistake too. It needs `pnpm build`.

`pnpm attack` builds, and runs all of this at the size of the night. It takes minutes, so `pnpm check` leaves it out. The `nightly` workflow calls the same command.

[What never ran](docs/verification.md) lists what no test has seen. Take a line from there only when it really ran.

## Provider integration tests

Run `pnpm build && pnpm test:providers`. This suite uses the built public packages with a real Socket.IO server, an Aedes MQTT broker, a WebSocket server, HTTP SSE streams, and native BroadcastChannel. It needs no Docker or hosted credentials. Servers bind to automatically assigned loopback ports and are closed after each test. `pnpm check` and the package CI matrix also run it.

Run `pnpm test:partykit` for PartyKit's local runtime and `pnpm test:pusher` for the Pusher-compatible Soketi server. Both suites start and stop their own infrastructure. Pusher requires Docker.

For Phoenix and Supabase, start the local stack first:

```sh
pnpm --filter test-services services:up
pnpm test:services
pnpm --filter test-services services:down
```

Always run the cleanup command after testing. `pnpm test:integrations` runs all Node integration suites when this stack is available. The `providers-test` workflow keeps these heavier suites separate from the fast package checks.

See [the coverage matrix](tests/providers/README.md) for assertions, setup links, and limits. Ably message delivery through the hosted service remains untested without credentials.

## Browser tests

Docker is required. Run `pnpm exec playwright install chromium firefox webkit` once, then `pnpm test:browser`. The suite starts its own Centrifugo container and test servers, and removes them on exit. Ports 4173–4178 must be free.

## Skills

Each package's `skills/` folder ships in its npm package and teaches coding agents to use it, through [TanStack Intent](https://tanstack.com/intent). `pnpm check` validates the skills and type-checks their examples against the sources. A change to an API or behavior a skill describes updates that skill in the same commit. Record the outcome with `pnpm exec intent maintainer review --updated "<what changed>"`, or `--unchanged "<why>"` when no skill needed a change, so `pnpm exec intent maintainer check` passes.
