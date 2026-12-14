---
name: presence-and-native-apis
description: "Use when a Simulcast application needs what Simulcast does not
  normalize: presence (who is online, join and leave events, member lists),
  publishing, history, RPC or client events. Covers realtime.native and
  realtime.channel(name).native, useNativeConnection, useNativeChannel and
  useChannelDemand, rebinding provider listeners when a session is replaced,
  Centrifugo presence and join/leave, Pusher presence channels, Ably presence,
  Supabase presence settings and Phoenix presence events, without opening a
  second SDK connection."
metadata:
  purpose: "Teach how to reach the provider's own client and subscription through Simulcast for presence and other provider features, keeping one connection, one subscription per channel and Simulcast's session lifecycle, instead of creating SDK objects beside it."
  type: core
  library: "@priemskiyyy/simulcast"
  library_version: "0.4.0"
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

Read realtime-client first. Simulcast normalizes connections, channel ownership, publication delivery and cleanup. Presence, history, publishing, RPC and provider error codes stay with the provider SDK, and Simulcast hands you its objects:

| Value                           | Is                                                                                                                                                                         | `null` when                                                         |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| `realtime.native`               | the session's client: `Centrifuge`, `Pusher`, Ably `Realtime`, Supabase `RealtimeClient`, Phoenix `Socket`, `MqttClient`, Socket.IO `Socket`, WebSocket `{ socket, send }` | no session is active; always for SSE, PartyKit and BroadcastChannel |
| `realtime.channel(name).native` | the adapter's subscription for that channel                                                                                                                                | no publication consumer demands the channel, or no session          |

Both are observables, and both change identity when a session is replaced. Bind provider listeners to the current value and rebind when it changes. Observing them never opens a subscription; a consumer does.

## Setup

Register the client with your binding so these values carry the adapter's types (see the framework skill). In React, with a Centrifugo client registered and TanStack Query owning server state:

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

`useChannelDemand(channel)` is a consumer that ignores publications, so the native subscription exists while this component is mounted. A component that already calls `useChannel` for the same name needs no extra demand. `useNativeChannel` returns `null` until the subscription exists and a new object after a session replacement, so the effect rebinds at the right moment.

The query owns the member list; the provider's events only say that it changed. Its first fetch reads the current members, because the listeners fire on changes only, and `skipToken` holds it while there is no subscription. The key names the channel, not the subscription object: after a session replacement, `subscribed` refetches through the new subscription. `refetchPresence` is an Effect Event, so the listeners stay bound for the subscription's lifetime. Vue, Solid and Svelte export the same `useNativeChannel`, `useChannelDemand` and `useNativeConnection`, returning a ref, accessor or box.

## Core Patterns

### Follow the native subscription outside components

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

The empty consumer creates the demand; `room.native` follows the subscription it opens. `subscribe` never calls `bind` with the current value, so it runs once by hand, and a subscription that is already subscribed (another consumer opened it) reads its count at once instead of waiting for the next `join` or `leave`. The returned cleanup removes the provider listeners and the demand together.

### Publish, read history and call RPC through the native client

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

The native client is `null` during server rendering, before the provider's effect runs, between sessions and after release: guard every call. `publish` rejects when the server refuses it or the connection drops, so handle the promise instead of returning it to `onClick`. Outside components, read `realtime.native.get()` at the moment of the call. Centrifugo also offers `history`, `rpc`, `presence` and `presenceStats` on the client, and `publish`, `history`, `presence` and `presenceStats` on the subscription.

### Know where each provider keeps presence

| Provider   | Presence                                                                                                                            |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Centrifugo | `presence()` and `presenceStats()` on the subscription or client; `join` and `leave` events on the subscription                     |
| Pusher     | A `presence-` channel's `members` on the native channel, plus `pusher:member_added` and `pusher:member_removed`; see pusher-adapter |
| Ably       | `subscription.presence` on the native `RealtimeChannel`                                                                             |
| Supabase   | `presenceState()` and `track()` on the native `RealtimeChannel`, with presence enabled at join (below)                              |
| Phoenix    | `presence_state` and `presence_diff` arrive as ordinary publications whose `event` is that name                                     |
| Others     | No presence concept; build it in your protocol or server                                                                            |

Centrifugo emits `join` and `leave` only when the server enables join/leave for the channel's namespace, or allows client-requested join/leave and `getSubscriptionOptions` returns `joinLeave: true`. `presence()` needs presence enabled on the server and waits until the subscription is subscribed, failing after the client's timeout.

### Enable Supabase presence before the adapter joins

```ts
// src/realtime/supabaseClient.ts
import { RealtimeClient } from "@priemskiyyy/simulcast";
import { supabase } from "@priemskiyyy/simulcast-supabase";

export const createSupabaseRealtime = (userId: string, anonKey: string) =>
  new RealtimeClient({
    adapter: supabase({
      url: "wss://project.supabase.co/realtime/v1",
      options: { params: { apikey: anonKey } },
      getChannelOptions: () => ({
        config: { presence: { key: userId, enabled: true } },
      }),
    }),
  });
```

realtime-js asks the server for presence at join only when the channel already has a presence listener or `config.presence.enabled` is `true`. The adapter joins as soon as the channel is demanded, before your code can reach the native channel, so set `enabled` in `getChannelOptions`. `presenceState()` then stays in sync and `track()` announces this client. Presence events are out of reach: realtime-js throws ``cannot add `presence` callbacks for <topic> after `subscribe()`.`` from `on("presence", ...)` once a channel is joining or joined, and the same applies to `postgres_changes`. Read `presenceState()` when you need the member list.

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

A second client doubles connections and authentication, ignores session replacement and sign-out, and never shows up in devtools. Use `realtime.native` or `useNativeConnection()`. Source: docs/adapters.md#what-simulcast-normalizes.

### HIGH: Creating a native subscription for a channel Simulcast owns

`centrifuge.newSubscription("rooms:1")` throws `Subscription to the channel rooms:1 already exists` when Simulcast holds that channel, and if your code creates it first, Simulcast's own subscribe throws instead. Pusher shares one channel object per name, so Simulcast's cleanup unsubscribes your native usage, and your `pusher.unsubscribe(name)` ends Simulcast's. Read the subscription through `channel(name).native` or `useNativeChannel`. Source: packages/adapters/pusher/src/pusher.ts.

### HIGH: Observing a native subscription without demand

`useNativeChannel("rooms:1")` alone stays `null` forever: observing is passive. Add `useChannelDemand` or a `useChannel` consumer for the same name. Source: docs/hooks.md#usenativechannel.

### HIGH: Caching the native client or subscription

Storing `realtime.native.get()` in a module variable, or binding listeners once in a mount-only effect, keeps the objects of a session that a sign-in, account switch or `connect()` call already replaced and disposed. Ordinary reconnects inside one session keep the same objects; session replacement does not. Depend on the observed value and rebind when it changes. Source: docs/hooks.md#usenativechannel.

### HIGH: Expecting presence events as publications

Centrifugo `join`/`leave`, Pusher `pusher:member_added`/`pusher:member_removed` and Supabase presence never reach `useChannel` handlers; only Phoenix forwards `presence_state` and `presence_diff`. Listen on the native object. Source: packages/adapters/supabase/src/supabase.ts.

### MEDIUM: Copying presence into `useState` from an effect

An effect that calls `subscription.presence()` on `join` and `leave` and stores the result with `setUsers` shows nothing until the next event when another consumer already subscribed the channel, and an older response can overwrite a newer one. Let a query own the list and the listeners invalidate it, as in Setup. Source: docs/recipes.md#refresh-a-query-when-a-publication-arrives.

### MEDIUM: Supabase presence that never syncs

Without `config.presence.enabled` in `getChannelOptions`, the channel joins with presence off and `presenceState()` stays empty. Adding an `on("presence", ...)` listener afterwards does not repair it: realtime-js throws once the channel is joining. Source: packages/adapters/supabase/src/supabase.ts.

### MEDIUM: Calling native methods without a `null` guard

`useNativeConnection()` is `null` on the server, during hydration and between sessions. A handler that calls `centrifuge.publish` unguarded throws in those windows. Source: docs/server-rendering.md.

## Completion

- The application opens one provider connection: diagnostics shows one session and the provider's dashboard one client per tab.
- Presence updates after a reconnect or account switch, which proves the listeners rebind to the new subscription.
- Unmounting the presence view removes its demand: the channel's publication consumer count in diagnostics drops by one.
