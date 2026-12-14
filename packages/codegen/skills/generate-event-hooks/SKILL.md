---
name: generate-event-hooks
description: "Use when generating named, typed event hooks (useMessageCreated
  and so on) from a Simulcast event map with @priemskiyyy/simulcast-codegen:
  realtime.config.json (events, dispatcher, output, runtime for Vue, Solid
  or Svelte, imports.extension none for Metro, tsconfig, hookNames), the
  generate, check and watch commands, committing hooks and the
  .simulcast-codegen.json manifest, running check in CI, event-map rules
  (required keys, string channels, no index signatures or unions of maps),
  never editing generated files, and generateHooks with CodegenFailure."
metadata:
  purpose: "Teach how to wire the event map and dispatcher into codegen, keep generated hooks in sync through check in CI, and fix the event-map shapes codegen rejects, without hand-editing its output."
  type: core
  library: "@priemskiyyy/simulcast-codegen"
  library_version: "0.4.0"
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

This skill builds on `@priemskiyyy/simulcast#typed-events`, which defines the event map and the `useChannelEvent` dispatcher. Codegen is optional: `useChannelEvent(channel, "message.created", handler)` is already fully typed. Generated hooks add one named import per event, keep the map's channel and payload constraints, and reference `Events["message.created"]["payload"]`, so payload type changes need no regeneration; only adding, removing or renaming events does.

## Setup

```sh
pnpm add -D @priemskiyyy/simulcast-codegen typescript
```

It needs Node 22.18 or later and TypeScript 5.8 or later, below 6.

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

Save the configuration as `realtime.config.json` at the application root; paths are relative to it, and comments are allowed.

| Field               | Meaning                                                                                                                    |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `events`            | the module and exported type name of the event map                                                                         |
| `dispatcher`        | the module and export of your `useChannelEvent`, created once with `createChannelEventHooks`; pass its `decode` there      |
| `output`            | the directory codegen owns                                                                                                 |
| `runtime`           | the binding generated hooks import types from; default `@priemskiyyy/simulcast-react`, or `-vue`, `-solid`, `-svelte`      |
| `imports.extension` | `"js"` (default) writes `.js` relative imports; `"none"` omits them for Metro and bundlers that resolve TypeScript sources |
| `tsconfig`          | defaults to the nearest config above the event-map file                                                                    |
| `hookNames`         | overrides, such as `{ "message.created": "useNewMessage" }`; names must match `use[A-Z][a-zA-Z0-9]*`                       |

## Core Patterns

### Generate, commit and check

```sh
pnpm exec simulcast-codegen generate   # write hooks (also the default with no command)
pnpm exec simulcast-codegen check      # change nothing; exit 1 when hooks are stale
pnpm exec simulcast-codegen watch      # regenerate as the map and config change
```

Every command takes `--config path/to/realtime.config.json`. `output` receives one file per hook (`message.created` becomes `useMessageCreated.ts`), an `index.ts`, and `.simulcast-codegen.json`, the manifest of files codegen wrote. Commit all of them, and run `check` in CI before type checking: it compares the expected output byte for byte and fails with `Generated hooks are stale: <files>. Run simulcast-codegen generate.`

### Use the generated hooks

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

Each generated hook is `(channel, onEvent, options?) => useChannelEvent(channel, event, onEvent, options)`, so it behaves exactly like the dispatcher: the same `parse` and `enabled` options, the same shared subscription, and the same `decode`. A channel that does not match the event's `channel` type fails to compile. With `runtime` set to Vue, Solid or Svelte, the channel parameter also takes a ref, accessor or getter.

### Shape the event map so codegen accepts it

| Rejected                                    | Message                                                                   | Fix                               |
| ------------------------------------------- | ------------------------------------------------------------------------- | --------------------------------- |
| an optional event key                       | `Event "member.joined" is optional. Every event key must be required.`    | make it required                  |
| optional or missing `channel` / `payload`   | `Event "a.b" has an optional "payload". It must be required.`             | declare both, required            |
| a non-string `channel`                      | `Event "a.b" needs a string channel, but its "channel" is ...`            | a string or template-literal type |
| `Record<string, ...>` or an index signature | `The event map must have finite event keys. ...`                          | list every event                  |
| a union of maps                             | `The event map must be one object type. ... intersect your maps instead.` | `A & B`                           |
| numeric or symbol keys                      | `The event map must have finite string keys. ...`                         | string literal keys               |

Template-literal channels, imported DTOs, re-exports, intersections and generic maps with defaults work. Codegen checks the map's shape, not the rest of its module: a type error inside the event-map file, such as an unknown payload type, still generates. Type check the project as usual.

### Call it from a script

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

`generateHooks(configPath, { check })` returns the number of events, the files that changed (or would change, with `check: true`) and the output directory. `CodegenFailure` is a problem in your project, reported with a readable message; any other error is a bug in the tool and keeps its stack.

## Common Mistakes

### HIGH: Editing generated files

A changed hook still carries the `// Generated by simulcast-codegen. Do not edit.` header, so the next `generate` overwrites it and `check` fails in CI. Removing the header makes codegen refuse to touch the file: `Refusing to modify a file without the codegen header: <path>`. Change the event map, `hookNames` or the dispatcher instead, and write custom hooks in your own files around the generated ones. Source: src/utils/writeGeneratedFiles.ts.

### HIGH: Skipping `check` in CI

Without it, an event added to the map has no hook until someone regenerates, and a removed event leaves a stale hook that fails type checking far from the change. Run `simulcast-codegen check` before type checking, and commit the manifest so stale hooks can be deleted. Source: src/commands/codegenCommand.ts.

### HIGH: An open or optional event map

Wrong:

```ts
export type Events = Record<string, { channel: string; payload: unknown }>;
```

Codegen cannot enumerate it and stops with `The event map must have finite event keys.` The same map also gives `useChannelEvent` no event names to check. List each event with its channel and payload. Source: src/utils/readEventMap.ts.

### MEDIUM: Leaving `runtime` at its default outside React

Generated hooks import their types from `@priemskiyyy/simulcast-react` unless `runtime` names another binding, so a Vue, Solid or Svelte project fails to type check them, or gets React's plain-string channel type. Set `runtime` to your binding. Source: src/utils/renderHooks.ts.

### MEDIUM: `.js` imports in a Metro project

The default writes imports such as `../../realtime/Events.js`, which Metro does not map to TypeScript sources. Set `"imports": { "extension": "none" }` for React Native. Source: docs/codegen.md#configure.

### MEDIUM: A dispatcher codegen cannot import

`dispatcher.export` must be a module-level export of the hook built by `createChannelEventHooks<Events>()` over the same map. A hook created inside a component, or over a different map, leaves the generated files without an import or failing to type check. Source: src/utils/renderHooks.ts.

## Completion

- `realtime.config.json` points at the event map and the module-level dispatcher, with `runtime` and `imports.extension` set for the project's binding and bundler.
- `simulcast-codegen generate` succeeds; the generated directory, its `index.ts` and `.simulcast-codegen.json` are committed.
- CI runs `simulcast-codegen check` before type checking.
- No generated file has been edited by hand.
