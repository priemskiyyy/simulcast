---
name: realtime-client
description: "Use when creating or driving the Simulcast realtime runtime
  (@priemskiyyy/simulcast) outside components: new RealtimeClient({ adapter }),
  connect and its cleanup, replacing a session on sign-in or account switch,
  realtime.channel(name).subscribe and unsubscribing, channel status,
  connection state and native observables, detached channels, reconnects and
  the recovered flag, refetching after a gap, handler and subscription errors,
  diagnostics, token callbacks, and one client per request on a server. For
  components, use the framework skills (react-realtime, vue-realtime,
  solid-realtime, svelte-realtime)."
metadata:
  purpose: "Teach the lifecycle of one RealtimeClient: who owns the session, how channel demand opens and releases one shared native subscription, how code observes state through subscriptions without creating demand, and how failures, reconnects and gaps surface."
  type: core
  library: "@priemskiyyy/simulcast"
  library_version: "0.4.0"
sources:
  - src/utils/RealtimeClient.ts
  - src/utils/RealtimeChannels.ts
  - priemskiyyy/simulcast:docs/client.md
  - priemskiyyy/simulcast:docs/sessions.md
  - priemskiyyy/simulcast:docs/error-handling.md
  - priemskiyyy/simulcast:docs/server-rendering.md
  - priemskiyyy/simulcast:docs/internals/architecture.md
requires: []
---

# The Simulcast client

`RealtimeClient` owns one session (one native connection) at a time and one logical channel per name. Every consumer of a channel shares one native subscription; the last consumer to leave releases it. Framework bindings are thin wrappers over this API, so everything here holds in React, Vue, Solid and Svelte too.

## Setup

```ts
// src/realtime.ts
import { z } from "zod";
import { RealtimeClient } from "@priemskiyyy/simulcast";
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
```

```ts
// src/main.ts
import { realtime } from "src/realtime";

export const disconnect = realtime.connect();
```

Constructing the client or the adapter opens nothing. `connect()` starts a session and returns its cleanup; call it when the owner goes away, such as at sign-out, in a test's teardown or on hot module replacement. Create one client per application, at module scope. With a framework binding, `RealtimeProvider` calls `connect()` for you; do not call it yourself as well.

| Member          | Purpose                                                                |
| --------------- | ---------------------------------------------------------------------- |
| `connect()`     | Starts a session and returns its cleanup. Calling it again replaces it |
| `channel(name)` | A logical channel handle. Creates nothing until something subscribes   |
| `connection`    | Observable `"disconnected" \| "connecting" \| "connected"`             |
| `native`        | Observable native client of the current session, or `null`             |
| `diagnostics`   | Snapshots and events for devtools and logging; never creates demand    |

There is no `disconnect()` or `dispose()` method: the function `connect()` returned is the only way to end a session.

## Core Patterns

### Replace the session when the account changes

```ts
import { realtime } from "src/realtime";

let disconnect: (() => void) | null = null;

export const signIn = () => {
  disconnect = realtime.connect();
};

export const switchAccount = () => {
  disconnect = realtime.connect();
};

export const signOut = () => {
  if (disconnect === null) {
    return;
  }

  disconnect();
  disconnect = null;
};
```

`connect()` again disposes the previous session and its native subscriptions, creates a fresh native client, and re-attaches every channel that still has consumers. Consumers stay registered and do not resubscribe themselves. The cleanup of an older session is safe to call late: it cannot close its replacement. Adapters capture their options once, so credentials come from callbacks such as Centrifugo's `getToken` that read the current user when they run; a new session creates a new native client, which asks for a token again.

### Subscribe to a channel and release it

```ts
import { realtime } from "src/realtime";

type Message = ReturnType<typeof parseMessage>;

export const watchRoom = (
  roomId: string,
  onMessage: (message: Message) => void,
) =>
  realtime.channel(`rooms:${roomId}`).subscribe((publication) => {
    onMessage(parseMessage(publication.data));
  });

const parseMessage = (data: unknown) => {
  if (typeof data !== "object" || data === null) {
    throw new Error("Expected a message object");
  }

  if (!("id" in data) || typeof data.id !== "string") {
    throw new Error("Expected a message id");
  }

  if (!("text" in data) || typeof data.text !== "string") {
    throw new Error("Expected message text");
  }

  return { id: data.id, text: data.text };
};
```

`subscribe` returns the unsubscribe function; whoever subscribes calls it. The first consumer of a name opens one native subscription, later consumers share it, and the last unsubscribe releases it. Subscribing before `connect()` is fine: the registration waits and attaches when a session starts. Each call is its own registration, even with the same callback, and its unsubscribe is idempotent.

Every consumer receives every publication in registration order. A publication is `{ data, event?, native }`: `data` is `unknown` until you parse it (typed-events), `event` is the provider's event name where it has one, and `native` is the provider's own value. A handler may be async; publications are not queued behind it. A throw or rejection in one handler does not stop the others and is rethrown in a microtask, so it reaches the global `error` event in a browser and is an uncaught exception in Node.

### Observe state without creating demand

```ts
import { realtime } from "src/realtime";

const room = realtime.channel("rooms:demo");

export const showRoomState = (render: (text: string) => void) => {
  const update = () => {
    const { state, error } = room.status.get();
    render(error === null ? state : `${state}: ${String(error.error)}`);
  };

  update();

  return room.status.subscribe(update);
};
```

`connection`, `native`, `channel(name).status` and `channel(name).native` share one shape: `get()` returns the current value and `subscribe(listener)` calls `listener()` with no argument after each change, never with the current value. Read `get()` first, then subscribe, and read `get()` inside the listener. Observing never opens a subscription and never keeps one open.

| State          | Means                                                                                    |
| -------------- | ---------------------------------------------------------------------------------------- |
| `detached`     | No native subscription: no publication consumer demands it, or the client has no session |
| `subscribing`  | The provider is not delivering yet and keeps trying on its own                           |
| `subscribed`   | Delivering                                                                               |
| `unsubscribed` | The provider stopped and will not resume this subscription                               |

`ChannelStatus` is `{ state, error, recovered }`. `error` holds the provider's last error as `{ error }`; a successful subscription clears it, and so does detaching. Connection state is `disconnected`, `connecting` (including the provider's own retries) or `connected`. Adapters without a shared connection (SSE, PartyKit, BroadcastChannel) report `connected` as soon as a session starts and carry all state on their channels.

### Refetch after a gap

```ts
import { realtime } from "src/realtime";

export const refetchAfterGaps = (
  roomId: string,
  refetch: () => Promise<void>,
) => {
  const status = realtime.channel(`rooms:${roomId}`).status;

  return status.subscribe(() => {
    const { state, recovered } = status.get();

    if (state !== "subscribed" || recovered) {
      return;
    }

    refetch().catch(reportError);
  });
};
```

The runtime stores nothing and replays nothing. `recovered` is `true` only when the provider replayed what was missed since the last subscription (Centrifugo reports it); `false` means assume a gap, which is what every provider without recovery reports. The listener fires on changes only, so the first `subscribed` refetches once too. Replayed publications arrive after the status update. Status observers do not hold the channel open: pair this with a consumer.

### Handle failures where they surface

| Failure                         | Where it shows                                                          |
| ------------------------------- | ----------------------------------------------------------------------- |
| A handler or parser throws      | Rethrown in a microtask; siblings and later publications are unaffected |
| A channel fails to subscribe    | `channel(name).status.get().error`, holding the provider's error        |
| The connection reports an error | Only `diagnostics.events` and the native client                         |
| The adapter throws during setup | `connect()` or `subscribe()` throws synchronously after rolling back    |

```ts
import { realtime } from "src/realtime";

export const reportRealtimeErrors = (report: (error: unknown) => void) =>
  realtime.diagnostics.events.subscribe((event) => {
    if (event.type !== "error") {
      return;
    }

    report(event.context);
  });
```

Diagnostic events carry `source` (`connection`, `channel` or `runtime`), `channel`, `type`, `timestamp` and `context`. They are delivered only while a listener is attached, so subscribe before the failure you want to see. `diagnostics.get()` returns a cached snapshot of the session, connection and every registered channel with its consumer counts; `diagnostics.subscribe()` batches changes per microtask. Read [Devtools](https://priemskiyyy.github.io/simulcast/devtools) before building a debug view: `@priemskiyyy/simulcast-devtools` already renders this.

### Reach the provider when Simulcast does not normalize something

`realtime.native.get()` is the session's native client (`Centrifuge`, `Pusher`, Ably `Realtime`, and so on), or `null` while no session is active and always for SSE, PartyKit and BroadcastChannel. `realtime.channel(name).native` is the provider's subscription object, or `null` until a publication consumer demands the channel. Both change identity when a session is replaced, so subscribe to them rather than caching. Presence, history, publishing and RPC live there: read presence-and-native-apis.

## Common Mistakes

### CRITICAL: One connected client shared by server requests

A client holds mutable connection and channel state. Connecting a module-level client during server rendering shares one session, and its channels, across requests and users. Server rendering opens nothing on its own (the bindings connect in effects); keep it that way, and create request-specific clients where a server task truly needs a connection. Source: docs/server-rendering.md#isolate-requests.

### HIGH: Creating a client per component or per call

Wrong:

```ts
import { RealtimeClient } from "@priemskiyyy/simulcast";
import { centrifugo } from "@priemskiyyy/simulcast-centrifugo";

export const openRoom = (roomId: string) => {
  const realtime = new RealtimeClient({
    adapter: centrifugo({
      transport: "wss://example.com/connection/websocket",
    }),
  });
  realtime.connect();

  return realtime.channel(`rooms:${roomId}`).subscribe(() => {});
};
```

Every call opens another native connection, and nothing shares subscriptions across clients. Create the client once at module scope and let one owner call `connect()`. Source: docs/troubleshooting.md#i-see-duplicate-connections-in-development.

### HIGH: Losing the unsubscribe function

Wrong:

```ts
import { realtime } from "src/realtime";

export const listen = () => {
  realtime.channel("rooms:demo").subscribe((publication) => {
    console.log(publication.data);
  });
};
```

Correct:

```ts
import { realtime } from "src/realtime";

export const listen = () =>
  realtime.channel("rooms:demo").subscribe((publication) => {
    console.log(publication.data);
  });
```

A dropped unsubscribe keeps the native subscription open for the client's lifetime and the handler running after its owner is gone. Return it to the owner, or use a framework hook, which unsubscribes on unmount. Source: docs/client.md#channels.

### HIGH: Expecting a status observer to subscribe

`channel(name).status.subscribe` and the framework status hooks only watch. A channel with observers and no publication consumer stays `detached`, and no messages arrive. Add a consumer for the exact same name, and check that a session is active. Source: docs/troubleshooting.md#a-channel-stays-detached.

### HIGH: Reading the value from the listener argument

Wrong: `status.subscribe((next) => render(next.state))`. Listeners receive no argument (under `strict` this does not compile), and `subscribe` does not replay. Call `get()` once, then call it again inside the listener. Source: src/types/ObservableValue.ts.

### HIGH: Inventing session methods or several owners

`realtime.disconnect()`, `realtime.dispose()` and `realtime.reconnect()` do not exist. Keep the function `connect()` returned. Two owners that each call `connect()` replace each other's session, and when the newer one releases its session the other is left with none: one provider, or one module, owns the session. Source: src/utils/RealtimeClient.ts.

### MEDIUM: Treating `connected` as "every channel is delivering"

`connected` describes the connection. A channel can be `subscribing` or `unsubscribed` (rejected) on a connected session, and per-channel transports always report `connected`. Check the channel's status for delivery. Source: docs/troubleshooting.md#connected-but-no-messages-arrive.

### MEDIUM: Expecting missed publications to be replayed

Simulcast is a lifecycle layer, not a cache. After a reconnect with `recovered: false`, refetch from your API, as in "Refetch after a gap". Source: docs/error-handling.md#recovering-missed-publications.

### MEDIUM: Closing over a token in adapter options

`centrifugo({ transport, options: { token: currentToken } })` keeps sending the token that existed when the adapter was created. Pass a callback that reads the current credentials, and start a new session when the identity changes. Source: docs/sessions.md#credentials.

## Completion

- `realtime.connection.get()` is `connected` after `connect()` once the provider connects, and the channel you consume reaches `subscribed`.
- `realtime.diagnostics.get().channels` lists each consumed channel once, with the publication consumer count you expect; after every owner unsubscribes it is gone.
- Every `subscribe` call, on a channel or an observable, has an owner that calls its cleanup.
- One owner calls `connect()`, and signing out calls its cleanup.
