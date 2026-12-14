---
name: typed-events
description: "Use when typing or validating Simulcast realtime payloads:
  the parse option of useChannel with Zod, Valibot, ArkType or a hand-written
  parser, why the useChannel<T> generic does not validate, decoding JSON text
  from SSE or WebSocket and MQTT byte payloads, skipping malformed messages, an
  event map of channel and payload types, createChannelEventHooks and
  useChannelEvent, event decoders for providers without event names such as
  Centrifugo and MQTT, and createChannelEventMatcher outside components. For
  generating named hooks from the map, use generate-event-hooks."
metadata:
  purpose: "Teach how to turn untyped publication data into checked, typed payloads at the channel boundary, and how to route several event types on one channel through an event map, so handlers never trust a generic or cast."
  type: core
  library: "@priemskiyyy/simulcast"
  library_version: "0.4.0"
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

Read realtime-client first. `publication.data` is `unknown` on purpose: the server decides what arrives. Parse it at the channel boundary, where its type comes from the parser. The examples use React; `@priemskiyyy/simulcast-vue`, `-solid` and `-svelte` take the same `parse` option and export the same `createChannelEventHooks`, and their channel argument also accepts a ref, accessor or getter.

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

`parse` runs on every publication this consumer receives, before the handler, and its return type becomes the handler's payload type. The handler's second argument is still the raw publication: unparsed `data`, `event` and `native`.

## Core Patterns

### Pick a synchronous parser that throws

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

Pass parsers by reference. With an inline `parse: (raw) => ...` and an unannotated handler, TypeScript cannot infer the payload and falls back to `unknown`; annotate the parser's parameter or the handler's if you must write it inline. ArkType's `Schema(data)` returns an error object instead of throwing, which Simulcast would hand to your handler; use `assert`.

### Declare a wire type only when you cannot validate

`useChannel<Message>(channel, handler)` types the handler and checks nothing at runtime. Use it for trusted, same-origin sources such as BroadcastChannel between your own tabs. When you pass both a generic and a parser, their types must agree.

### Decode the wire format before validating

```ts
// src/realtime/parseJsonMessage.ts
import { MessageSchema } from "src/realtime/MessageSchema";

export const parseJsonMessage = (data: unknown) => {
  if (typeof data !== "string") {
    throw new Error("Expected a JSON text message");
  }

  const payload: unknown = JSON.parse(data);

  return MessageSchema.parse(payload);
};
```

```ts
// src/realtime/parseMqttMessage.ts
import { MessageSchema } from "src/realtime/MessageSchema";

const decoder = new TextDecoder("utf-8", { fatal: true });

export const parseMqttMessage = (data: unknown) => {
  if (!(data instanceof Uint8Array)) {
    throw new Error("Expected an MQTT byte payload");
  }

  const payload: unknown = JSON.parse(decoder.decode(data));

  return MessageSchema.parse(payload);
};
```

| Adapter                          | `publication.data`                        |
| -------------------------------- | ----------------------------------------- |
| SSE                              | the event's text                          |
| MQTT                             | the payload `Buffer` (a `Uint8Array`)     |
| WebSocket                        | whatever your protocol's `decode` returns |
| PartyKit, BroadcastChannel       | the raw `MessageEvent.data`               |
| Centrifugo, Pusher, Ably, others | the SDK's decoded payload                 |

### Choose what happens to a malformed message

A throwing parser isolates the failure from other consumers and rethrows it in a microtask: the global `error` handler in a browser, an uncaught exception in Node. It is not a channel error and React error boundaries do not see it. When malformed messages are expected, validate in the handler and return:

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

`safeParse` does not catch an earlier `JSON.parse` or `TextDecoder` failure; handle those at the decoding step if the policy is to skip.

### Route several event types with an event map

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

Each entry names the channels it can arrive on and its payload; `useChannelEvent("billing", "message.created", ...)` does not compile. Create the hook once in a module, not in a component; code generation imports it from there. Every `useChannelEvent` call goes through `useChannel`, so listeners for different events on one channel share one native subscription. A `parse` passed to `useChannelEvent` runs only for matching events and must return that event's payload type.

Without a `decode`, the event name is `publication.event`. Pusher, Ably, Supabase, Socket.IO and Phoenix set it, and so do SSE named events and a WebSocket `decode` that returns `event`.

### Decode an envelope when the provider has no event names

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

Centrifugo and MQTT publications carry no event name, so the default decoder returns `null` and no event ever matches. A `decode` receives the whole publication and returns `{ eventType, payload }`, or `null` to ignore it. It runs for each consumer before matching; decode MQTT bytes to JSON inside it first.

| Function                  | Receives              | Returns                                    |
| ------------------------- | --------------------- | ------------------------------------------ |
| `useChannel` `parse`      | `publication.data`    | the handler's payload                      |
| Event `decode`            | the whole publication | `{ eventType, payload }` or `null` to skip |
| `useChannelEvent` `parse` | the decoded payload   | that event's declared payload type         |

### Match events outside components

```ts
// src/realtime/watchMessages.ts
import { createChannelEventMatcher } from "@priemskiyyy/simulcast";
import { realtime } from "src/realtime";
import type { Events } from "src/realtime/Events";
import { MessageSchema } from "src/realtime/MessageSchema";

const match = createChannelEventMatcher<Events>();

export const watchMessages = (
  roomId: string,
  onMessage: (text: string) => void,
) =>
  realtime.channel(`rooms:${roomId}`).subscribe((publication) => {
    const event = match(publication, "message.created", MessageSchema.parse);

    if (event === null) {
      return;
    }

    onMessage(event.payload.text);
  });
```

`createChannelEventMatcher(configuration)` is what every binding's hook is built on: it decodes with the same `decode` option, compares the event name and parses only matches. Use it in stores, workers and services that subscribe through the client.

## Common Mistakes

### HIGH: Treating the generic as validation

Wrong: `useChannel<Message>("rooms:demo", (message) => save(message.id))` for server data. The generic is a type assertion; a missing `id` reaches `save` as `undefined`. Pass `parse: MessageSchema.parse`. Source: docs/parsing.md.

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

Correct: skip in the handler with `safeParse`, as in "Choose what happens to a malformed message", or skip in an event `decode`. The parser's return value always reaches the handler, so this widens every payload to `Message | null` and pushes the check into each handler. Source: docs/parsing.md#choose-a-malformed-message-policy.

### HIGH: Validating encoded data directly

`{ parse: MessageSchema.parse }` on an SSE channel or an MQTT topic rejects every message: the data is a string or a byte buffer, not an object. Decode first, as in "Decode the wire format before validating". Source: docs/parsing.md#decode-the-wire-format-first.

### HIGH: An event map without a decoder on Centrifugo or MQTT

`createChannelEventHooks<Events>()` with no `decode` matches on `publication.event`, which these adapters never set, so handlers never run and nothing reports why. Add a `decode` that reads your envelope. Source: src/utils/internal/decodeProviderEvent.ts.

### HIGH: Expecting a parser failure to reach the channel status or an error boundary

A throwing parser is reported through a microtask, not through `status.error` and not through React error boundaries. Report expected failures yourself in the handler. Source: docs/error-handling.md#where-failures-surface.

### MEDIUM: Creating the event hook inside a component

`createChannelEventHooks` belongs in a module. Inside a component it creates a new matcher on every render, and code generation needs a module export to import as its dispatcher. Source: docs/recipes.md#one-decoder-for-several-channels.

### MEDIUM: Casting `publication.data`

`publication.data as Message` hides the same gap as the generic. Parse, or use `createChannelEventMatcher` with a parser outside components. Source: src/types/RealtimePublication.ts.

## Completion

- Every consumer of server data has a `parse` (or validates in its handler); no `as` casts on `data`.
- A malformed test publication either fails in the parser and appears in the global error handler, or is skipped by the handler's `safeParse`, as the policy intends.
- With an event map, each `useChannelEvent` handler runs for its event and not for others; on Centrifugo and MQTT that requires a `decode`.
- For named hooks generated from the map, continue with generate-event-hooks.
