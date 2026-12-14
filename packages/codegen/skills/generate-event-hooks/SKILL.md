---
name: generate-event-hooks
description: "Use when generating named, typed event hooks such as
  useMessageCreated from a Simulcast event map with
  @priemskiyyy/simulcast-codegen: writing realtime.config.json for React, Vue,
  Solid, Svelte or React Native, running generate, check and watch,
  committing the output, failing CI on stale hooks, renaming hooks, fixing
  event-map shapes codegen rejects, and calling it from a script. Not for
  typing payloads or creating the dispatcher (typed-events)."
metadata:
  purpose: "Teach how to wire the event map and dispatcher into codegen, keep generated hooks in sync through check in CI, and fix the event-map shapes codegen rejects, without hand-editing its output."
  type: core
  library: "@priemskiyyy/simulcast-codegen"
  library_version: "0.4.1"
sources:
  - src/generateHooks.ts
  - src/commands/codegenCommand.ts
  - src/schemas/CodegenConfigurationSchema.ts
  - src/utils/readEventMap.ts
  - src/utils/renderHooks.ts
  - src/utils/writeGeneratedFiles.ts
  - src/utils/getHookNames.ts
  - priemskiyyy/simulcast:docs/codegen.md
  - priemskiyyy/simulcast:docs/typed-events.md
requires:
  - "@priemskiyyy/simulcast#typed-events"
---

# Generating event hooks

This skill builds on `@priemskiyyy/simulcast#typed-events`, which defines the event map and the `useChannelEvent` dispatcher. Codegen is optional, because `useChannelEvent(channel, "message.created", handler)` is already fully typed.

- Generated hooks add one named import per event and keep the map's channel and payload constraints.
- They reference `Events["message.created"]["payload"]`, so payload type changes need no regeneration. Only adding, removing or renaming events does.

## Rules

- Point codegen at the event map and a module-level dispatcher (Setup).
- Set `runtime` and `imports.extension` for the project's binding and bundler (Setup).
- Commit the output directory and its manifest, and run `check` in CI before type checking ("Generate, commit and check").
- Never edit generated files; change the map, `hookNames` or the dispatcher instead (Common Mistakes).
- Give the event map required, finite string keys with a string channel and a payload ("Shape the event map so codegen accepts it").

## Setup

```sh
pnpm add -D @priemskiyyy/simulcast-codegen typescript
```

It needs Node 22.18 or later, and TypeScript 5.8 or later but below 6.

```ts
// src/realtime/Events.ts
export type Message = { id: string; text: string };

export type Events = {
  "message.created": { channel: `rooms:${string}`; payload: Message };
  "member.joined": { channel: `rooms:${string}`; payload: { userId: string } };
};
```

```ts
// src/realtime/useChannelEvent.ts
import { createChannelEventHooks } from "@priemskiyyy/simulcast-react";
import type { Events } from "src/realtime/Events";

export const { useChannelEvent } = createChannelEventHooks<Events>();
```

```json
{
  "$schema": "./node_modules/@priemskiyyy/simulcast-codegen/config.schema.json",
  "events": { "file": "src/realtime/Events.ts", "type": "Events" },
  "dispatcher": {
    "file": "src/realtime/useChannelEvent.ts",
    "export": "useChannelEvent"
  },
  "output": "src/hooks/generated"
}
```

Save the configuration as `realtime.config.json` at the application root. Paths are relative to it, and comments are allowed.

| Field               | Meaning                                                                                                                                          |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `events`            | the module and exported type name of the event map                                                                                               |
| `dispatcher`        | the module and export of your `useChannelEvent`, created once with `createChannelEventHooks`; pass its `decode` there                            |
| `output`            | the directory codegen owns                                                                                                                       |
| `runtime`           | the binding generated hooks import types from: `@priemskiyyy/simulcast-react` by default, or `@priemskiyyy/simulcast-vue`, `-solid` or `-svelte` |
| `imports.extension` | `"js"`, the default, writes `.js` relative imports; `"none"` omits them for Metro and bundlers that resolve TypeScript sources                   |
| `tsconfig`          | defaults to the nearest config above the event-map file                                                                                          |
| `hookNames`         | overrides, such as `{ "message.created": "useNewMessage" }`; names must match `use[A-Z][a-zA-Z0-9]*`                                             |

## Core Patterns

### Generate, commit and check

Use these commands locally and in CI.

```sh
pnpm exec simulcast-codegen generate   # write hooks (also the default with no command)
pnpm exec simulcast-codegen check      # change nothing; exit 1 when hooks are stale
pnpm exec simulcast-codegen watch      # regenerate as the map and config change
```

- Every command takes `--config path/to/realtime.config.json`.
- `output` receives one file per hook, so `message.created` becomes `useMessageCreated.ts`. It also receives an `index.ts`, and `.simulcast-codegen.json`, the manifest of files codegen wrote. Commit all of them.
- Run `check` in CI before type checking. It compares the expected output byte for byte and fails with `Generated hooks are stale: <files>. Run simulcast-codegen generate.`

### Use the generated hooks

Use this in components instead of calling the dispatcher with an event name.

```tsx
// src/RoomFeed.tsx
import { useState } from "react";
import { useMemberJoined, useMessageCreated } from "src/hooks/generated";

type RoomFeedProps = { roomId: string };

export const RoomFeed = ({ roomId }: RoomFeedProps) => {
  const [lines, setLines] = useState<string[]>([]);

  useMessageCreated(`rooms:${roomId}`, (message) => {
    setLines((current) => [...current, message.text]);
  });

  useMemberJoined(`rooms:${roomId}`, ({ userId }) => {
    setLines((current) => [...current, `${userId} joined`]);
  });

  return <p>{lines.length} updates</p>;
};
```

- Each generated hook is `(channel, onEvent, options?) => useChannelEvent(channel, event, onEvent, options)`, so it behaves exactly like the dispatcher. It takes the same `parse` and `enabled` options, shares the same subscription and uses the same `decode`.
- A channel that does not match the event's `channel` type fails to compile.
- With `runtime` set to Vue, Solid or Svelte, the channel parameter also takes a ref, an accessor or a getter.

### Shape the event map so codegen accepts it

Use this table when `generate` rejects the map.

| Message starts with                           | Fix                                                                             |
| --------------------------------------------- | ------------------------------------------------------------------------------- |
| `Event "member.joined" is optional.`          | Make every event key required                                                   |
| `Event "a.b" has no "payload" field.`         | Declare both `channel` and `payload`; a missing `channel` reads the same way    |
| `Event "a.b" has an optional "payload".`      | Make both `channel` and `payload` required                                      |
| `Event "a.b" needs a string channel`          | Declare the channel as a string or template-literal type                        |
| `The event map must have finite event keys.`  | Replace `Record<string, ...>` or the index signature with a list of every event |
| `The event map must be one object type.`      | Intersect the maps, as in `A & B`, instead of joining them in a union           |
| `The event map must have finite string keys.` | Use string literal keys instead of numeric or symbol keys                       |

Template-literal channels, imported DTOs, re-exports, intersections and generic maps with defaults work. Codegen checks the map's shape, not the rest of its module, so a type error inside the event-map file, such as an unknown payload type, still generates. Type check the project as usual.

### Call it from a script

Use this when a build script needs the result instead of the command line.

```ts
// scripts/generateRealtimeHooks.ts
import { CodegenFailure, generateHooks } from "@priemskiyyy/simulcast-codegen";

try {
  const { events, changed, output } = generateHooks("realtime.config.json", {
    check: true,
  });

  console.log(
    `${events} hooks in ${output}; stale: ${changed.join(", ") || "none"}`,
  );
} catch (error) {
  if (!(error instanceof CodegenFailure)) {
    throw error;
  }

  console.error(error.message);
  process.exitCode = 1;
}
```

- `generateHooks(configPath, { check })` returns the number of events, the output directory and the files that changed. With `check: true`, it returns the files that would change.
- `CodegenFailure` is a problem in your project, reported with a readable message. Any other error is a bug in the tool and keeps its stack.

## Common Mistakes

### HIGH: Editing generated files

Wrong:

```diff
 // Generated by simulcast-codegen. Do not edit.
-export const useMessageCreated = (
+export const useNewMessage = (
```

Correct:

```json
{
  "$schema": "./node_modules/@priemskiyyy/simulcast-codegen/config.schema.json",
  "events": { "file": "src/realtime/Events.ts", "type": "Events" },
  "dispatcher": {
    "file": "src/realtime/useChannelEvent.ts",
    "export": "useChannelEvent"
  },
  "output": "src/hooks/generated",
  "hookNames": { "message.created": "useNewMessage" }
}
```

A changed hook still carries the `// Generated by simulcast-codegen. Do not edit.` header, so the next `generate` overwrites it and `check` fails in CI. Removing the header makes codegen refuse to touch the file: `Refusing to modify a file without the codegen header: <path>`. Change the event map, `hookNames` or the dispatcher instead, and write custom hooks in your own files around the generated ones. Source: src/utils/writeGeneratedFiles.ts.

### HIGH: Skipping `check` in CI

Wrong:

```yaml
steps:
  - run: pnpm install --frozen-lockfile
  - run: pnpm exec tsc --noEmit
```

Correct:

```yaml
steps:
  - run: pnpm install --frozen-lockfile
  - run: pnpm exec simulcast-codegen check
  - run: pnpm exec tsc --noEmit
```

Without it, an event added to the map has no hook until someone regenerates, and a removed event leaves a stale hook that fails type checking far from the change. Run `simulcast-codegen check` before type checking, and commit the manifest so stale hooks can be deleted. Source: src/commands/codegenCommand.ts.

### HIGH: An open or optional event map

Wrong:

```ts
export type Events = Record<string, { channel: string; payload: unknown }>;
```

Correct:

```ts
// src/realtime/Events.ts
export type Message = { id: string; text: string };

export type Events = {
  "message.created": { channel: `rooms:${string}`; payload: Message };
  "member.joined": { channel: `rooms:${string}`; payload: { userId: string } };
};
```

Codegen cannot enumerate the open map and stops with `The event map must have finite event keys.` The same map also gives `useChannelEvent` no event names to check. List each event with its channel and payload. Source: src/utils/readEventMap.ts.

### MEDIUM: Leaving `runtime` at its default outside React

Generated hooks import their types from `@priemskiyyy/simulcast-react` unless `runtime` names another binding. A Vue, Solid or Svelte project then fails to type check them, or gets React's plain-string channel type. Set `runtime` to your binding. Source: src/utils/renderHooks.ts.

### MEDIUM: `.js` imports in a Metro project

The default writes imports such as `../../realtime/Events.js`, which Metro does not map to TypeScript sources. Set `"imports": { "extension": "none" }` for React Native. Source: docs/codegen.md#configure.

### MEDIUM: A dispatcher codegen cannot import

`dispatcher.export` must be a module-level export of the hook that `createChannelEventHooks<Events>()` builds over the same map. A hook created inside a component, or over a different map, leaves the generated files without an import, or failing to type check. Source: src/utils/renderHooks.ts.

## Completion

- Open `realtime.config.json`. It should point at the event map and the module-level dispatcher, with `runtime` and `imports.extension` set for the project's binding and bundler. If generated hooks fail to type check, set `runtime` first.
- Run `simulcast-codegen generate`, then `git status`. The generated directory, its `index.ts` and `.simulcast-codegen.json` should all be committed. If any is untracked, commit it.
- Read the CI workflow. It should run `simulcast-codegen check` before type checking. If it does not, add the step.
- Run `simulcast-codegen check`. It should pass with no stale files. If it reports files, regenerate, and move any hand edits into the map, `hookNames` or your own files.
