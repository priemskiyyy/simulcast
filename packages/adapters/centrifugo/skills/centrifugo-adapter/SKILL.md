---
name: centrifugo-adapter
description: "Use when connecting Simulcast to Centrifugo with
  @priemskiyyy/simulcast-centrifugo and centrifuge-js: centrifugo({ transport,
  options, getSubscriptionOptions }), connection tokens with getToken,
  subscription tokens for private channels, publications without event
  names and the decode an event map needs, recovery and the recovered flag,
  joinLeave and presence, the native Centrifuge client and Subscription, and
  leaving connect, disconnect and newSubscription to the adapter."
metadata:
  purpose: "Teach the Centrifugo adapter's mapping: which centrifuge-js options it passes through, how tokens refresh, what publications and statuses carry, and which Centrifugo features stay on the native client."
  type: core
  library: "@priemskiyyy/simulcast-centrifugo"
  library_version: "0.4.0"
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

This skill builds on `@priemskiyyy/simulcast#realtime-client`. Install `@priemskiyyy/simulcast-centrifugo` with `centrifuge` 5.7.2 or later (below 6), its peer dependency.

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

| Option                   | Goes to                                                             | Called                                     |
| ------------------------ | ------------------------------------------------------------------- | ------------------------------------------ |
| `transport`              | `new Centrifuge(transport, options)`: an endpoint or transport list | once per session                           |
| `options`                | the same constructor, unchanged                                     | once per session                           |
| `getSubscriptionOptions` | `client.newSubscription(channel, options)`                          | each time the adapter subscribes a channel |

Every session builds a new `Centrifuge` from these values, so they must not hold per-user state; read credentials inside the callbacks.

## Core Patterns

### Let centrifuge-js refresh tokens

centrifuge-js calls `getToken` when it has no token (the first connect of each session) and when the server reports the token expired. It reuses the cached token on ordinary reconnects. A static `token` option is never refreshed: when it expires, the connection fails with "token expired but no getToken function set". Subscription tokens follow the same rule through `getSubscriptionOptions`. Switch accounts by replacing the session (`session.id`, or `connect()` again); the new session asks `getToken` again.

### Read what publications and statuses carry

| Simulcast value               | From Centrifugo                                                                       |
| ----------------------------- | ------------------------------------------------------------------------------------- |
| `publication.data`            | `PublicationContext.data`, already decoded                                            |
| `publication.native`          | the `PublicationContext`: `channel`, `offset`, `info`, `tags`                         |
| `publication.event`           | never set                                                                             |
| connection and channel states | Centrifugo's own states, one to one; `connecting` and `subscribing` cover its retries |
| `status.recovered`            | `wasRecovering && recovered` from the `subscribed` event                              |
| `status.error`                | the subscription's `error` event                                                      |

Connection errors go to diagnostics (`realtime.diagnostics.events`), not to a channel status.

### Give event maps a decoder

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

Without `decode`, typed event hooks match on `publication.event`, which this adapter never sets, so no handler runs. Publish an envelope from your backend and decode it once (typed-events).

### Get recovery, join/leave and presence from the server

`recovered: true` requires a namespace that keeps history with recovery enabled on the server, or `getSubscriptionOptions` returning `recoverable: true` where the server allows client-requested recovery. Otherwise every resubscription reports `recovered: false` and the application refetches. Join and leave events need `joinLeave` enabled the same way, and `presence()` needs presence enabled for the namespace. Use them through the native subscription (presence-and-native-apis):

```ts
// src/realtime/recoverableOptions.ts
import type { SubscriptionOptions } from "centrifuge";

export const getSubscriptionOptions = (channel: string): SubscriptionOptions =>
  channel.startsWith("rooms:") ? { recoverable: true, joinLeave: true } : {};
```

`realtime.native` is the session's `Centrifuge` (`publish`, `rpc`, `history`, `presence`, `presenceStats`), and `realtime.channel(name).native` its `Subscription`.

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

The token is never refreshed, so the connection fails once it expires, and every session of this client reuses the first user's token. Pass `getToken` that fetches the current user's token, as in Setup. Source: docs/sessions.md#credentials.

### HIGH: Event hooks without a decoder

`createChannelEventHooks<Events>()` with no `decode` never matches a Centrifugo publication. Add the envelope decoder above. Source: src/centrifugo.ts.

### HIGH: Creating subscriptions on the native client

`centrifuge.newSubscription("rooms:1")` on `realtime.native` throws `Subscription to the channel rooms:1 already exists` while Simulcast holds that channel, and makes Simulcast's own subscribe throw if yours came first. Read Simulcast's subscription through `channel(name).native` or `useNativeChannel`. Source: src/centrifugo.ts.

### HIGH: Calling `connect()` or `disconnect()` on the native client

`realtime.native.get()?.disconnect()` closes the socket behind Simulcast's back: the session stays active, its channels stop delivering, and centrifuge-js does not reconnect on its own. Control the connection through the provider's `session` or the cleanup `connect()` returned. Source: docs/sessions.md.

### MEDIUM: Expecting `recovered: true` without server history

Without history and recovery on the server, Centrifugo never recovers, so `recovered` stays `false` after every reconnect. That is correct: refetch, or enable recovery for the namespace. Source: docs/error-handling.md#recovering-missed-publications.

## Completion

- `getToken` (and subscription `getToken` for private channels) fetch the current user's tokens; no static `token`.
- An event map on Centrifugo has a `decode`, and a test publication reaches its `useChannelEvent` handler.
- After a forced reconnect, channels report `subscribed`, and `recovered` matches the namespace's recovery setting.
- No code calls `newSubscription`, `connect` or `disconnect` on the native client.
