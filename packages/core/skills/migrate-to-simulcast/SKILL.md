---
name: migrate-to-simulcast
description: "Use when moving an application from direct realtime SDK calls
  (centrifuge.newSubscription, pusher.subscribe, ably channels, socket.on
  inside effects) to Simulcast, or when switching Simulcast from one provider
  to another: one client and provider instead of per-component SDK objects,
  replacing manual subscribe and unsubscribe with useChannel, removing
  hand-written reconnect and refetch logic, keeping presence and publishing on
  the native client, channel naming and event name differences between
  providers, and running two providers side by side with a Register union."
metadata:
  purpose: "Teach an incremental migration that hands subscription ownership, sessions and cleanup to Simulcast without losing provider features, and a provider switch that changes configuration and payload decoding but not consumers."
  type: lifecycle
  library: "@priemskiyyy/simulcast"
  library_version: "0.4.0"
sources:
  - src/utils/RealtimeClient.ts
  - priemskiyyy/simulcast:docs/recipes.md
  - priemskiyyy/simulcast:docs/adapters.md
  - priemskiyyy/simulcast:docs/installation.md
  - priemskiyyy/simulcast:docs/hooks.md
requires:
  - realtime-client
  - typed-events
---

# Migrating to Simulcast, and between providers

Read realtime-client and typed-events first, then your framework skill. The examples use React and Centrifugo; the steps are the same for other bindings and providers.

## Setup

What a direct SDK integration usually looks like:

```tsx
import { useEffect, useState } from "react";
import { Centrifuge } from "centrifuge";

const centrifuge = new Centrifuge("wss://example.com/connection/websocket");
centrifuge.connect();

type RoomProps = { roomId: string };

export const Room = ({ roomId }: RoomProps) => {
  const [messages, setMessages] = useState<string[]>([]);

  useEffect(() => {
    const subscription = centrifuge.newSubscription(`rooms:${roomId}`);
    subscription.on("publication", ({ data }) => {
      setMessages((current) => [...current, String(data.text)]);
    });
    subscription.subscribe();

    return () => {
      subscription.unsubscribe();
      centrifuge.removeSubscription(subscription);
    };
  }, [roomId]);

  return <p>{messages.length} messages</p>;
};
```

A second component on the same room throws, because Centrifuge allows one subscription object per channel; the connection opens at import time, ignores sign-out, and `data` is trusted. The same component on Simulcast, with `MessageSchema` from typed-events:

```tsx
// src/Room.tsx
import { useState } from "react";
import { useChannel } from "@priemskiyyy/simulcast-react";
import { MessageSchema } from "src/realtime/MessageSchema";

type RoomProps = { roomId: string };

export const Room = ({ roomId }: RoomProps) => {
  const [messages, setMessages] = useState<string[]>([]);

  useChannel(
    `rooms:${roomId}`,
    (message) => setMessages((current) => [...current, message.text]),
    { parse: MessageSchema.parse },
  );

  return <p>{messages.length} messages</p>;
};
```

## Core Patterns

### Migrate in this order

1. Install `@priemskiyyy/simulcast`, the binding and the adapter, keeping the provider SDK (it is the adapter's peer dependency).
2. Create one client in `src/realtime.ts` and move the SDK's constructor arguments into the adapter: Centrifugo's endpoint becomes `transport` and its options `options`, Pusher's key and options become `key` and `options`. Turn static tokens into callbacks.
3. Mount `RealtimeProvider` once at the root, with `session={{ id: accountId, enabled: isSignedIn }}`, and register the client with the binding.
4. Replace each SDK subscription with `useChannel` (or `realtime.channel(name).subscribe` outside components) and a parser. Delete the manual subscribe, unsubscribe and remove calls.
5. Replace connection listeners with `useConnectionState` and channel status hooks, and app-level reconnect timers and "refetch on reconnect" code with a status callback that checks `recovered` (realtime-client, "Refetch after a gap").
6. Move presence, publishing, history and RPC to `useNativeConnection` and `useNativeChannel` (presence-and-native-apis). Then delete the old SDK client.
7. Replace SDK mocks in tests with `createMockAdapter` (test-realtime).

Each step leaves the application working; migrate screen by screen when the codebase is large, moving all of a channel's consumers in one step, so no channel is delivered over both connections at once.

### Switch providers by changing the adapter

```ts
// src/realtime.ts
import { z } from "zod";
import { RealtimeClient } from "@priemskiyyy/simulcast";
import { centrifugo } from "@priemskiyyy/simulcast-centrifugo";
import { pusher } from "@priemskiyyy/simulcast-pusher";

const TokenResponseSchema = z.object({ token: z.string() });

const fetchConnectionToken = async () => {
  const response = await fetch("/realtime/token", { method: "POST" });
  const { token } = TokenResponseSchema.parse(await response.json());

  return token;
};

export const pusherRealtime = new RealtimeClient({
  adapter: pusher({
    key: "app-key",
    options: {
      cluster: "eu",
      channelAuthorization: { endpoint: "/pusher/auth", transport: "ajax" },
    },
  }),
});

export const centrifugoRealtime = new RealtimeClient({
  adapter: centrifugo({
    transport: "wss://example.com/connection/websocket",
    options: { getToken: fetchConnectionToken },
  }),
});
```

Consumers, their cleanup and the status hooks do not change. What does change comes from the provider:

| Check           | Why                                                                                                               |
| --------------- | ----------------------------------------------------------------------------------------------------------------- |
| Channel names   | A channel is a Pusher channel (`private-`, `presence-`), an MQTT topic filter, a Socket.IO event name, an SSE URL |
| Event names     | Pusher, Ably, Supabase, Socket.IO and Phoenix set `publication.event`; Centrifugo and MQTT need a `decode`        |
| Payload format  | MQTT delivers bytes, SSE text; parsers decode before validating                                                   |
| Authorization   | Each SDK authorizes connections and private channels its own way, through the adapter's options                   |
| Recovery        | Only Centrifugo reports `recovered: true`; elsewhere every reconnect needs a refetch                              |
| Native features | Presence, history and publishing calls are rewritten against the new SDK                                          |

### Run both providers while features move

```tsx
// src/Application.tsx
import type { ReactNode } from "react";
import { RealtimeProvider } from "@priemskiyyy/simulcast-react";
import { centrifugoRealtime, pusherRealtime } from "src/realtime";

type ApplicationProps = { legacy: ReactNode; migrated: ReactNode };

export const Application = ({ legacy, migrated }: ApplicationProps) => (
  <RealtimeProvider client={pusherRealtime}>
    {legacy}
    <RealtimeProvider client={centrifugoRealtime}>{migrated}</RealtimeProvider>
  </RealtimeProvider>
);
```

```ts
// src/realtime/register.ts
import type { centrifugoRealtime, pusherRealtime } from "src/realtime";

declare module "@priemskiyyy/simulcast-react" {
  interface Register {
    client: typeof pusherRealtime | typeof centrifugoRealtime;
  }
}
```

Hooks read the nearest provider, so everything under the inner provider uses Centrifugo and the rest keeps Pusher; move features inward one at a time. A component that needs both reaches the other client imperatively with `client.channel(name).subscribe(...)`. While both are registered, `useNativeConnection()` is `Pusher | Centrifuge | null`; narrow it before a provider call. When the last feature moves, remove the old client from `Register`: every `RealtimeProvider` still given it fails to compile. Imperative calls on the old client itself still compile, so search for its import too.

## Common Mistakes

### HIGH: Keeping the old SDK client next to Simulcast

The application then opens two connections and authenticates twice, and the old client keeps connecting after sign-out. Read the client Simulcast created through `useNativeConnection()` instead. Source: docs/recipes.md#provider-specific-calls.

### HIGH: Subscribing to one channel through both

The old SDK client and Simulcast's are separate connections, so a channel consumed through both arrives twice, and an update applied by both paths (appending to a list, incrementing a counter) runs twice. Migrate a channel's consumers together. Once old code reaches Simulcast's own client through `useNativeConnection()`, never create subscriptions on it: Centrifuge throws `Subscription to the channel ... already exists`, and Pusher's shared channel object is unsubscribed by whichever side releases first. Read the native subscription with `useNativeChannel`. Source: packages/adapters/pusher/src/pusher.ts.

### HIGH: Wrapping `useChannel` in an effect, or keeping a manual subscription

`useChannel` already subscribes in an effect, resubscribes when the channel changes and releases on unmount. Calling `realtime.channel(name).subscribe` in a component effect duplicates that bookkeeping, and the handler sees stale props unless you rebuild the subscription. Source: docs/hooks.md#usechannel.

### HIGH: Copying channel names or event handling to a new provider unchanged

Pusher private channels need the `private-` prefix and an authorization endpoint, MQTT topics use `/` and wildcards, and Centrifugo publications have no event name, so typed event hooks match nothing without a `decode`. Map names and decoding per provider. Source: docs/adapters.md#compare-the-adapters.

### MEDIUM: Keeping hand-written reconnect loops

Provider SDKs (and the WebSocket adapter) own retries. An application timer that reconnects races the SDK, and calling `connect()` from it replaces the whole session. Render `useConnectionState` and the channel status, and put reactions such as a refetch in their `onChange` callbacks. Source: docs/error-handling.md#reconnects.

### MEDIUM: Keeping SDK mocks in tests

Tests that mock `centrifuge` still pass after the component stops subscribing. Use the mock adapter so tests drive the real hooks. Source: docs/testing.md.

## Completion

- No module imports the provider SDK except `src/realtime.ts`, typed native calls, and tests of provider-specific code.
- Devtools shows one session and one native subscription per channel, however many components consume it.
- Signing out closes the connection; signing in as another account opens a fresh one.
- After a provider switch, typed event hooks still fire (with a `decode` where the new provider has no event names).
