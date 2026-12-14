---
name: migrate-to-simulcast
description: "Use when moving an application from direct realtime SDK calls,
  such as centrifuge.newSubscription, pusher.subscribe or socket.on inside
  effects, to Simulcast with @priemskiyyy/simulcast and a framework binding,
  or when switching Simulcast from one provider to another: replacing manual
  subscriptions, deleting hand-written reconnect and refetch code, keeping
  presence and publishing on the native client, and running two providers
  side by side. Not for a new application (realtime-client)."
metadata:
  purpose: "Teach an incremental migration that hands subscription ownership, sessions and cleanup to Simulcast without losing provider features, and a provider switch that changes configuration and payload decoding but not consumers."
  type: lifecycle
  library: "@priemskiyyy/simulcast"
  library_version: "0.4.1"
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

## Rules

- Create one client and mount one provider before moving any consumer ("Migrate in this order").
- Move all of a channel's consumers in one step, so no channel arrives over two connections (Common Mistakes).
- Replace each manual SDK subscription with `useChannel` and a parser, and delete its cleanup calls (Setup).
- Replace reconnect timers and refetch-on-reconnect code with status callbacks that check `recovered` ("Migrate in this order").
- Keep presence and publishing on the native client, and delete the old SDK client last ("Migrate in this order").
- When switching providers, check channel names, event names and payload format ("Switch providers by changing the adapter").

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

- A second component on the same room throws, because Centrifuge allows one subscription object per channel.
- The connection opens at import time and ignores sign-out.
- `data` is trusted without a check.

The same component on Simulcast, with `MessageSchema` from typed-events:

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

Use these steps for every migration. Each step leaves the application working.

1. Install `@priemskiyyy/simulcast`, the binding and the adapter. Keep the provider SDK, because it is the adapter's peer dependency.
2. Create one client in `src/realtime.ts` and move the SDK's constructor arguments into the adapter. Centrifugo's endpoint becomes `transport`, and its options become `options`. Pusher's key becomes `key`, and its options stay `options`. Turn static tokens into callbacks.
3. Mount `RealtimeProvider` once at the root with `session={{ id: accountId, enabled: isSignedIn }}`, and register the client with the binding.
4. Replace each SDK subscription with `useChannel` and a parser. Outside components, use `realtime.channel(name).subscribe`. Delete the manual subscribe, unsubscribe and remove calls.
5. Replace connection listeners with `useConnectionState` and the channel status hooks. Replace application reconnect timers and "refetch on reconnect" code with a status callback that checks `recovered`, as in "Refetch after a gap" in realtime-client.
6. Move presence, publishing, history and RPC to `useNativeConnection` and `useNativeChannel` (presence-and-native-apis). Then delete the old SDK client.
7. Replace SDK mocks in tests with `createMockAdapter` (test-realtime).

In a large codebase, migrate screen by screen. Move all of a channel's consumers in one step, so no channel is delivered over both connections at once.

### Switch providers by changing the adapter

Use this when the application already runs on Simulcast and the provider changes.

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

| Check           | What to change                                                                                                                    |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Channel names   | A channel is a Pusher channel with a `private-` or `presence-` prefix, an MQTT topic filter, a Socket.IO event name or an SSE URL |
| Event names     | Pusher, Ably, Supabase, Socket.IO and Phoenix set `publication.event`. Centrifugo and MQTT need a `decode`                        |
| Payload format  | MQTT delivers bytes and SSE delivers text, so parsers decode before validating                                                    |
| Authorization   | Each SDK authorizes connections and private channels its own way, through the adapter's options                                   |
| Recovery        | Only Centrifugo reports `recovered: true`. Elsewhere every reconnect needs a refetch                                              |
| Native features | Presence, history and publishing calls are rewritten against the new SDK                                                          |

### Run both providers while features move

Use this to move features to the new provider one at a time.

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

- Hooks read the nearest provider, so everything under the inner provider uses Centrifugo and the rest keeps Pusher. Move features inward one at a time.
- A component that needs both reaches the other client imperatively with `client.channel(name).subscribe(...)`.
- While both are registered, `useNativeConnection()` is `Pusher | Centrifuge | null`. Narrow it before a provider call.
- When the last feature moves, remove the old client from `Register`, and every `RealtimeProvider` still given it fails to compile. Imperative calls on the old client still compile, so search for its import too.

## Common Mistakes

### HIGH: Keeping the old SDK client next to Simulcast

Wrong:

```ts
import { Centrifuge } from "centrifuge";

const centrifuge = new Centrifuge("wss://example.com/connection/websocket");
centrifuge.connect();

export const sendGreeting = async (roomId: string) => {
  await centrifuge.publish(`rooms:${roomId}`, { text: "Hello" });
};
```

Correct:

```ts
import { centrifugoRealtime } from "src/realtime";

export const sendGreeting = async (roomId: string) => {
  const centrifuge = centrifugoRealtime.native.get();

  if (centrifuge === null) {
    return;
  }

  await centrifuge.publish(`rooms:${roomId}`, { text: "Hello" });
};
```

The application then opens two connections and authenticates twice, and the old client keeps connecting after sign-out. Read the client Simulcast created, through `useNativeConnection()` in components or `realtime.native` elsewhere. Source: docs/recipes.md#provider-specific-calls.

### HIGH: Subscribing to one channel through both

Wrong:

```ts
import { centrifugoRealtime } from "src/realtime";

export const watchRoom = (roomId: string, onMessage: () => void) => {
  const centrifuge = centrifugoRealtime.native.get();

  if (centrifuge === null) {
    return () => {};
  }

  const subscription = centrifuge.newSubscription(`rooms:${roomId}`);
  subscription.on("publication", onMessage);
  subscription.subscribe();

  return () => {
    subscription.unsubscribe();
    centrifuge.removeSubscription(subscription);
  };
};
```

Correct:

```ts
import { centrifugoRealtime } from "src/realtime";

export const watchRoom = (roomId: string, onMessage: () => void) =>
  centrifugoRealtime.channel(`rooms:${roomId}`).subscribe(onMessage);
```

The old SDK client and Simulcast's are separate connections. A channel consumed through both arrives twice, and an update applied by both paths, such as appending to a list or incrementing a counter, runs twice. Migrate a channel's consumers together. Once old code reaches Simulcast's own client, never create subscriptions on it: Centrifuge throws `Subscription to the channel ... already exists`, and whichever side releases first unsubscribes Pusher's shared channel object. Read the native subscription with `useNativeChannel`. Source: packages/adapters/pusher/src/pusher.ts.

### HIGH: Wrapping `useChannel` in an effect, or keeping a manual subscription

Wrong:

```tsx
import { useEffect, useState } from "react";
import { centrifugoRealtime } from "src/realtime";
import { MessageSchema } from "src/realtime/MessageSchema";

type RoomProps = { roomId: string };

export const Room = ({ roomId }: RoomProps) => {
  const [messages, setMessages] = useState<string[]>([]);

  useEffect(
    () =>
      centrifugoRealtime.channel(`rooms:${roomId}`).subscribe((data) => {
        const message = MessageSchema.parse(data);

        setMessages((current) => [...current, message.text]);
      }),
    [roomId],
  );

  return <p>{messages.length} messages</p>;
};
```

Correct:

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

`useChannel` already subscribes in an effect, resubscribes when the channel changes and releases on unmount. Calling `realtime.channel(name).subscribe` in a component effect duplicates that bookkeeping, and the handler sees stale props unless you rebuild the subscription. Source: docs/hooks.md#usechannel.

### HIGH: Copying channel names or event handling to a new provider unchanged

Wrong:

```tsx
import { useChannel } from "@priemskiyyy/simulcast-react";

type InvoiceFeedProps = { onInvoice: () => void };

export const InvoiceFeed = ({ onInvoice }: InvoiceFeedProps) => {
  useChannel("invoices:42", onInvoice);

  return null;
};
```

Correct:

```tsx
import { useChannel } from "@priemskiyyy/simulcast-react";

type InvoiceFeedProps = { onInvoice: () => void };

export const InvoiceFeed = ({ onInvoice }: InvoiceFeedProps) => {
  useChannel("private-invoices-42", onInvoice);

  return null;
};
```

The Wrong version keeps a Centrifugo name after moving to Pusher. Pusher private channels need the `private-` prefix and an authorization endpoint, MQTT topics use slashes and wildcards, and Centrifugo publications have no event name, so typed event hooks match nothing without a `decode`. Map names and decoding per provider. Source: docs/adapters.md#compare-the-adapters.

### MEDIUM: Keeping hand-written reconnect loops

Provider SDKs and the WebSocket adapter own retries. An application timer that reconnects races the SDK, and calling `connect()` from it replaces the whole session. Render `useConnectionState` and the channel status, and put reactions such as a refetch in their `onChange` callbacks. Source: docs/error-handling.md#reconnects.

### MEDIUM: Keeping SDK mocks in tests

Tests that mock `centrifuge` still pass after the component stops subscribing. Use the mock adapter, so tests drive the real hooks. Source: docs/testing.md.

## Completion

- Search for imports of the provider SDK. Only `src/realtime.ts`, typed native calls and tests of provider-specific code should import it. If another module does, move its calls to the native client Simulcast created.
- Open devtools with several components on one channel. It should show one session and one native subscription per channel. If it shows two, find the remaining SDK subscription.
- Sign out, then sign in as another account. Signing out should close the connection, and signing in should open a fresh one. If the connection stays open, pass `session` to `RealtimeProvider`.
- After a provider switch, send one publication of each event. Typed event hooks should still fire. If none do on Centrifugo or MQTT, add a `decode`.
