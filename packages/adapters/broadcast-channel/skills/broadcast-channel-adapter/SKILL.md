---
name: broadcast-channel-adapter
description: "Use when syncing state between tabs, windows, iframes or
  workers of one origin with Simulcast and no server, or running a realtime
  demo or test without a provider, using
  @priemskiyyy/simulcast-broadcast-channel: choosing a channel prefix,
  posting messages that every tab receives, the sender included, routing
  several message types, and knowing which payloads survive the trip. Not
  for messages between devices or origins (centrifugo-adapter,
  websocket-adapter)."
metadata:
  purpose: "Teach the BroadcastChannel adapter's mapping and the posting rules that decide which tabs and objects receive a message, so cross-tab sync works without a server and without silent misses."
  type: core
  library: "@priemskiyyy/simulcast-broadcast-channel"
  library_version: "0.4.1"
sources:
  - src/broadcastChannel.ts
  - src/types/BroadcastChannelAdapterOptions.ts
  - priemskiyyy/simulcast:docs/adapters.md
requires:
  - "@priemskiyyy/simulcast#realtime-client"
---

# BroadcastChannel adapter

This skill builds on `@priemskiyyy/simulcast#realtime-client`. `@priemskiyyy/simulcast-broadcast-channel` has no dependencies and uses the platform `BroadcastChannel`. It carries same-origin messages between tabs, windows, iframes and workers in one browser profile, and between worker threads in Node.

## Rules

- Build every posting channel name from the adapter's prefix constant (Setup).
- Post from a separate `BroadcastChannel` object, never through Simulcast's own object ("Post from a separate object with the same prefix").
- Send plain, cloneable data, and parse or type it at the consumer ("Know what a publication carries").
- Give an event map a `decode`, because publications have no event name ("Route several message types").

## Setup

```ts
// src/realtime.ts
import { RealtimeClient } from "@priemskiyyy/simulcast";
import { broadcastChannel } from "@priemskiyyy/simulcast-broadcast-channel";

export const CHANNEL_PREFIX = "app:";

export const realtime = new RealtimeClient({
  adapter: broadcastChannel({ prefix: CHANNEL_PREFIX }),
});
```

- Each demanded Simulcast channel `name` opens `new BroadcastChannel(prefix + name)`. `prefix` defaults to `""`.
- There is no connection. The connection reports `connected` at once, and `realtime.native` is `null`.
- Every channel reports `subscribed` as soon as it is demanded.

## Core Patterns

### Post from a separate object with the same prefix

Use this to publish a change that every tab, the sender included, should receive.

```ts
// src/realtime/publishCartChange.ts
import { CHANNEL_PREFIX } from "src/realtime";

const cart = new BroadcastChannel(`${CHANNEL_PREFIX}cart`);

export const publishCartChange = (itemCount: number) => {
  cart.postMessage({ type: "cart.changed", itemCount });
};
```

- A `BroadcastChannel` object never receives messages it posted itself. Every other open object with the same name does, in this tab and in others.
- Posting from a separate object, as above, therefore reaches Simulcast consumers in every tab, including the sender's.
- Posting through Simulcast's own object reaches every tab except the sender.
- Keep the posting object open for the page's lifetime, or close it when the feature unmounts.

### Know what a publication carries

Use this table when parsing or typing what arrives.

| Simulcast value      | From BroadcastChannel                                           |
| -------------------- | --------------------------------------------------------------- |
| `publication.data`   | `MessageEvent.data`, a structured clone of what was posted      |
| `publication.native` | the `MessageEvent`                                              |
| `publication.event`  | never set                                                       |
| `status.error`       | a `messageerror` event, when a message cannot be deserialized   |
| `status.recovered`   | always `false`; messages posted while a tab was closed are gone |
| channel `native`     | the `BroadcastChannel` Simulcast opened                         |

- Structured clone keeps plain data, `Date`, `Map`, `Set` and typed arrays.
- Class instances arrive as plain objects.
- Posting a function throws `DataCloneError` at `postMessage`.
- Parse on receipt like any other source, or declare the type with `useChannel<T>` when every sender is your own code (typed-events).

### Route several message types

Use this when one channel carries more than one kind of message.

```ts
// src/realtime/useCartEvent.ts
import { createChannelEventHooks } from "@priemskiyyy/simulcast-react";

type Events = {
  "cart.changed": {
    channel: "cart";
    payload: { type: "cart.changed"; itemCount: number };
  };
};

export const { useChannelEvent: useCartEvent } =
  createChannelEventHooks<Events>({
    decode: ({ data }) =>
      typeof data === "object" &&
      data !== null &&
      "type" in data &&
      typeof data.type === "string"
        ? { eventType: data.type, payload: data }
        : null,
  });
```

- Publications have no event name, so an event map needs a `decode` that reads the type from the message.

## Common Mistakes

### HIGH: Expecting the posting tab to see a message posted through Simulcast's object

Wrong:

```ts
import { realtime } from "src/realtime";

export const publishCartChange = (itemCount: number) => {
  realtime
    .channel("cart")
    .native.get()
    ?.postMessage({ type: "cart.changed", itemCount });
};
```

Correct:

```ts
import { CHANNEL_PREFIX } from "src/realtime";

const cart = new BroadcastChannel(`${CHANNEL_PREFIX}cart`);

export const publishCartChange = (itemCount: number) => {
  cart.postMessage({ type: "cart.changed", itemCount });
};
```

Other tabs update, but this tab's consumers never receive the message, because it was posted by the same object they listen on. It also does nothing while no consumer demands `cart`, since the native object is then `null`. Source: src/broadcastChannel.ts.

### HIGH: Posting without the prefix

Wrong:

```ts
const cart = new BroadcastChannel("cart");

export const publishCartChange = (itemCount: number) => {
  cart.postMessage({ type: "cart.changed", itemCount });
};
```

Correct:

```ts
import { CHANNEL_PREFIX } from "src/realtime";

const cart = new BroadcastChannel(`${CHANNEL_PREFIX}cart`);

export const publishCartChange = (itemCount: number) => {
  cart.postMessage({ type: "cart.changed", itemCount });
};
```

An adapter with `prefix: "app:"` listens on `app:cart`, so a message posted on `cart` never meets it. Source: src/broadcastChannel.ts.

### MEDIUM: Using it as a transport between devices or origins

BroadcastChannel stays inside one browser profile and one origin. Other devices, other browsers, private windows and other origins never receive anything. Use a server-backed adapter for those. Source: docs/adapters.md#broadcastchannel.

### MEDIUM: An event map without a decoder

`createChannelEventHooks<Events>()` with no `decode` never matches, because these publications have no `event`. Add a `decode` as in "Route several message types". Source: src/broadcastChannel.ts.

## Completion

- Search for `new BroadcastChannel(` in posting code. Each name should be built from the adapter's prefix constant, and no code should post through `channel(name).native`. If one does, post from a separate object as in "Post from a separate object with the same prefix".
- Open two tabs and change the state in either one. Both tabs, the sender included, should update, and devtools should show the channel `subscribed`. If the sender does not update, it is posting through Simulcast's object.
- Post each payload type once in a test. Each should arrive as plain, cloneable data that the consumer parses or types. If `postMessage` throws `DataCloneError`, remove functions from the payload.
