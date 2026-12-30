---
name: centrifugo-adapter
description: "Use when connecting a Simulcast application to Centrifugo with
  @priemskiyyy/simulcast-centrifugo and centrifuge-js: passing the endpoint
  and client options, refreshing connection and private-channel tokens,
  routing typed events when publications carry no event name, getting
  reconnects that need no refetch through recovery, and enabling join, leave
  and presence. Not for reading presence in components
  (presence-and-native-apis)."
metadata:
  purpose: "Teach the Centrifugo adapter's mapping: which centrifuge-js options it passes through, how tokens refresh, what publications and statuses carry, and which Centrifugo features stay on the native client."
  type: core
  library: "@priemskiyyy/simulcast-centrifugo"
  library_version: "0.4.5"
sources:
  - src/centrifugo.ts
  - src/types/CentrifugoAdapterOptions.ts
  - src/utils/constants/connectionStates.ts
  - src/utils/constants/subscriptionStates.ts
  - priemskiyyy/simulcast:docs/adapters.md
  - priemskiyyy/simulcast:docs/error-handling.md
requires:
  - "@priemskiyyy/simulcast#realtime-client"
---

# Centrifugo adapter

This skill builds on `@priemskiyyy/simulcast#realtime-client`. Install `@priemskiyyy/simulcast-centrifugo` together with `centrifuge` 5.7.2 or later, below 6. `centrifuge` is the adapter's peer dependency.

## Rules

- Fetch connection and subscription tokens in `getToken` callbacks; never pass a static `token` (Setup).
- Give every event map on Centrifugo a `decode`, because publications carry no event name ("Decode event names for typed event hooks").
- Refetch after a resubscription unless `recovered` is `true`, and enable recovery on the server to get `true` ("Enable recovery, join and leave, and presence").
- Reach the `Centrifuge` client and its `Subscription` through Simulcast. Never call `newSubscription`, `connect` or `disconnect` on them (Common Mistakes).

## Setup

```ts
// src/realtime.ts
import { z } from "zod";
import { RealtimeClient } from "@priemskiyyy/simulcast";
import { centrifugo } from "@priemskiyyy/simulcast-centrifugo";

const TokenResponseSchema = z.object({ token: z.string() });

const fetchToken = async (path: string, body: object) => {
  const response = await fetch(path, {
    method: "POST",
    body: JSON.stringify(body),
  });
  const { token } = TokenResponseSchema.parse(await response.json());

  return token;
};

export const realtime = new RealtimeClient({
  adapter: centrifugo({
    transport: "wss://example.com/connection/websocket",
    options: { getToken: () => fetchToken("/realtime/connection-token", {}) },
    getSubscriptionOptions: (channel) => ({
      getToken: () => fetchToken("/realtime/subscription-token", { channel }),
    }),
  }),
});
```

| Option                   | Goes to                                                                | Called                                     |
| ------------------------ | ---------------------------------------------------------------------- | ------------------------------------------ |
| `transport`              | `new Centrifuge(transport, options)`, as an endpoint or transport list | once per session                           |
| `options`                | the same constructor, unchanged                                        | once per session                           |
| `getSubscriptionOptions` | `client.newSubscription(channel, options)`                             | each time the adapter subscribes a channel |

Every session builds a new `Centrifuge` from these values, so they must not hold per-user state. Read credentials inside the callbacks.

How centrifuge-js uses `getToken`:

- It calls `getToken` when it has no token, which is the first connect of each session.
- It calls `getToken` again when the server reports that the token expired.
- It reuses the cached token on ordinary reconnects.
- Subscription tokens follow the same rules through `getSubscriptionOptions`.

To switch accounts, replace the session with a new `session.id` or another `connect()` call. The new session asks `getToken` again.

What Simulcast receives from Centrifugo:

| Simulcast value               | From Centrifugo                                                                         |
| ----------------------------- | --------------------------------------------------------------------------------------- |
| `publication.data`            | `PublicationContext.data`, already decoded                                              |
| `publication.native`          | the `PublicationContext`, with its channel, offset, info and tags                       |
| `publication.event`           | never set                                                                               |
| connection and channel states | Centrifugo's own states, one to one; `connecting` and `subscribing` cover its retries   |
| channel `unsubscribed`        | the server ended it, or it ended the connection for good, which is then `disconnected`  |
| `status.recovered`            | `true` only when the `subscribed` event has both `wasRecovering` and `recovered` `true` |
| `status.error`                | the subscription's `error` event                                                        |

Connection errors go to `realtime.diagnostics.events`, not to a channel status.

## Core Patterns

### Decode event names for typed event hooks

Use this whenever an event map routes Centrifugo publications.

```ts
// src/realtime/useRoomEvent.ts
import { createChannelEventHooks } from "@priemskiyyy/simulcast-react";

type Events = {
  "message.created": { channel: `rooms:${string}`; payload: { text: string } };
};

const isEnvelope = (
  data: unknown,
): data is { type: string; payload: unknown } =>
  typeof data === "object" &&
  data !== null &&
  "type" in data &&
  typeof data.type === "string" &&
  "payload" in data;

export const { useChannelEvent: useRoomEvent } =
  createChannelEventHooks<Events>({
    decode: ({ data }) =>
      isEnvelope(data) ? { eventType: data.type, payload: data.payload } : null,
  });
```

- Without `decode`, typed event hooks match on `publication.event`. This adapter never sets it, so no handler runs.
- Publish an envelope from your backend and decode it once (typed-events).

### Enable recovery, join and leave, and presence

Use this when a channel should skip refetches after reconnects, or report who joins and leaves.

```ts
// src/realtime/recoverableOptions.ts
import type { SubscriptionOptions } from "centrifuge";

export const getSubscriptionOptions = (channel: string): SubscriptionOptions =>
  channel.startsWith("rooms:") ? { recoverable: true, joinLeave: true } : {};
```

- `recovered: true` needs a namespace that keeps history with recovery enabled on the server. Alternatively, `getSubscriptionOptions` returns `recoverable: true` where the server allows client-requested recovery. Otherwise every resubscription reports `recovered: false` and the application refetches.
- Join and leave events need `joinLeave` enabled in the same two ways. `presence()` needs presence enabled for the namespace.
- Use them through the native subscription (presence-and-native-apis). `realtime.channel(name).native` is the channel's `Subscription`.
- `realtime.native` is the session's `Centrifuge`. It offers `publish` and `rpc`. It also offers `history`, `presence` and `presenceStats`.

## Common Mistakes

### HIGH: A static connection token

Wrong:

```ts
import { RealtimeClient } from "@priemskiyyy/simulcast";
import { centrifugo } from "@priemskiyyy/simulcast-centrifugo";

export const createRealtime = (token: string) =>
  new RealtimeClient({
    adapter: centrifugo({
      transport: "wss://example.com/connection/websocket",
      options: { token },
    }),
  });
```

Correct:

```ts
import { RealtimeClient } from "@priemskiyyy/simulcast";
import { centrifugo } from "@priemskiyyy/simulcast-centrifugo";

export const createRealtime = (getToken: () => Promise<string>) =>
  new RealtimeClient({
    adapter: centrifugo({
      transport: "wss://example.com/connection/websocket",
      options: { getToken },
    }),
  });
```

The static token is never refreshed, so the connection fails once it expires with "token expired but no getToken function set". Every session of that client also reuses the first user's token. Source: docs/sessions.md#credentials.

### HIGH: Event hooks without a decoder

Wrong:

```ts
import { createChannelEventHooks } from "@priemskiyyy/simulcast-react";

type Events = {
  "message.created": { channel: `rooms:${string}`; payload: { text: string } };
};

export const { useChannelEvent } = createChannelEventHooks<Events>();
```

Correct:

```ts
import { createChannelEventHooks } from "@priemskiyyy/simulcast-react";

type Events = {
  "message.created": { channel: `rooms:${string}`; payload: { text: string } };
};

export const { useChannelEvent } = createChannelEventHooks<Events>({
  decode: ({ data }) =>
    typeof data === "object" &&
    data !== null &&
    "type" in data &&
    typeof data.type === "string" &&
    "payload" in data
      ? { eventType: data.type, payload: data.payload }
      : null,
});
```

Without `decode`, no Centrifugo publication ever matches an event, and nothing reports why. Source: src/centrifugo.ts.

### HIGH: Creating subscriptions on the native client

Wrong:

```ts
import { realtime } from "src/realtime";

export const openRoom = () => realtime.native.get()?.newSubscription("rooms:1");
```

Correct:

```ts
import { realtime } from "src/realtime";

export const readRoomSubscription = () =>
  realtime.channel("rooms:1").native.get();
```

`newSubscription` throws `Subscription to the channel rooms:1 already exists` while Simulcast holds that channel. If your subscription came first, Simulcast's own subscribe throws instead; in components, read it with `useNativeChannel`. Source: src/centrifugo.ts.

### HIGH: Calling `connect()` or `disconnect()` on the native client

Wrong:

```ts
import { realtime } from "src/realtime";

export const pause = () => {
  realtime.native.get()?.disconnect();
};
```

Correct:

```ts
import { realtime } from "src/realtime";

export const disconnect = realtime.connect();
```

`disconnect()` closes the socket behind Simulcast's back: the session stays active, its channels stop delivering, and centrifuge-js does not reconnect on its own. Control the connection through `RealtimeProvider`'s `session` prop or the cleanup that `connect()` returned. Source: docs/sessions.md.

### MEDIUM: Expecting `recovered: true` without server history

Without history and recovery on the server, Centrifugo never recovers, so `recovered` stays `false` after every reconnect. That is correct behavior: refetch, or enable recovery for the namespace. Source: docs/error-handling.md#recovering-missed-publications.

## Completion

- Search the code for `token:` in the adapter options. Only `getToken` callbacks should fetch the current user's tokens, including the subscription `getToken` for private channels. If a static `token` remains, replace it with a callback.
- Send a test publication on a Centrifugo channel with an event map. Its `useChannelEvent` handler should run. If it does not, add a `decode` for your envelope.
- Force a reconnect, for example by restarting Centrifugo. Channels should return to `subscribed`, and `recovered` should match the namespace's recovery setting. If `recovered` stays `false` where you expected `true`, check history and recovery on the server.
- Search for calls on `realtime.native` that create subscriptions or control the connection, such as `newSubscription`. None should remain. If one does, read the subscription through `channel(name).native` and control the session through Simulcast.
