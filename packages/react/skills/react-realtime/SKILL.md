---
name: react-realtime
description: "Use when adding realtime updates to a React or React Native
  application with @priemskiyyy/simulcast-react: mounting RealtimeProvider,
  reconnecting on sign-in, account switch or app background, subscribing a
  component to a channel with a parser, showing or reacting to connection
  and channel status, reaching the native client, typing every hook through
  Register, and server rendering. Not for code outside components
  (realtime-client) or payload parsing (typed-events)."
metadata:
  purpose: "Teach the React binding's ownership model: one provider owns the session, hooks own their channel demand, and callbacks always see current props, so components subscribe declaratively and never manage connections, cleanup or memoization themselves."
  type: framework
  library: "@priemskiyyy/simulcast-react"
  library_version: "0.4.0"
  framework: react
sources:
  - src/context/RealtimeProvider.tsx
  - src/hooks/useChannel.ts
  - src/hooks/useChannelStatus.ts
  - src/hooks/useConnectionState.ts
  - src/hooks/internal/useObservableValue.ts
  - src/hooks/useChannelDemand.ts
  - src/hooks/createChannelEventHooks.ts
  - src/types/Register.ts
  - priemskiyyy/simulcast:docs/hooks.md
  - priemskiyyy/simulcast:docs/sessions.md
  - priemskiyyy/simulcast:docs/server-rendering.md
  - priemskiyyy/simulcast:docs/react-native.md
requires:
  - "@priemskiyyy/simulcast#realtime-client"
  - "@priemskiyyy/simulcast#typed-events"
---

# Realtime in React

This skill builds on `@priemskiyyy/simulcast#realtime-client`, which covers the client, sessions and channel status, and on `@priemskiyyy/simulcast#typed-events`, which covers parsers and event maps. `@priemskiyyy/simulcast-react` needs React 19.2 or later and also serves React Native.

## Rules

- Create the client in a module, mount one `RealtimeProvider` near the root, and never call `connect()` yourself (Setup).
- Wire `session.id` to the account and `session.enabled` to sign-in (Setup).
- Subscribe with `useChannel` and a parser in the component that renders the data, and pass `enabled` instead of calling it conditionally ("Subscribe in the component that needs the data").
- Pass handlers directly, without `useCallback` ("Subscribe in the component that needs the data").
- React to a status change in the hook's callback, never in a `useEffect` on the returned value ("Read and react to status").
- Give status and native hooks a consumer, such as `useChannel` or `useChannelDemand` (Common Mistakes).

## Setup

```ts
// src/realtime.ts
import type { Centrifuge } from "centrifuge";
import { z } from "zod";
import { RealtimeClient } from "@priemskiyyy/simulcast";
import type { RegisteredNativeConnection } from "@priemskiyyy/simulcast-react";
import { centrifugo } from "@priemskiyyy/simulcast-centrifugo";

const TokenResponseSchema = z.object({ token: z.string() });

const fetchConnectionToken = async () => {
  const response = await fetch("/realtime/token", { method: "POST" });
  const { token } = TokenResponseSchema.parse(await response.json());

  return token;
};

export const realtime = new RealtimeClient({
  adapter: centrifugo({
    transport: "wss://example.com/connection/websocket",
    options: { getToken: fetchConnectionToken },
  }),
});

declare module "@priemskiyyy/simulcast-react" {
  interface Register {
    client: typeof realtime;
  }
}

export const REGISTRATION_APPLIED: [RegisteredNativeConnection] extends [
  Centrifuge,
]
  ? true
  : never = true;
```

```tsx
// src/Application.tsx
import type { ReactNode } from "react";
import { RealtimeProvider } from "@priemskiyyy/simulcast-react";
import { realtime } from "src/realtime";

type ApplicationProps = { accountId: string | null; children: ReactNode };

export const Application = ({ accountId, children }: ApplicationProps) => (
  <RealtimeProvider
    client={realtime}
    session={{ id: accountId ?? "anonymous", enabled: accountId !== null }}
  >
    {children}
  </RealtimeProvider>
);
```

- Create the client once in a module and mount one provider near the root. The provider connects in an effect and releases the session on unmount.
- `session.id` replaces the connection when it changes, keeping children mounted. `session.enabled`, `true` by default, releases the session while `false`.
- A new `session` object each render changes nothing; only its `id` and `enabled` values count.
- Registering the client types every hook. `useNativeConnection()` becomes `Centrifuge | null`, and handlers see Centrifugo's publication context in `native`.
- A registration that names anything but a `RealtimeClient`, such as the factory function instead of its return type, silently falls back to `unknown`. `REGISTRATION_APPLIED` names the adapter's native client and turns that into a compile error.

## Core Patterns

### Subscribe in the component that needs the data

Use this for every component that renders or forwards publications.

```tsx
// src/RoomMessages.tsx
import { useState } from "react";
import { z } from "zod";
import { useChannel } from "@priemskiyyy/simulcast-react";

const MessageSchema = z.object({ id: z.string(), text: z.string() });

type RoomMessagesProps = {
  roomId: string;
  isOpen: boolean;
  onMessage: (text: string) => void;
};

export const RoomMessages = ({
  roomId,
  isOpen,
  onMessage,
}: RoomMessagesProps) => {
  const [messages, setMessages] = useState<string[]>([]);

  useChannel(
    `rooms:${roomId}`,
    (message) => {
      setMessages((current) => [...current, message.text]);
      onMessage(message.text);
    },
    { parse: MessageSchema.parse, enabled: isOpen },
  );

  return <p>{messages.length} messages</p>;
};
```

| Change                      | Effect                                                                 |
| --------------------------- | ---------------------------------------------------------------------- |
| `channel` string            | releases the old channel and demands the new one                       |
| `enabled` becomes `false`   | releases this consumer's demand; the channel closes if it was the last |
| handler or `parse` identity | nothing: the next publication calls the latest one                     |
| component unmounts          | releases this consumer's demand                                        |

- The handler runs through `useEffectEvent`, so it reads the current props and state, such as `onMessage` above, without resubscribing. Do not wrap it in `useCallback`.
- Several components on one channel share one native subscription.
- Handlers may be async, but publications are not queued behind them.
- Inside a component, prefer `useChannel` to calling `useRealtimeClient().channel(name).subscribe(...)` in your own effect.

### Read and react to status

Use this to show connection or channel state, or to refetch when it changes.

```tsx
// src/RoomHeader.tsx
import {
  useChannelStatus,
  useConnectionState,
} from "@priemskiyyy/simulcast-react";

type RoomHeaderProps = { roomId: string; refetch: () => Promise<unknown> };

export const RoomHeader = ({ roomId, refetch }: RoomHeaderProps) => {
  const connection = useConnectionState();
  const status = useChannelStatus(`rooms:${roomId}`, (next) => {
    if (next.state !== "subscribed" || next.recovered) {
      return;
    }

    return refetch();
  });

  if (connection !== "connected") {
    return <p>Reconnecting...</p>;
  }

  return <p>{status.state === "subscribed" ? "Live" : "Joining..."}</p>;
};
```

Each status hook has two forms, and one call can use both:

| Call                                        | Does                                           |
| ------------------------------------------- | ---------------------------------------------- |
| `const state = useConnectionState()`        | renders the current value                      |
| `useConnectionState((state) => ...)`        | reacts to each later change                    |
| `const status = useChannelStatus(name, cb)` | renders the current value and reacts, as above |

The callback is the place for a reaction to a status change; never watch the returned value with `useEffect`. Its semantics, from `src/hooks/internal/useObservableValue.ts`:

- It runs for changes after the hook registers it, never for the current value, so it does not fire on mount.
- It receives the new value and reads the latest props and state through `useEffectEvent`, so it needs no `useCallback`.
- It may be async. A throw or a rejected returned promise is rethrown in a microtask, without affecting other listeners.
- A separate effect owns its listener, so it never runs during server rendering. The component rerenders on every change in either form, through `useSyncExternalStore`.

Neither hook subscribes a channel, so `RoomHeader` alone shows `detached`.

### Pick the hook for typed events, native objects and demand

Use this table when a component needs more than one channel's publications.

| Need                                         | Hook                                                                                    |
| -------------------------------------------- | --------------------------------------------------------------------------------------- |
| Several event types on one channel           | `createChannelEventHooks<Events>()` in a module (typed-events)                          |
| The provider's client: publish, RPC, history | `useNativeConnection()`, which is `null` while no session is active                     |
| The provider's subscription: presence        | `useNativeChannel(channel)` with `useChannelDemand(channel)` (presence-and-native-apis) |
| The client itself, imperatively              | `useRealtimeClient()`                                                                   |

### Render on the server and pause in React Native

Use this for server-rendered applications and for React Native apps that go to the background.

- The published bundle starts with `"use client"`, so server component trees can import the provider. The provider and the hooks run in client components.
- On the server and in the first hydration render, the hooks return their idle values. `useConnectionState()` is `"disconnected"`. `useChannelStatus()` is `detached`. The native hooks are `null`. The connection starts after hydration.
- In React Native, pause the session in the background with `session={{ enabled: appState === "active" }}`. Refetch when the app returns, because messages sent while it was inactive are not delivered.
- Read `AppState` through `useSyncExternalStore`: subscribe with `AppState.addEventListener("change", ...)` and take the snapshot from `AppState.currentState`. Do not copy it into `useState` from an effect.

## Common Mistakes

### CRITICAL: Creating the client inside a component

Wrong:

```tsx
import type { ReactNode } from "react";
import { RealtimeClient } from "@priemskiyyy/simulcast";
import { centrifugo } from "@priemskiyyy/simulcast-centrifugo";
import { RealtimeProvider } from "@priemskiyyy/simulcast-react";

type ApplicationProps = { children: ReactNode };

export const Application = ({ children }: ApplicationProps) => {
  const realtime = new RealtimeClient({
    adapter: centrifugo({
      transport: "wss://example.com/connection/websocket",
    }),
  });

  return <RealtimeProvider client={realtime}>{children}</RealtimeProvider>;
};
```

Correct:

```tsx
import type { ReactNode } from "react";
import { RealtimeProvider } from "@priemskiyyy/simulcast-react";
import { realtime } from "src/realtime";

type ApplicationProps = { children: ReactNode };

export const Application = ({ children }: ApplicationProps) => (
  <RealtimeProvider client={realtime}>{children}</RealtimeProvider>
);
```

Every render builds a new client, and the provider's effect, which depends on `client`, closes the connection and opens another. Create it once in a module, as in Setup. Source: src/context/RealtimeProvider.tsx.

### HIGH: Calling `connect()` beside the provider

Wrong:

```tsx
import { useEffect } from "react";
import type { ReactNode } from "react";
import { RealtimeProvider } from "@priemskiyyy/simulcast-react";
import { realtime } from "src/realtime";

type ApplicationProps = { accountId: string | null; children: ReactNode };

export const Application = ({ accountId, children }: ApplicationProps) => {
  useEffect(() => {
    if (accountId === null) {
      return;
    }

    return realtime.connect();
  }, [accountId]);

  return <RealtimeProvider client={realtime}>{children}</RealtimeProvider>;
};
```

Correct:

```tsx
// src/Application.tsx
import type { ReactNode } from "react";
import { RealtimeProvider } from "@priemskiyyy/simulcast-react";
import { realtime } from "src/realtime";

type ApplicationProps = { accountId: string | null; children: ReactNode };

export const Application = ({ accountId, children }: ApplicationProps) => (
  <RealtimeProvider
    client={realtime}
    session={{ id: accountId ?? "anonymous", enabled: accountId !== null }}
  >
    {children}
  </RealtimeProvider>
);
```

The client now has two session owners. Each call replaces the other's session, and when the newer owner cleans up, the older one is left without a connection. The provider is the owner; control it through `session`. Source: docs/sessions.md#in-react.

### HIGH: Switching accounts without changing `session.id`

Wrong:

```tsx
// src/Application.tsx
import type { ReactNode } from "react";
import { RealtimeProvider } from "@priemskiyyy/simulcast-react";
import { realtime } from "src/realtime";

type ApplicationProps = { accountId: string | null; children: ReactNode };

export const Application = ({ accountId, children }: ApplicationProps) => (
  <RealtimeProvider client={realtime} session={{ enabled: accountId !== null }}>
    {children}
  </RealtimeProvider>
);
```

Correct:

```tsx
// src/Application.tsx
import type { ReactNode } from "react";
import { RealtimeProvider } from "@priemskiyyy/simulcast-react";
import { realtime } from "src/realtime";

type ApplicationProps = { accountId: string | null; children: ReactNode };

export const Application = ({ accountId, children }: ApplicationProps) => (
  <RealtimeProvider
    client={realtime}
    session={{ id: accountId ?? "anonymous", enabled: accountId !== null }}
  >
    {children}
  </RealtimeProvider>
);
```

Signing in as another account keeps the first account's connection and channel authorizations, because nothing told the provider to reconnect. Pass the account id as `session.id`. Remounting the provider with a `key` also reconnects, but discards every child's state. Source: docs/sessions.md#in-react.

### HIGH: Calling `useChannel` conditionally

Wrong:

```tsx
import { useChannel } from "@priemskiyyy/simulcast-react";

type RoomPingProps = { isOpen: boolean; onPing: () => void };

export const RoomPing = ({ isOpen, onPing }: RoomPingProps) => {
  if (isOpen) {
    useChannel("rooms:1", onPing);
  }

  return null;
};
```

Correct:

```tsx
import { useChannel } from "@priemskiyyy/simulcast-react";

type RoomPingProps = { isOpen: boolean; onPing: () => void };

export const RoomPing = ({ isOpen, onPing }: RoomPingProps) => {
  useChannel("rooms:1", onPing, { enabled: isOpen });

  return null;
};
```

A conditional hook call breaks the rules of hooks. Pass `{ enabled: isOpen }`, and the hook releases its demand while disabled. Source: src/hooks/useChannel.ts.

### HIGH: Watching the hook's value with `useEffect`

Wrong:

```tsx
import { useEffect } from "react";
import { useConnectionState } from "@priemskiyyy/simulcast-react";

type ReconnectNoticeProps = { refetch: () => Promise<unknown> };

export const ReconnectNotice = ({ refetch }: ReconnectNoticeProps) => {
  const connection = useConnectionState();

  useEffect(() => {
    if (connection !== "connected") {
      return;
    }

    refetch().catch(reportError);
  }, [connection, refetch]);

  return <p>{connection}</p>;
};
```

Correct:

```tsx
import { useConnectionState } from "@priemskiyyy/simulcast-react";

type ReconnectNoticeProps = { refetch: () => Promise<unknown> };

export const ReconnectNotice = ({ refetch }: ReconnectNoticeProps) => {
  const connection = useConnectionState((state) => {
    if (state !== "connected") {
      return;
    }

    return refetch();
  });

  return <p>{connection}</p>;
};
```

The effect acts a render and a commit after the change, also runs on mount, misses a state that changes and changes back before React renders, and reruns whenever `refetch` changes identity. The callback runs once per change with the latest props. A reaction for the whole application, such as logging or invalidating queries after a reconnect, subscribes once at the application entry with `realtime.connection.subscribe` (realtime-client). Source: src/hooks/internal/useObservableValue.ts.

### HIGH: Expecting `useChannelStatus` to subscribe

Wrong:

```tsx
import { useChannelStatus } from "@priemskiyyy/simulcast-react";

export const RoomBadge = () => {
  const status = useChannelStatus("rooms:1");

  return <p>{status.state}</p>;
};
```

Correct:

```tsx
import {
  useChannelDemand,
  useChannelStatus,
} from "@priemskiyyy/simulcast-react";

export const RoomBadge = () => {
  const status = useChannelStatus("rooms:1");

  useChannelDemand("rooms:1");

  return <p>{status.state}</p>;
};
```

A component that only renders `useChannelStatus("rooms:1")` shows `detached` forever. Some mounted component needs `useChannel` or `useChannelDemand` for that name. Source: docs/hooks.md#usechannelstatus.

### MEDIUM: Memoizing handlers or adding them to dependencies

`useCallback` around the handler is unnecessary, and so is a `useMemo` that rebuilds the subscription when it changes. `useChannel` reads the latest handler and `parse` on each publication. Source: src/hooks/useChannel.ts.

### MEDIUM: Clearing state in an effect when the channel changes

`useEffect(() => setMessages([]), [roomId])` renders the old room's messages once more, and must list every piece of state to reset. Render the component with a key instead, `<RoomMessages key={roomId} roomId={roomId} ... />`. A new room mounts a fresh instance with empty state, and the old instance releases its channel on unmount. Source: src/hooks/useChannel.ts.

### MEDIUM: Registering something that is not the client

`client: typeof createRealtimeClient`, which is the factory, compiles, and so does a misspelled interface name; every hook then returns `unknown`. Register `typeof realtime` or `ReturnType<typeof createRealtimeClient>`, and keep the `REGISTRATION_APPLIED` check. Source: docs/hooks.md#type-the-client-once.

### MEDIUM: Hooks outside the provider

Every hook throws `Simulcast hooks must be used within a RealtimeProvider.` without one. Wrap components in tests too (test-realtime). Source: src/hooks/useRealtimeClient.ts.

## Completion

- Search for `connect()` in components. There should be none, and one `RealtimeProvider` should get `session.id` and `session.enabled` from authentication. If a component connects, move that control into `session`.
- Search for `useEffect` calls that subscribe or read a status hook. Every component that renders realtime data should call `useChannel` or `useChannelEvent` with a parser, and every reaction to a status should sit in the hook's callback. If an effect remains, replace it with the hook or its callback form.
- Open devtools with the realtime screens mounted. It should show one native subscription per channel, with a consumer count that matches the mounted components. If counts grow on every visit, find the subscription whose cleanup never runs.
- Run the type check. `REGISTRATION_APPLIED` should compile, and `useNativeConnection()` should have the adapter's type. If it fails, register `typeof realtime`.
