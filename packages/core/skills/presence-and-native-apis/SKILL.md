---
name: presence-and-native-apis
description: "Use when a Simulcast application needs what
  @priemskiyyy/simulcast does not normalize: showing who is online, join and
  leave events, member lists, publishing, history, RPC or client events
  through the provider's own client and subscription. Covers Centrifugo,
  Pusher, Ably, Supabase and Phoenix presence, and rebinding provider
  listeners when the session is replaced, without opening a second SDK
  connection. Not for typed publications (typed-events)."
metadata:
  purpose: "Teach how to reach the provider's own client and subscription through Simulcast for presence and other provider features, keeping one connection, one subscription per channel and Simulcast's session lifecycle, instead of creating SDK objects beside it."
  type: core
  library: "@priemskiyyy/simulcast"
  library_version: "0.4.1"
sources:
  - src/types/RealtimeChannel.ts
  - src/utils/RealtimeChannels.ts
  - src/utils/RealtimeClient.ts
  - priemskiyyy/simulcast:docs/client.md
  - priemskiyyy/simulcast:docs/hooks.md
  - priemskiyyy/simulcast:docs/recipes.md
  - priemskiyyy/simulcast:docs/adapters.md
  - priemskiyyy/simulcast:packages/adapters/pusher/src/pusher.ts
  - priemskiyyy/simulcast:packages/adapters/supabase/src/supabase.ts
  - priemskiyyy/simulcast:packages/adapters/phoenix/src/phoenix.ts
requires:
  - realtime-client
---

# Presence and other native provider APIs

Read realtime-client first. Simulcast normalizes connections, channel ownership, publication delivery and cleanup. Presence, history, publishing, RPC and provider error codes stay with the provider SDK, and Simulcast hands you its objects.

## Rules

- Reach the provider through `realtime.native` and `channel(name).native`; never open a second SDK client (Common Mistakes).
- Give every native subscription you read a consumer, such as `useChannelDemand` (Setup).
- Rebind provider listeners whenever the native value changes identity (Setup).
- Let a query own presence and let provider events invalidate it (Setup).
- Guard every native call against `null` ("Publish, read history and call RPC through the native client").
- Enable Supabase presence in `getChannelOptions`, before the adapter joins ([Supabase presence](references/supabase-presence.md)).

What Simulcast hands you:

| Value                           | Is                                          | `null` when                                                             |
| ------------------------------- | ------------------------------------------- | ----------------------------------------------------------------------- |
| `realtime.native`               | the session's native client (listed below)  | no session is active, and always for SSE, PartyKit and BroadcastChannel |
| `realtime.channel(name).native` | the adapter's subscription for that channel | no publication consumer demands the channel, or no session              |

The session's native client, per adapter:

- Centrifugo: `Centrifuge`
- Pusher: `Pusher`
- Ably: `Realtime`
- Supabase: `RealtimeClient`
- Phoenix: `Socket`
- MQTT: `MqttClient`
- Socket.IO: `Socket`
- WebSocket: `{ socket, send }`

Both values are observables, and both change identity when a session is replaced. Bind provider listeners to the current value and rebind when it changes. Observing them never opens a subscription; a consumer does.

## Setup

Register the client with your binding so these values carry the adapter's types; the framework skill shows how. In React, with a Centrifugo client registered and TanStack Query owning server state:

```tsx
// src/OnlineUsers.tsx
import { useEffect, useEffectEvent } from "react";
import { skipToken, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  useChannelDemand,
  useNativeChannel,
} from "@priemskiyyy/simulcast-react";

type OnlineUsersProps = { roomId: string };

export const OnlineUsers = ({ roomId }: OnlineUsersProps) => {
  const channel = `rooms:${roomId}`;
  const queryKey = ["presence", channel];
  const queryClient = useQueryClient();
  const subscription = useNativeChannel(channel);
  const { data: users = [] } = useQuery({
    queryKey,
    queryFn:
      subscription === null
        ? skipToken
        : async () => {
            const { clients } = await subscription.presence();

            return [...new Set(Object.values(clients).map(({ user }) => user))];
          },
  });
  const refetchPresence = useEffectEvent(() =>
    queryClient.invalidateQueries({ queryKey }),
  );

  useChannelDemand(channel);

  useEffect(() => {
    if (subscription === null) {
      return;
    }

    subscription.on("subscribed", refetchPresence);
    subscription.on("join", refetchPresence);
    subscription.on("leave", refetchPresence);

    return () => {
      subscription.off("subscribed", refetchPresence);
      subscription.off("join", refetchPresence);
      subscription.off("leave", refetchPresence);
    };
  }, [subscription]);

  return <p>{users.length} online</p>;
};
```

- `useChannelDemand(channel)` is a consumer that ignores publications, so the native subscription exists while this component is mounted. A component that already calls `useChannel` for the same name needs no extra demand.
- `useNativeChannel` returns `null` until the subscription exists, and a new object after a session replacement, so the effect rebinds at the right moment.
- The query owns the member list; the provider's events only say that it changed. Its first fetch reads the current members, because the listeners fire on changes only. `skipToken` holds it while there is no subscription.
- The key names the channel, not the subscription object, so after a session replacement `subscribed` refetches through the new subscription. `refetchPresence` is an Effect Event, so the listeners stay bound for the subscription's lifetime.

Vue, Solid and Svelte export the same `useNativeChannel`, `useChannelDemand` and `useNativeConnection`, returning a ref, an accessor or a box.

## Core Patterns

### Follow the native subscription outside components

Use this in stores and services that need presence without a component.

```ts
// src/realtime/watchPresence.ts
import { SubscriptionState } from "centrifuge";
import { realtime } from "src/realtime";

export const watchPresence = (
  channel: string,
  onCount: (count: number) => void,
) => {
  const room = realtime.channel(channel);
  const release = room.subscribe(() => {});
  let unbind = () => {};

  const bind = () => {
    unbind();
    const subscription = room.native.get();

    if (subscription === null) {
      unbind = () => {};
      return;
    }

    const refresh = () => {
      subscription
        .presenceStats()
        .then(({ numUsers }) => onCount(numUsers))
        .catch(reportError);
    };

    subscription.on("subscribed", refresh);
    subscription.on("join", refresh);
    subscription.on("leave", refresh);

    if (subscription.state === SubscriptionState.Subscribed) {
      refresh();
    }

    unbind = () => {
      subscription.off("subscribed", refresh);
      subscription.off("join", refresh);
      subscription.off("leave", refresh);
    };
  };

  const stop = room.native.subscribe(bind);
  bind();

  return () => {
    stop();
    unbind();
    release();
  };
};
```

- The empty consumer creates the demand, and `room.native` follows the subscription it opens.
- `subscribe` never calls `bind` with the current value, so it runs once by hand.
- A subscription that is already subscribed, because another consumer opened it, reads its count at once instead of waiting for the next `join` or `leave`.
- The returned cleanup removes the provider listeners and the demand together.

### Publish, read history and call RPC through the native client

Use this for any provider call Simulcast does not wrap.

```tsx
// src/Composer.tsx
import { useNativeConnection } from "@priemskiyyy/simulcast-react";

type ComposerProps = { roomId: string };

export const Composer = ({ roomId }: ComposerProps) => {
  const centrifuge = useNativeConnection();

  const send = (text: string) => {
    if (centrifuge === null) {
      return;
    }

    centrifuge.publish(`rooms:${roomId}`, { text }).catch(reportError);
  };

  return (
    <button type="button" onClick={() => send("Hello")}>
      Send
    </button>
  );
};
```

- The native client is `null` during server rendering, before the provider's effect runs, between sessions and after release, so guard every call.
- `publish` rejects when the server refuses it or the connection drops, so handle the promise instead of returning it to `onClick`.
- Outside components, read `realtime.native.get()` at the moment of the call.

Centrifugo's native methods:

| Method                         | On the client | On the subscription |
| ------------------------------ | ------------- | ------------------- |
| `publish`                      | yes           | yes                 |
| `history`                      | yes           | yes                 |
| `presence` and `presenceStats` | yes           | yes                 |
| `rpc`                          | yes           | no                  |

### Know where each provider keeps presence

Use this table to find the native API for presence.

| Provider   | Presence                                                                                                                                    |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Centrifugo | `presence()` and `presenceStats()` on the subscription or the client, and `join` and `leave` events on the subscription                     |
| Pusher     | the `members` of a `presence-` channel on the native channel, and `pusher:member_added` and `pusher:member_removed` events (pusher-adapter) |
| Ably       | `subscription.presence` on the native `RealtimeChannel`                                                                                     |
| Supabase   | `presenceState()` and `track()` on the native `RealtimeChannel`, with presence enabled at join                                              |
| Phoenix    | `presence_state` and `presence_diff` arrive as ordinary publications whose `event` is that name                                             |
| Others     | no presence concept; build it in your protocol or server                                                                                    |

- Centrifugo emits `join` and `leave` only when the server enables join and leave for the channel's namespace.
- It also emits them when the server allows join and leave requested by the client, and `getSubscriptionOptions` returns `joinLeave: true`.
- `presence()` needs presence enabled on the server. It waits until the subscription is subscribed and fails after the client's timeout.

### Enable Supabase presence before the adapter joins

Read [Supabase presence](references/supabase-presence.md) when the application reads presence on Supabase. Presence must be enabled in `getChannelOptions`, because the adapter joins before your code can reach the channel.

## Common Mistakes

### HIGH: A second SDK connection for presence or publishing

Wrong:

```ts
import { Centrifuge } from "centrifuge";

const presenceClient = new Centrifuge("wss://example.com/connection/websocket");
presenceClient.connect();

export const countUsers = (channel: string) =>
  presenceClient.presenceStats(channel);
```

Correct:

```ts
import { realtime } from "src/realtime";

export const countUsers = async (channel: string) => {
  const centrifuge = realtime.native.get();

  if (centrifuge === null) {
    return null;
  }

  const { numUsers } = await centrifuge.presenceStats(channel);

  return numUsers;
};
```

A second client doubles connections and authentication, ignores session replacement and sign-out, and never shows up in devtools. Use `realtime.native`, or `useNativeConnection()` in components. Source: docs/adapters.md#what-simulcast-normalizes.

### HIGH: Creating a native subscription for a channel Simulcast owns

Wrong:

```ts
import { realtime } from "src/realtime";

export const countRoomUsers = async () => {
  const centrifuge = realtime.native.get();

  if (centrifuge === null) {
    return null;
  }

  const subscription = centrifuge.newSubscription("rooms:1");
  subscription.subscribe();
  const { numUsers } = await subscription.presenceStats();

  return numUsers;
};
```

Correct:

```ts
import { realtime } from "src/realtime";

export const countRoomUsers = async () => {
  const subscription = realtime.channel("rooms:1").native.get();

  if (subscription === null) {
    return null;
  }

  const { numUsers } = await subscription.presenceStats();

  return numUsers;
};
```

`centrifuge.newSubscription("rooms:1")` throws `Subscription to the channel rooms:1 already exists` when Simulcast holds that channel; if your code creates it first, Simulcast's own subscribe throws instead. Pusher shares one channel object per name, so Simulcast's cleanup unsubscribes your native usage, and your `pusher.unsubscribe(name)` ends Simulcast's. Source: packages/adapters/pusher/src/pusher.ts.

### HIGH: Observing a native subscription without demand

Wrong:

```tsx
import { useNativeChannel } from "@priemskiyyy/simulcast-react";

export const RoomPresence = () => {
  const subscription = useNativeChannel("rooms:1");

  return <p>{subscription === null ? "Offline" : "Live"}</p>;
};
```

Correct:

```tsx
import {
  useChannelDemand,
  useNativeChannel,
} from "@priemskiyyy/simulcast-react";

export const RoomPresence = () => {
  const subscription = useNativeChannel("rooms:1");

  useChannelDemand("rooms:1");

  return <p>{subscription === null ? "Offline" : "Live"}</p>;
};
```

Observing is passive, so `useNativeChannel("rooms:1")` alone stays `null` forever. Add `useChannelDemand`, or a `useChannel` consumer for the same name. Source: docs/hooks.md#usenativechannel.

### HIGH: Caching the native client or subscription

Wrong:

```ts
import { realtime } from "src/realtime";

const centrifuge = realtime.native.get();

export const publishToRoom = async (roomId: string, text: string) => {
  await centrifuge?.publish(`rooms:${roomId}`, { text });
};
```

Correct:

```ts
import { realtime } from "src/realtime";

export const publishToRoom = async (roomId: string, text: string) => {
  const centrifuge = realtime.native.get();

  if (centrifuge === null) {
    return;
  }

  await centrifuge.publish(`rooms:${roomId}`, { text });
};
```

A module variable, or listeners bound once in a mount-only effect, keep the objects of a session that a sign-in, an account switch or a `connect()` call already replaced and disposed. Ordinary reconnects inside one session keep the same objects; session replacement does not. Read the value at the moment of the call, or depend on the observed value and rebind when it changes. Source: docs/hooks.md#usenativechannel.

### HIGH: Expecting presence events as publications

Wrong:

```tsx
import { useChannel } from "@priemskiyyy/simulcast-react";

type MemberLogProps = { onJoin: () => void };

export const MemberLog = ({ onJoin }: MemberLogProps) => {
  useChannel("rooms:1", (_data, publication) => {
    if (publication.event !== "join") {
      return;
    }

    onJoin();
  });

  return null;
};
```

Correct:

```tsx
import { useEffect, useEffectEvent } from "react";
import {
  useChannelDemand,
  useNativeChannel,
} from "@priemskiyyy/simulcast-react";

type MemberLogProps = { onJoin: () => void };

export const MemberLog = ({ onJoin }: MemberLogProps) => {
  const subscription = useNativeChannel("rooms:1");
  const handleJoin = useEffectEvent(() => onJoin());

  useChannelDemand("rooms:1");

  useEffect(() => {
    if (subscription === null) {
      return;
    }

    subscription.on("join", handleJoin);

    return () => {
      subscription.off("join", handleJoin);
    };
  }, [subscription]);

  return null;
};
```

These events never reach `useChannel` handlers:

- Centrifugo `join` and `leave`;
- Pusher `pusher:member_added` and `pusher:member_removed`;
- Supabase presence.

Only Phoenix forwards `presence_state` and `presence_diff` as publications. Listen on the native object. Source: packages/adapters/supabase/src/supabase.ts.

### MEDIUM: Copying presence into `useState` from an effect

Picture an effect that calls `subscription.presence()` on each `join` or `leave` event. It stores the result with `setUsers`, and shows nothing until the next event when another consumer already subscribed the channel. An older response can also overwrite a newer one. Let a query own the list and the listeners invalidate it, as in Setup. Source: docs/recipes.md#refresh-a-query-when-a-publication-arrives.

### MEDIUM: Supabase presence that never syncs

Without `config.presence.enabled` in `getChannelOptions`, the channel joins with presence off, and `presenceState()` stays empty. Adding an `on("presence", ...)` listener afterwards does not repair it, because realtime-js throws once the channel is joining. The fix is in [Supabase presence](references/supabase-presence.md). Source: packages/adapters/supabase/src/supabase.ts.

### MEDIUM: Calling native methods without a `null` guard

`useNativeConnection()` is `null` on the server, during hydration and between sessions. A handler that calls `centrifuge.publish` unguarded throws in those windows. Source: docs/server-rendering.md.

## Completion

- Open devtools and the provider's dashboard. Diagnostics should show one session, and the dashboard one client per tab. If there are two, remove the second SDK client.
- Reconnect, or switch accounts, while the presence view is open. Presence should keep updating, which proves the listeners rebind to the new subscription. If it stops, depend on the native value in the effect.
- Unmount the presence view. The channel's publication consumer count in diagnostics should drop by one. If it stays, return the demand's cleanup to its owner.
