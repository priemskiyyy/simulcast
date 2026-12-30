---
name: websocket-adapter
description: "Use when connecting a Simulcast application to your own
  WebSocket server, such as a Durable Object or a Hono, Bun or Node route
  that multiplexes channels over one socket, with
  @priemskiyyy/simulcast-websocket: describing the subscribe, unsubscribe and
  publication frames, passing a fresh token on every reconnect, backing off
  and stopping on authentication close codes, sending frames, and running in
  Node. Not for Centrifugo or Pusher servers (centrifugo-adapter,
  pusher-adapter)."
metadata:
  purpose: "Teach how to describe a custom multiplexed WebSocket protocol to the adapter, which then owns reconnects, resubscription and routing, and where the adapter's guarantees stop: no acknowledgements, no send queue, no replay."
  type: core
  library: "@priemskiyyy/simulcast-websocket"
  library_version: "0.4.5"
sources:
  - src/websocket.ts
  - src/types/WebSocketAdapterOptions.ts
  - src/types/WebSocketProtocol.ts
  - src/types/WebSocketConnection.ts
  - priemskiyyy/simulcast:docs/adapters.md
requires:
  - "@priemskiyyy/simulcast#realtime-client"
---

# WebSocket adapter

This skill builds on `@priemskiyyy/simulcast#realtime-client`. `@priemskiyyy/simulcast-websocket` has no SDK dependency. You describe your server's frames, and the adapter does the rest:

- It opens the socket and reconnects after a close.
- It resends every demanded `subscribe` frame on each open.
- It routes decoded publications to their channels.

## Rules

- Make `decode` total: return `null` for every frame that is not a publication, and never throw ("Keep `decode` total").
- Pass `url` as a function that reads the current token (Setup).
- Return `0` from `reconnectDelay` for authentication close codes (Setup).
- Treat `subscribed` as "the frame was sent", not as server confirmation ("Know what `subscribed` means here").
- Check the result of `native.send`; nothing is queued ("Send frames through the native handle").

## Setup

```ts
// src/realtime/protocol.ts
import type { WebSocketProtocol } from "@priemskiyyy/simulcast-websocket";

const readFrame = (data: unknown) => {
  if (typeof data !== "string") {
    return null;
  }

  try {
    const frame: unknown = JSON.parse(data);

    return typeof frame === "object" && frame !== null ? frame : null;
  } catch {
    return null;
  }
};

export const protocol = {
  subscribe: (channel) => JSON.stringify({ type: "subscribe", channel }),
  unsubscribe: (channel) => JSON.stringify({ type: "unsubscribe", channel }),
  decode: ({ data }) => {
    const frame = readFrame(data);

    if (frame === null || !("type" in frame) || frame.type !== "publish") {
      return null;
    }

    if (
      !("channel" in frame) ||
      typeof frame.channel !== "string" ||
      !("data" in frame)
    ) {
      return null;
    }

    const event =
      "event" in frame && typeof frame.event === "string"
        ? frame.event
        : undefined;

    return event === undefined
      ? { channel: frame.channel, data: frame.data }
      : { channel: frame.channel, data: frame.data, event };
  },
} satisfies WebSocketProtocol;
```

```ts
// src/realtime.ts
import { RealtimeClient } from "@priemskiyyy/simulcast";
import { websocket } from "@priemskiyyy/simulcast-websocket";
import { protocol } from "src/realtime/protocol";

const readToken = () => sessionStorage.getItem("realtime-token") ?? "";

export const realtime = new RealtimeClient({
  adapter: websocket({
    url: () =>
      `wss://example.com/realtime?token=${encodeURIComponent(readToken())}`,
    protocol,
    reconnectDelay: (attempt, event) =>
      event.code === 4001 ? 0 : Math.min(30_000, 1_000 * 2 ** attempt),
  }),
});
```

| Option                 | Meaning                                                                                                   |
| ---------------------- | --------------------------------------------------------------------------------------------------------- |
| `url`                  | a string, or a function called before every open, the first one and each reconnect                        |
| `protocol.subscribe`   | the frame to send when a channel is demanded, or `null` to send nothing                                   |
| `protocol.unsubscribe` | the frame to send when a channel is released, or `null` to send nothing                                   |
| `protocol.decode`      | turns a `MessageEvent` into `{ channel, data, event? }`, or `null` to ignore the frame                    |
| `reconnectDelay`       | milliseconds before reopening after a close, as a number or a function of the attempt and the close event |
| `webSocket`            | a WebSocket constructor; defaults to `globalThis.WebSocket`                                               |

How `reconnectDelay` behaves:

- The default is `1000`: a constant one second, with no backoff.
- A function receives `attempt` and the close event. `attempt` is `0` for the first reconnect after a successful open and grows with each failed one.
- A delay of `0` or less stops reconnecting. The close turns into `disconnected`, with every channel `unsubscribed`, until the session is replaced.

## Core Patterns

### Keep `decode` total

Use this for every protocol: `decode` must turn any frame into a publication or `null`, as in Setup.

- `decode` runs inside the socket's `message` listener with no try and catch around it. A throw, such as `JSON.parse` on a non-JSON keepalive frame, escapes as an uncaught error for that message.
- Return `null` for anything that is not a publication: control frames, errors and acknowledgements.
- Frames for channels that nothing demands are dropped after decoding.
- Returning `event` lets typed event hooks match without a `decode` of their own.

### Know what `subscribed` means here

Use this table before relying on a channel's status with this adapter.

| State                   | When                                                                                                                                                              |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| connection `connecting` | a socket is opening, the first time or after a close                                                                                                              |
| connection `connected`  | the socket fired `open`                                                                                                                                           |
| channel `subscribed`    | when demanded, if the `subscribe` frame was sent                                                                                                                  |
| channel `subscribed`    | on every `open`, for each demanded channel, whether or not a frame went out                                                                                       |
| channel `subscribing`   | demanded while the socket was not open, or while `subscribe` returned `null`; it turns `subscribed` on the next `open`. After the last close it is `unsubscribed` |
| `recovered`             | always `false`; refetch after every reconnect                                                                                                                     |

- The protocol has no acknowledgement, so a server that rejects a subscription still leaves the channel `subscribed`.
- To report a rejection, have the server close the socket with an application close code that your `reconnectDelay` recognizes.
- Alternatively, send an error frame that `decode` skips, and read it in your own code from `native.socket`, rebinding after each reconnect.

### Send frames through the native handle

Use this to publish or send any frame that is not a subscription.

```ts
// src/realtime/sendMessage.ts
import { realtime } from "src/realtime";

export const sendMessage = (channel: string, text: string) => {
  const connection = realtime.native.get();

  if (connection === null) {
    return false;
  }

  return connection.send(
    JSON.stringify({ type: "publish", channel, data: { text } }),
  );
};
```

- `realtime.native` is `{ socket, send }`.
- `send` returns `false` and drops the frame unless the socket is open. Nothing is queued, so retry after the connection reports `connected`, or surface the failure.
- `socket` is the current socket, or `null` while reconnecting, and it changes on every reconnect.
- `realtime.channel(name).native` is just the channel name.

### Run outside the browser

Use this in Node or another runtime: the adapter uses `globalThis.WebSocket` unless you pass `webSocket`.

```ts
// src/realtime/nodeAdapter.ts
import { websocket } from "@priemskiyyy/simulcast-websocket";
import { protocol } from "src/realtime/protocol";

export const adapter = websocket({
  url: "wss://example.com/realtime",
  protocol,
  webSocket: globalThis.WebSocket,
});
```

- Node 22 and later have `globalThis.WebSocket`, so they need nothing extra.
- Elsewhere, pass a constructor whose instances offer these members:
  - `readyState` and `OPEN`;
  - `send` and `close`;
  - `addEventListener`.
- Without one, connecting throws `No WebSocket implementation is available. Pass one through the adapter's webSocket option.`

## Common Mistakes

### HIGH: A `decode` that throws

Wrong:

```ts
import type { WebSocketProtocol } from "@priemskiyyy/simulcast-websocket";

export const protocol = {
  subscribe: (channel) => JSON.stringify({ type: "subscribe", channel }),
  unsubscribe: (channel) => JSON.stringify({ type: "unsubscribe", channel }),
  decode: ({ data }) => JSON.parse(data),
} satisfies WebSocketProtocol;
```

Correct:

```ts
import type { WebSocketProtocol } from "@priemskiyyy/simulcast-websocket";

const readPublication = (data: unknown) => {
  if (typeof data !== "string") {
    return null;
  }

  try {
    const frame: unknown = JSON.parse(data);

    if (
      typeof frame !== "object" ||
      frame === null ||
      !("channel" in frame) ||
      typeof frame.channel !== "string" ||
      !("data" in frame)
    ) {
      return null;
    }

    return { channel: frame.channel, data: frame.data };
  } catch {
    return null;
  }
};

export const protocol = {
  subscribe: (channel) => JSON.stringify({ type: "subscribe", channel }),
  unsubscribe: (channel) => JSON.stringify({ type: "unsubscribe", channel }),
  decode: ({ data }) => readPublication(data),
} satisfies WebSocketProtocol;
```

Every non-JSON frame throws from the socket listener, and every JSON frame is trusted as `{ channel, data }`. Source: src/websocket.ts.

### HIGH: A token baked into a static URL

Wrong:

```ts
import { websocket } from "@priemskiyyy/simulcast-websocket";
import { protocol } from "src/realtime/protocol";

export const createAdapter = (token: string) =>
  websocket({ url: `wss://example.com/realtime?token=${token}`, protocol });
```

Correct:

```ts
import { websocket } from "@priemskiyyy/simulcast-websocket";
import { protocol } from "src/realtime/protocol";

export const createAdapter = (readToken: () => string) =>
  websocket({
    url: () =>
      `wss://example.com/realtime?token=${encodeURIComponent(readToken())}`,
    protocol,
  });
```

A static URL reuses the first token on every reconnect and every new session. Reconnects fail once it expires, and an account switch keeps the old identity. Source: src/types/WebSocketAdapterOptions.ts.

### HIGH: Treating `subscribed` as server confirmation

Wrong:

```ts
import { realtime } from "src/realtime";

export const isAuthorized = (channel: string) =>
  realtime.channel(channel).status.get().state === "subscribed";
```

Correct:

```ts
import { websocket } from "@priemskiyyy/simulcast-websocket";
import { protocol } from "src/realtime/protocol";

const FORBIDDEN_CLOSE_CODE = 4003;

export const adapter = websocket({
  url: "wss://example.com/realtime",
  protocol,
  reconnectDelay: (attempt, event) =>
    event.code === FORBIDDEN_CLOSE_CODE
      ? 0
      : Math.min(30_000, 1_000 * 2 ** attempt),
});
```

The adapter reports `subscribed` once it has sent the frame, and on each open for every demanded channel without checking the send. Authorization failures arrive only as frames or closes that your code handles. Source: src/websocket.ts.

### MEDIUM: Expecting `send` to queue

`connection.send(frame)` while reconnecting returns `false`, and the frame is lost. Check the result. Source: src/types/WebSocketConnection.ts.

### MEDIUM: Retrying forever on authentication failures

The default `reconnectDelay` retries every second forever, even after the server closes with an "unauthorized" code. Return `0` for those codes, as in Setup, and replace the session after refreshing credentials. Source: src/websocket.ts.

### MEDIUM: A server that keeps subscriptions across sockets

The adapter resends a `subscribe` frame for every demanded channel on each new socket. It sends `unsubscribe` only on the socket that is open when a channel is released. Treat each connection as starting with no subscriptions, and make `subscribe` idempotent. Source: docs/adapters.md#generic-websocket.

## Completion

- Feed `decode` invalid JSON, a control frame and a frame for an unknown channel in a unit test. It should return `null` for each and never throw. If it throws, wrap the parsing as in Setup.
- Stop the server and start it again. The connection should move through `connecting` back to `connected`, and every demanded channel's `subscribe` frame should be resent. If frames are missing, check that `subscribe` returns a frame for those channels.
- Close the socket from the server with your authentication close code. The client should stop reconnecting. If it keeps retrying, return `0` from `reconnectDelay` for that code.
- Search for `native.send` and `.send(` calls. Each should handle a `false` result. If one ignores it, retry after `connected` or show the failure.
