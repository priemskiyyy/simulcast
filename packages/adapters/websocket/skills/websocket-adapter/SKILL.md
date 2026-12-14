---
name: websocket-adapter
description: "Use when connecting Simulcast to your own WebSocket server
  (a Durable Object, a Hono, Bun or Node route, anything that multiplexes
  channels over one socket) with @priemskiyyy/simulcast-websocket:
  websocket({ url, protocol, reconnectDelay, webSocket }), writing the
  subscribe, unsubscribe and decode functions, a decode that never throws,
  token URLs re-read on every reconnect, backoff and stopping on auth close
  codes, why subscribed means the frame was sent rather than acknowledged,
  sending frames through the native { socket, send } handle, and a WebSocket
  implementation for Node."
metadata:
  purpose: "Teach how to describe a custom multiplexed WebSocket protocol to the adapter, which then owns reconnects, resubscription and routing, and where the adapter's guarantees stop: no acknowledgements, no send queue, no replay."
  type: core
  library: "@priemskiyyy/simulcast-websocket"
  library_version: "0.4.0"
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

This skill builds on `@priemskiyyy/simulcast#realtime-client`. `@priemskiyyy/simulcast-websocket` has no SDK dependency: you describe your server's frames and the adapter opens the socket, reconnects after a close, resends every demanded `subscribe` frame on each open, and routes decoded publications to channels.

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

| Option                              | Meaning                                                                                                                        |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `url`                               | a string, or a function called before every open, first and reconnects                                                         |
| `protocol.subscribe`, `unsubscribe` | the frame to send for a channel, or `null` to send nothing                                                                     |
| `protocol.decode`                   | turns a `MessageEvent` into `{ channel, data, event? }`, or `null` to ignore the frame                                         |
| `reconnectDelay`                    | milliseconds before reopening after a close; a number (default `1000`) or `(attempt, closeEvent) => number`; `0` or less stops |
| `webSocket`                         | a WebSocket constructor; defaults to `globalThis.WebSocket`                                                                    |

`attempt` is `0` for the first reconnect after a successful open and grows with each failed one. The default is a constant one second with no backoff. A delay of `0` or less turns the close into `disconnected`, with every channel `unsubscribed`, until the session is replaced.

## Core Patterns

### Keep `decode` total

`decode` runs inside the socket's `message` listener with no try/catch around it. A throw, such as `JSON.parse` on a non-JSON keepalive frame, escapes as an uncaught error for that message. Return `null` for anything that is not a publication: control frames, errors, acknowledgements. Frames for channels nothing demands are dropped after decoding. Returning `event` lets typed event hooks match without a `decode` of their own.

### Know what `subscribed` means here

| State                   | When                                                                                                                          |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| connection `connecting` | a socket is opening, first time or after a close                                                                              |
| connection `connected`  | the socket fired `open`                                                                                                       |
| channel `subscribed`    | when demanded, if the `subscribe` frame was sent; on every `open`, for each demanded channel, whether or not a frame went out |
| channel `subscribing`   | demanded while the socket was not open, or while `subscribe` returned `null`; it turns `subscribed` on the next `open`        |
| `recovered`             | always `false`; refetch after every reconnect                                                                                 |

There is no acknowledgement in the protocol, so a server that rejects a subscription still leaves the channel `subscribed`. Have the server close the socket with an application close code that your `reconnectDelay` recognizes, or send an error frame that `decode` skips and your own code reads from `native.socket`, rebinding after each reconnect.

### Send frames and watch control messages through the native handle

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

`realtime.native` is `{ socket, send }`. `send` returns `false` and drops the frame unless the socket is open; nothing is queued, so retry after the connection reports `connected` or surface the failure. `socket` is the current socket or `null` while reconnecting, and changes on every reconnect. `realtime.channel(name).native` is just the channel name.

### Run outside the browser

The adapter uses `globalThis.WebSocket` unless you pass `webSocket`, so Node 22 and later need nothing extra. Elsewhere, pass a constructor whose instances offer `readyState`, `OPEN`, `send`, `close` and `addEventListener`. Without one, connecting throws `No WebSocket implementation is available. Pass one through the adapter's webSocket option.`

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

Every non-JSON frame throws from the socket listener, and every JSON frame is trusted as `{ channel, data }`. Parse defensively and return `null`, as in Setup. Source: src/websocket.ts.

### HIGH: A token baked into a static URL

`` url: `wss://example.com/realtime?token=${token}` `` reuses the first token on every reconnect and every new session, so reconnects fail once it expires and an account switch keeps the old identity. Pass a function that reads the current token. Source: src/types/WebSocketAdapterOptions.ts.

### HIGH: Treating `subscribed` as server confirmation

The adapter reports `subscribed` once it has sent the frame, and on each open for every demanded channel without checking the send. Authorization failures arrive only as frames or closes your code handles. Source: src/websocket.ts.

### MEDIUM: Expecting `send` to queue

`connection.send(frame)` while reconnecting returns `false` and the frame is lost. Check the result. Source: src/types/WebSocketConnection.ts.

### MEDIUM: Retrying forever on authentication failures

The default `reconnectDelay` retries every second forever, even after the server closes with an "unauthorized" code. Return `0` for those codes, as in Setup, and replace the session after refreshing credentials. Source: src/websocket.ts.

### MEDIUM: A server that keeps subscriptions across sockets

The adapter resends a `subscribe` frame for every demanded channel on each new socket and sends `unsubscribe` only on the socket that is open when a channel is released. Treat each connection as starting with no subscriptions, and make `subscribe` idempotent. Source: docs/adapters.md#generic-websocket.

## Completion

- `decode` returns `null` for every frame that is not a publication and never throws; a test feeds it invalid JSON.
- Killing the server and restarting it moves the connection through `connecting` back to `connected`, with every demanded channel's `subscribe` frame resent.
- Authentication close codes stop reconnecting.
- Code that sends through `native.send` handles a `false` result.
