---
name: broadcast-channel-adapter
description: "Use when syncing state between tabs, windows, iframes or
  workers of one origin with Simulcast and no server, or running a realtime
  demo or test without a provider: broadcastChannel({ prefix }) from
  @priemskiyyy/simulcast-broadcast-channel, posting messages with the same
  prefix, why the posting BroadcastChannel object does not receive its own
  message while another object in the same tab does, structured-clone
  payloads and messageerror, event envelopes, and the limits of a
  same-origin, same-browser transport."
metadata:
  purpose: "Teach the BroadcastChannel adapter's mapping and the posting rules that decide which tabs and objects receive a message, so cross-tab sync works without a server and without silent misses."
  type: core
  library: "@priemskiyyy/simulcast-broadcast-channel"
  library_version: "0.4.0"
sources:
  - src/broadcastChannel.ts
  - src/types/BroadcastChannelAdapterOptions.ts
  - priemskiyyy/simulcast:docs/adapters.md
requires:
  - "@priemskiyyy/simulcast#realtime-client"
---

# BroadcastChannel adapter

This skill builds on `@priemskiyyy/simulcast#realtime-client`. `@priemskiyyy/simulcast-broadcast-channel` has no dependencies and uses the platform `BroadcastChannel`: same-origin messaging between tabs, windows, iframes and workers in one browser profile, and between worker threads in Node.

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

Each demanded Simulcast channel `name` opens `new BroadcastChannel(prefix + name)`; `prefix` defaults to `""`. There is no connection: the connection reports `connected` at once, `realtime.native` is `null`, and every channel reports `subscribed` as soon as it is demanded.

## Core Patterns

### Post with the same prefix, from a separate object

```ts
// src/realtime/publishCartChange.ts
import { CHANNEL_PREFIX } from "src/realtime";

const cart = new BroadcastChannel(`${CHANNEL_PREFIX}cart`);

export const publishCartChange = (itemCount: number) => {
  cart.postMessage({ type: "cart.changed", itemCount });
};
```

A `BroadcastChannel` object never receives messages it posted itself, but every other open object with the same name does, in this tab and in others. Posting from a separate object, as above, therefore reaches Simulcast consumers in every tab, including the sender's. Posting through Simulcast's own object, `realtime.channel("cart").native.get()?.postMessage(...)`, reaches every tab except the sender. Keep the posting object open for the page's lifetime, or close it when the feature unmounts.

### Read what publications carry

| Simulcast value      | From BroadcastChannel                                           |
| -------------------- | --------------------------------------------------------------- |
| `publication.data`   | `MessageEvent.data`, a structured clone of what was posted      |
| `publication.native` | the `MessageEvent`                                              |
| `publication.event`  | never set                                                       |
| `status.error`       | a `messageerror` event, when a message cannot be deserialized   |
| `status.recovered`   | always `false`; messages posted while a tab was closed are gone |
| channel `native`     | the `BroadcastChannel` Simulcast opened                         |

Structured clone keeps plain data, `Date`, `Map`, `Set` and typed arrays; class instances arrive as plain objects, and posting a function throws `DataCloneError` at `postMessage`. Parse on receipt like any other source, or declare the type with `useChannel<T>` when every sender is your own code (typed-events).

### Route several message types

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

Publications have no event name, so an event map needs a `decode` that reads the type from the message.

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

Other tabs update, but this tab's consumers never receive the message, because it was posted by the same object they listen on. It also does nothing while no consumer demands `cart`, since the native object is then `null`. Post from a separate `BroadcastChannel`, as in "Post with the same prefix". Source: src/broadcastChannel.ts.

### HIGH: Posting without the prefix

`new BroadcastChannel("cart")` and an adapter with `prefix: "app:"` (which listens on `app:cart`) never meet. Build the posting name from the same prefix constant. Source: src/broadcastChannel.ts.

### MEDIUM: Using it as a transport between devices or origins

BroadcastChannel stays inside one browser profile and one origin; other devices, browsers, private windows and other origins never receive anything. Use a server-backed adapter for those. Source: docs/adapters.md#broadcastchannel.

### MEDIUM: An event map without a decoder

`createChannelEventHooks<Events>()` with no `decode` never matches, because these publications have no `event`. Source: src/broadcastChannel.ts.

## Completion

- Posting code builds names from the adapter's prefix and posts from its own `BroadcastChannel`.
- With two tabs open, a change in either tab reaches both, including the sender, and devtools shows the channel `subscribed`.
- Payloads are plain, cloneable data, parsed or typed at the consumer.
