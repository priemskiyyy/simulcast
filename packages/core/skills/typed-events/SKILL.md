---
name: typed-events
description: "Use when typing or validating Simulcast realtime payloads
  with @priemskiyyy/simulcast and a framework binding: checking publications
  with Zod, Valibot, ArkType or a hand-written parser, decoding JSON text or
  MQTT bytes, skipping malformed messages, routing several event types on one
  channel through an event map, and adding an event decoder for Centrifugo
  or MQTT. Not for generating named event hooks (generate-event-hooks)."
metadata:
  purpose: "Teach how to turn untyped publication data into checked, typed payloads at the channel boundary, and how to route several event types on one channel through an event map, so handlers never trust a generic or cast."
  type: core
  library: "@priemskiyyy/simulcast"
  library_version: "0.4.1"
sources:
  - src/utils/createChannelEventMatcher.ts
  - src/utils/internal/decodeProviderEvent.ts
  - src/types/EventDefinition.ts
  - src/types/ChannelEventConfiguration.ts
  - priemskiyyy/simulcast:docs/typed-events.md
  - priemskiyyy/simulcast:docs/parsing.md
requires:
  - realtime-client
---

# Typed payloads and event maps

Read realtime-client first. `publication.data` is `unknown` on purpose, because the server decides what arrives. Parse it at the channel boundary, where its type comes from the parser.

The examples use React. The Vue, Solid and Svelte bindings, such as `@priemskiyyy/simulcast-vue`, take the same `parse` option and export the same `createChannelEventHooks`. Their channel argument also accepts a ref, accessor or getter.

## Rules

- Pass a `parse` to every consumer of server data, and let its return type type the handler (Setup).
- Use a synchronous parser that throws ("Pass a synchronous parser that throws").
- Decode JSON text and byte payloads before validating. Read [wire formats](references/wire-formats.md) when the provider delivers text or bytes, as SSE, MQTT and some WebSocket protocols do.
- Skip expected malformed messages in the handler with `safeParse`; never return `null` from `parse` ("Skip malformed messages in the handler").
- Route several event types through one event map and a module-level `createChannelEventHooks` ("Route several event types with an event map").
- Add a `decode` when the provider sets no event name, as on Centrifugo and MQTT ("Decode an envelope when the provider has no event names").

## Setup

```ts
// src/realtime/MessageSchema.ts
import { z } from "zod";

export const MessageSchema = z.object({
  id: z.string().min(1),
  text: z.string().min(1),
});

export type Message = z.infer<typeof MessageSchema>;
```

```tsx
// src/MessagePreview.tsx
import { useState } from "react";
import { useChannel } from "@priemskiyyy/simulcast-react";
import { MessageSchema } from "src/realtime/MessageSchema";

type MessagePreviewProps = { roomId: string };

export const MessagePreview = ({ roomId }: MessagePreviewProps) => {
  const [text, setText] = useState("Waiting for a message");

  useChannel(`rooms:${roomId}`, (message) => setText(message.text), {
    parse: MessageSchema.parse,
  });

  return <p>{text}</p>;
};
```

- `parse` runs on every publication this consumer receives, before the handler.
- Its return type becomes the handler's payload type.
- The handler's second argument is still the raw publication, with unparsed `data`, `event` and `native`.

## Core Patterns

### Pass a synchronous parser that throws

Use this for every schema library, or for a hand-written check.

| Library    | Pass as `parse`                     |
| ---------- | ----------------------------------- |
| Zod        | `Schema.parse`                      |
| Valibot    | `v.parser(Schema)`                  |
| ArkType    | `Schema.assert`                     |
| TypeScript | a function that narrows and returns |

```ts
// src/realtime/parseMessage.ts
export const parseMessage = (data: unknown) => {
  if (typeof data !== "object" || data === null) {
    throw new Error("Expected a message object");
  }

  if (!("id" in data) || typeof data.id !== "string") {
    throw new Error("Expected a message id");
  }

  if (!("text" in data) || typeof data.text !== "string") {
    throw new Error("Expected message text");
  }

  return { id: data.id, text: data.text };
};
```

- Pass parsers by reference. With an inline `parse: (raw) => ...` and an unannotated handler, TypeScript cannot infer the payload and falls back to `unknown`.
- If you must write the parser inline, annotate its parameter or the handler's.
- ArkType's `Schema(data)` returns an error object instead of throwing, which Simulcast would hand to your handler; use `assert`.

### Declare a wire type only when you cannot validate

Use this only for trusted, same-origin sources, such as BroadcastChannel between your own tabs.

```tsx
// src/CartBadge.tsx
import { useState } from "react";
import { useChannel } from "@priemskiyyy/simulcast-react";

type CartChange = { itemCount: number };

export const CartBadge = () => {
  const [itemCount, setItemCount] = useState(0);

  useChannel<CartChange>("cart", (change) => setItemCount(change.itemCount));

  return <p>{itemCount} items</p>;
};
```

- `useChannel<Message>(channel, handler)` types the handler and checks nothing at runtime.
- When you pass both a generic and a parser, their types must agree.

### Skip malformed messages in the handler

Use this when malformed messages are expected and should be skipped rather than reported as failures.

```tsx
// src/TolerantPreview.tsx
import { useState } from "react";
import { useChannel } from "@priemskiyyy/simulcast-react";
import { MessageSchema } from "src/realtime/MessageSchema";

export const TolerantPreview = () => {
  const [text, setText] = useState("Waiting for a message");

  useChannel("rooms:demo", (data) => {
    const result = MessageSchema.safeParse(data);

    if (!result.success) {
      console.warn("Skipped an invalid room message", {
        issueCount: result.error.issues.length,
      });
      return;
    }

    setText(result.data.text);
  });

  return <p>{text}</p>;
};
```

- A throwing parser isolates the failure from other consumers and rethrows it in a microtask. It reaches the global `error` handler in a browser, and is an uncaught exception in Node.
- A parser failure is not a channel error, and React error boundaries do not see it.
- `safeParse` does not catch an earlier `JSON.parse` or `TextDecoder` failure. Handle those at the decoding step if the policy is to skip.

### Route several event types with an event map

Use this when one channel carries more than one kind of message.

```ts
// src/realtime/Events.ts
import type { Message } from "src/realtime/MessageSchema";

export type Events = {
  "message.created": { channel: `rooms:${string}`; payload: Message };
  "presence.changed": {
    channel: `rooms:${string}`;
    payload: { online: number };
  };
};
```

```ts
// src/realtime/useChannelEvent.ts
import { createChannelEventHooks } from "@priemskiyyy/simulcast-react";
import type { Events } from "src/realtime/Events";

export const { useChannelEvent } = createChannelEventHooks<Events>();
```

```tsx
// src/RoomFeed.tsx
import { useChannelEvent } from "src/realtime/useChannelEvent";
import { MessageSchema } from "src/realtime/MessageSchema";

type RoomFeedProps = { roomId: string; onMessage: (text: string) => void };

export const RoomFeed = ({ roomId, onMessage }: RoomFeedProps) => {
  useChannelEvent(
    `rooms:${roomId}`,
    "message.created",
    (message) => onMessage(message.text),
    { parse: MessageSchema.parse },
  );

  return null;
};
```

- Each entry names the channels it can arrive on and its payload, so `useChannelEvent("billing", "message.created", handler)` does not compile.
- Create the hook once in a module, not in a component; code generation imports it from there.
- Every `useChannelEvent` call goes through `useChannel`, so listeners for different events on one channel share one native subscription. A `parse` passed to `useChannelEvent` runs only for matching events and must return that event's payload type.
- Without a `decode`, the event name is `publication.event`. Pusher, Ably, Supabase, Socket.IO and Phoenix set it, and so do SSE named events and a WebSocket `decode` that returns `event`.

### Decode an envelope when the provider has no event names

Use this on Centrifugo and MQTT, whose publications carry no event name.

```ts
// src/realtime/useRoomEvent.ts
import { z } from "zod";
import { createChannelEventHooks } from "@priemskiyyy/simulcast-react";
import type { Events } from "src/realtime/Events";

const EnvelopeSchema = z.object({ name: z.string(), body: z.unknown() });

export const { useChannelEvent: useRoomEvent } =
  createChannelEventHooks<Events>({
    decode: ({ data }) => {
      const result = EnvelopeSchema.safeParse(data);

      if (!result.success) {
        return null;
      }

      return { eventType: result.data.name, payload: result.data.body };
    },
  });
```

- Without a `decode`, the default decoder returns `null` on these providers, so no event ever matches.
- A `decode` receives the whole publication and returns `{ eventType, payload }`, or `null` to ignore it.
- It runs for each consumer before matching. Decode MQTT bytes to JSON inside it first.

| Function                  | Receives              | Returns                                     |
| ------------------------- | --------------------- | ------------------------------------------- |
| `useChannel` `parse`      | `publication.data`    | the handler's payload                       |
| Event `decode`            | the whole publication | `{ eventType, payload }`, or `null` to skip |
| `useChannelEvent` `parse` | the decoded payload   | that event's declared payload type          |

### Match events outside components

Read [matching outside components](references/outside-components.md) when stores, workers or services subscribe through the client instead of a hook.

## Common Mistakes

### HIGH: Treating the generic as validation

Wrong:

```tsx
import { useChannel } from "@priemskiyyy/simulcast-react";
import type { Message } from "src/realtime/MessageSchema";

type MessageArchiveProps = { save: (id: string) => void };

export const MessageArchive = ({ save }: MessageArchiveProps) => {
  useChannel<Message>("rooms:demo", (message) => save(message.id));

  return null;
};
```

Correct:

```tsx
import { useChannel } from "@priemskiyyy/simulcast-react";
import { MessageSchema } from "src/realtime/MessageSchema";

type MessageArchiveProps = { save: (id: string) => void };

export const MessageArchive = ({ save }: MessageArchiveProps) => {
  useChannel("rooms:demo", (message) => save(message.id), {
    parse: MessageSchema.parse,
  });

  return null;
};
```

The generic is a type assertion for server data, so a missing `id` reaches `save` as `undefined`. Source: docs/parsing.md.

### HIGH: Returning `null` from `parse` to skip a message

Wrong:

```ts
import { useChannel } from "@priemskiyyy/simulcast-react";
import { MessageSchema } from "src/realtime/MessageSchema";

type LatestMessageProps = { onText: (text: string) => void };

export const LatestMessage = ({ onText }: LatestMessageProps) => {
  useChannel(
    "rooms:demo",
    (message) => {
      if (message === null) {
        return;
      }

      onText(message.text);
    },
    { parse: (data: unknown) => MessageSchema.safeParse(data).data ?? null },
  );

  return null;
};
```

Correct:

```tsx
import { useChannel } from "@priemskiyyy/simulcast-react";
import { MessageSchema } from "src/realtime/MessageSchema";

type LatestMessageProps = { onText: (text: string) => void };

export const LatestMessage = ({ onText }: LatestMessageProps) => {
  useChannel("rooms:demo", (data) => {
    const result = MessageSchema.safeParse(data);

    if (!result.success) {
      return;
    }

    onText(result.data.text);
  });

  return null;
};
```

The parser's return value always reaches the handler, so returning `null` widens every payload to `Message | null` and pushes the check into each handler. Skip in the handler, or in an event `decode`. Source: docs/parsing.md#choose-a-malformed-message-policy.

### HIGH: Validating encoded data directly

Wrong:

```tsx
import { useChannel } from "@priemskiyyy/simulcast-react";
import { MessageSchema } from "src/realtime/MessageSchema";

type ServerEventsProps = { onText: (text: string) => void };

export const ServerEvents = ({ onText }: ServerEventsProps) => {
  useChannel("/events/rooms", (message) => onText(message.text), {
    parse: MessageSchema.parse,
  });

  return null;
};
```

Correct:

```tsx
import { useChannel } from "@priemskiyyy/simulcast-react";
import { parseJsonMessage } from "src/realtime/parseJsonMessage";

type ServerEventsProps = { onText: (text: string) => void };

export const ServerEvents = ({ onText }: ServerEventsProps) => {
  useChannel("/events/rooms", (message) => onText(message.text), {
    parse: parseJsonMessage,
  });

  return null;
};
```

On an SSE channel or an MQTT topic the data is a string or a byte buffer, not an object, so the schema rejects every message. `parseJsonMessage` is defined in [wire formats](references/wire-formats.md). Source: docs/parsing.md#decode-the-wire-format-first.

### HIGH: An event map without a decoder on Centrifugo or MQTT

Wrong:

```ts
import { createChannelEventHooks } from "@priemskiyyy/simulcast-react";
import type { Events } from "src/realtime/Events";

export const { useChannelEvent } = createChannelEventHooks<Events>();
```

Correct:

```ts
import { z } from "zod";
import { createChannelEventHooks } from "@priemskiyyy/simulcast-react";
import type { Events } from "src/realtime/Events";

const EnvelopeSchema = z.object({ name: z.string(), body: z.unknown() });

export const { useChannelEvent } = createChannelEventHooks<Events>({
  decode: ({ data }) => {
    const result = EnvelopeSchema.safeParse(data);

    if (!result.success) {
      return null;
    }

    return { eventType: result.data.name, payload: result.data.body };
  },
});
```

Without a `decode`, hooks match on `publication.event`, which these adapters never set. Handlers never run, and nothing reports why. Source: src/utils/internal/decodeProviderEvent.ts.

### HIGH: Expecting a parser failure to reach the channel status or an error boundary

Wrong:

```tsx
import { useChannel, useChannelStatus } from "@priemskiyyy/simulcast-react";
import { MessageSchema } from "src/realtime/MessageSchema";

export const RoomHealth = () => {
  const status = useChannelStatus("rooms:demo");

  useChannel("rooms:demo", () => {}, { parse: MessageSchema.parse });

  return <p>{status.error === null ? "Healthy" : "Invalid message"}</p>;
};
```

Correct:

```tsx
import { useState } from "react";
import { useChannel } from "@priemskiyyy/simulcast-react";
import { MessageSchema } from "src/realtime/MessageSchema";

export const RoomHealth = () => {
  const [invalidCount, setInvalidCount] = useState(0);

  useChannel("rooms:demo", (data) => {
    if (MessageSchema.safeParse(data).success) {
      return;
    }

    setInvalidCount((count) => count + 1);
  });

  return <p>{invalidCount} invalid messages</p>;
};
```

A throwing parser is reported through a microtask, not through `status.error` and not through React error boundaries. Report expected failures yourself in the handler. Source: docs/error-handling.md#where-failures-surface.

### MEDIUM: Creating the event hook inside a component

`createChannelEventHooks` belongs in a module. Inside a component it creates a new matcher on every render, and code generation needs a module export to import as its dispatcher. Source: docs/recipes.md#one-decoder-for-several-channels.

### MEDIUM: Casting `publication.data`

`publication.data as Message` hides the same gap as the generic. Parse, or use `createChannelEventMatcher` with a parser outside components ([matching outside components](references/outside-components.md)). Source: src/types/RealtimePublication.ts.

## Completion

- Search for `useChannel<` and `as ` on `data`. Every consumer of server data should have a `parse`, or validate in its handler, and no `data` should be cast. If one is missing, add a parser.
- Send a malformed test publication. It should either fail in the parser and appear in the global error handler, or be skipped by the handler's `safeParse`, as the policy intends. If it reaches the UI, add the parser or the check.
- With an event map, send one publication of each event. Each `useChannelEvent` handler should run for its event and not for others. On Centrifugo and MQTT, if nothing runs, add a `decode`.
- For named hooks generated from the map, continue with generate-event-hooks.
