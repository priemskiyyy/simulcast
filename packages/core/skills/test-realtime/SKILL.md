---
name: test-realtime
description: "Use when writing unit or component tests for code that uses
  Simulcast with createMockAdapter from @priemskiyyy/simulcast/mock:
  publishing test messages, driving connection and channel state, failing
  connect or subscribe, asserting that unmounting releases subscriptions and
  connections, ignoring late callbacks after cleanup, typing the mock for an
  application that registered its client, and rendering with React Testing
  Library. Not for adapter conformance (write-adapter)."
metadata:
  purpose: "Teach deterministic tests that drive the real runtime and bindings through the mock adapter, so subscriptions, parsing, state and cleanup are exercised instead of mocked away."
  type: core
  library: "@priemskiyyy/simulcast"
  library_version: "0.4.1"
sources:
  - src/mock/createMockAdapter.ts
  - priemskiyyy/simulcast:docs/testing.md
  - priemskiyyy/simulcast:docs/integration-testing.md
requires:
  - realtime-client
---

# Testing code that uses Simulcast

Read realtime-client first. `@priemskiyyy/simulcast/mock` exports `createMockAdapter`, a deterministic adapter. It records every connection and subscription and exposes the observers the runtime handed it. Calling those observers is exactly what a provider would do, so tests run the real client and the real hooks with no SDK and no network.

## Rules

- Render the real `RealtimeProvider` and hooks with a mock adapter; never mock Simulcast modules (Setup).
- Guard every recorded connection and subscription, and throw when one is missing ("Read what the runtime asked for").
- Wrap observer calls that change what a component renders in `act()` ("Drive connection and channel state").
- Pass the registered adapter's three native types to `createMockAdapter` in an application that registered its client (Setup).
- Assert cleanup through `disposeCount` (Setup).
- Keep real SDKs and transports for integration tests ("Choose the right layer").

## Setup

```tsx
// src/Room.test.tsx
// @vitest-environment jsdom
import { useState } from "react";
import { act, cleanup, render, screen } from "@testing-library/react";
import type { Centrifuge, PublicationContext, Subscription } from "centrifuge";
import { afterEach, expect, test } from "vitest";
import { RealtimeClient } from "@priemskiyyy/simulcast";
import { createMockAdapter } from "@priemskiyyy/simulcast/mock";
import { RealtimeProvider, useChannel } from "@priemskiyyy/simulcast-react";

const Room = () => {
  const [text, setText] = useState("Waiting");

  useChannel<{ text: string }>("rooms:demo", (message) =>
    setText(message.text),
  );

  return <p>{text}</p>;
};

afterEach(cleanup);

test("renders a publication and releases the subscription on unmount", () => {
  const { adapter, connections } = createMockAdapter<
    Centrifuge,
    PublicationContext,
    Subscription
  >();
  const realtime = new RealtimeClient({ adapter });
  const { unmount } = render(
    <RealtimeProvider client={realtime}>
      <Room />
    </RealtimeProvider>,
  );

  const connection = connections[0];
  const subscription = connection?.subscriptions[0];

  if (connection === undefined || subscription === undefined) {
    throw new Error("Expected the mounted room to create a subscription");
  }

  act(() => {
    subscription.observer.publication({
      data: { text: "hello" },
      native: null,
    });
  });
  expect(screen.getByRole("paragraph").textContent).toBe("hello");

  unmount();
  expect(subscription.disposeCount).toBe(1);
  expect(connection.disposeCount).toBe(1);
});
```

- Run component tests in a DOM environment, such as Vitest's `jsdom`.
- The type arguments are the native connection, publication and subscription types of the adapter the application registered, in the order `RealtimeClient` carries them. With them, the mock's client satisfies `RealtimeProvider`.
- An application that does not register its client calls `createMockAdapter()` with none.
- The recorded observers keep their mock types, so tests emit `native: null` either way.

## Core Patterns

### Read what the runtime asked for

Use this table to find the observer or counter a test needs.

| Field                      | Holds                                                                                |
| -------------------------- | ------------------------------------------------------------------------------------ |
| `connections`              | every session `connect()` opened, in order                                           |
| `connection.subscriptions` | every native subscription requested on it, including released ones                   |
| `connection.observer`      | `state(state)` and `error({ error })` for the connection                             |
| `subscription.channel`     | the channel name                                                                     |
| `subscription.observer`    | `publication({ data, event?, native })`, `state(state, detail?)`, `error({ error })` |
| `disposeCount`             | how many times the runtime released it                                               |

Guard the recorded objects explicitly, as Setup does. An optional chain on a recorded observer silently skips the call when setup never subscribed, and the test passes for the wrong reason.

### Test code outside components with the client alone

Use this for stores, services and workers that subscribe through the client.

```ts
// src/watchRoom.test.ts
import { expect, test, vi } from "vitest";
import { RealtimeClient } from "@priemskiyyy/simulcast";
import { createMockAdapter } from "@priemskiyyy/simulcast/mock";

test("one native subscription serves every consumer and closes with the last", () => {
  const { adapter, connections } = createMockAdapter();
  const realtime = new RealtimeClient({ adapter });
  const disconnect = realtime.connect();
  const first = vi.fn();
  const second = vi.fn();

  const stopFirst = realtime.channel("rooms:demo").subscribe(first);
  const stopSecond = realtime.channel("rooms:demo").subscribe(second);

  const subscriptions = connections[0]?.subscriptions ?? [];
  const subscription = subscriptions[0];

  if (subscription === undefined) {
    throw new Error("Expected a subscription");
  }

  expect(subscriptions).toHaveLength(1);
  subscription.observer.publication({ data: "hello", native: null });
  expect(first).toHaveBeenCalledOnce();
  expect(second).toHaveBeenCalledOnce();

  stopFirst();
  expect(subscription.disposeCount).toBe(0);
  stopSecond();
  expect(subscription.disposeCount).toBe(1);

  disconnect();
  expect(connections[0]?.disposeCount).toBe(1);
});
```

### Drive connection and channel state

Use this to test what a component shows for each provider state.

```tsx
// src/ConnectionBadge.test.tsx
// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import type { Centrifuge, PublicationContext, Subscription } from "centrifuge";
import { afterEach, expect, test } from "vitest";
import { RealtimeClient } from "@priemskiyyy/simulcast";
import { createMockAdapter } from "@priemskiyyy/simulcast/mock";
import {
  RealtimeProvider,
  useChannelDemand,
  useChannelStatus,
  useConnectionState,
} from "@priemskiyyy/simulcast-react";

const ConnectionBadge = () => {
  const connection = useConnectionState();
  const status = useChannelStatus("rooms:demo");

  useChannelDemand("rooms:demo");

  return <p>{`${connection}/${status.state}`}</p>;
};

afterEach(cleanup);

test("shows the provider's states", () => {
  const { adapter, connections } = createMockAdapter<
    Centrifuge,
    PublicationContext,
    Subscription
  >({
    onConnect: (connection) => connection.observer.state("connecting"),
    onSubscribe: (subscription) => subscription.observer.state("subscribing"),
  });
  const realtime = new RealtimeClient({ adapter });

  render(
    <RealtimeProvider client={realtime}>
      <ConnectionBadge />
    </RealtimeProvider>,
  );
  expect(screen.getByRole("paragraph").textContent).toBe(
    "connecting/subscribing",
  );

  const connection = connections[0];
  const subscription = connection?.subscriptions[0];

  if (connection === undefined || subscription === undefined) {
    throw new Error("Expected a connection and a subscription");
  }

  act(() => {
    connection.observer.state("connected");
    subscription.observer.state("subscribed");
  });
  expect(screen.getByRole("paragraph").textContent).toBe(
    "connected/subscribed",
  );
});
```

- `onConnect` runs inside `connect`. `onSubscribe` runs inside `subscribe`. Real SDKs report their first state the same way, before returning.
- Throw from either to model a provider that fails while creating the resource. The runtime rolls back, the mock records nothing, and the error reaches the caller.
- Status and connection hooks update synchronously. Wrap observer calls in `act()` when React renders the result.
- Report a recovered resubscription with `subscription.observer.state("subscribed", { recovered: true })`. Report a rejected channel with `subscription.observer.error({ error })` followed by `state("unsubscribed")`.

### Prove late callbacks are ignored

Use this to check that the application ignores provider events after cleanup.

```ts
// src/lateCallbacks.test.ts
import { expect, test, vi } from "vitest";
import { RealtimeClient } from "@priemskiyyy/simulcast";
import { createMockAdapter } from "@priemskiyyy/simulcast/mock";

test("a publication after unsubscribing reaches nobody", () => {
  const { adapter, connections } = createMockAdapter();
  const realtime = new RealtimeClient({ adapter });
  const disconnect = realtime.connect();
  const handler = vi.fn();
  const stop = realtime.channel("rooms:demo").subscribe(handler);
  const subscription = connections[0]?.subscriptions[0];

  if (subscription === undefined) {
    throw new Error("Expected a subscription");
  }

  stop();
  subscription.observer.publication({ data: "late", native: null });

  expect(handler).not.toHaveBeenCalled();
  disconnect();
});
```

The mock never guards its observers. A test can emit after disposal, twice, or from inside another callback, and check that the application ignores it.

### Choose the right layer

Use this table to decide which kind of test verifies a behavior.

| Layer                           | Verifies                                                    | Does not verify                  |
| ------------------------------- | ----------------------------------------------------------- | -------------------------------- |
| Mock adapter                    | UI updates, parsing, event routing, cleanup, late callbacks | an SDK or a network protocol     |
| Real SDK with controlled events | the adapter's state mapping and SDK lifecycle               | a real server                    |
| Local server                    | authentication, delivery, reconnects, cleanup               | a hosted vendor's exact behavior |
| Hosted service                  | one deployed service                                        | anything without credentials     |

A passing mock test is not evidence that a hosted connection works.

## Common Mistakes

### HIGH: Mocking the hooks or the client

Wrong:

```tsx
// src/Presence.test.tsx
// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { useChannelDemand } from "@priemskiyyy/simulcast-react";

vi.mock("@priemskiyyy/simulcast-react", () => ({ useChannelDemand: vi.fn() }));

const Presence = () => {
  useChannelDemand("rooms:demo");

  return <p>Watching</p>;
};

test("renders the presence line", () => {
  render(<Presence />);
  expect(screen.getByRole("paragraph").textContent).toBe("Watching");
});
```

Correct:

```tsx
// src/Presence.test.tsx
// @vitest-environment jsdom
import { render } from "@testing-library/react";
import type { Centrifuge, PublicationContext, Subscription } from "centrifuge";
import { expect, test } from "vitest";
import { RealtimeClient } from "@priemskiyyy/simulcast";
import { createMockAdapter } from "@priemskiyyy/simulcast/mock";
import {
  RealtimeProvider,
  useChannelDemand,
} from "@priemskiyyy/simulcast-react";

const Presence = () => {
  useChannelDemand("rooms:demo");

  return <p>Watching</p>;
};

test("holds the channel while mounted", () => {
  const { adapter, connections } = createMockAdapter<
    Centrifuge,
    PublicationContext,
    Subscription
  >();
  const { unmount } = render(
    <RealtimeProvider client={new RealtimeClient({ adapter })}>
      <Presence />
    </RealtimeProvider>,
  );

  expect(connections[0]).toHaveProperty(
    "subscriptions.0.channel",
    "rooms:demo",
  );
  unmount();
  expect(connections[0]).toHaveProperty("subscriptions.0.disposeCount", 1);
});
```

`vi.mock("@priemskiyyy/simulcast-react")` replaces exactly what needs testing: subscription ownership, parsing, the handler's latest values and cleanup on unmount. Render the real provider with a mock adapter. Source: docs/testing.md.

### HIGH: Optional chaining the recorded observer

Wrong:

```ts
import type { MockConnection } from "@priemskiyyy/simulcast/mock";

export const publishTo = (connections: MockConnection[], data: unknown) =>
  connections[0]?.subscriptions[0]?.observer.publication({
    data,
    native: null,
  });
```

Correct:

```ts
import type { MockConnection } from "@priemskiyyy/simulcast/mock";

export const publishTo = (connections: MockConnection[], data: unknown) => {
  const subscription = connections[0]?.subscriptions[0];

  if (subscription === undefined) {
    throw new Error("Expected a subscription");
  }

  subscription.observer.publication({ data, native: null });
};
```

The optional chain does nothing when no subscription exists. An assertion that nothing rendered then passes even though the component never subscribed. Throw when the recorded object is missing. Source: docs/testing.md#a-component-test.

### HIGH: Counting `subscriptions` as active subscriptions

Wrong:

```ts
import type { MockConnection } from "@priemskiyyy/simulcast/mock";
import { expect } from "vitest";

export const expectOneSubscription = (connection: MockConnection) =>
  expect(connection.subscriptions).toHaveLength(1);
```

Correct:

```ts
import type { MockConnection } from "@priemskiyyy/simulcast/mock";
import { expect } from "vitest";

export const expectOneSubscription = (connection: MockConnection) =>
  expect(
    connection.subscriptions.filter(({ disposeCount }) => disposeCount === 0),
  ).toHaveLength(1);
```

`connection.subscriptions` keeps released subscriptions. After a channel change or a resubscribe, the array grows while only one entry is still active, so count the entries whose `disposeCount` is `0`. Source: src/mock/createMockAdapter.ts.

### MEDIUM: A mock without the registered types

In an application that registered its client, `new RealtimeClient({ adapter: createMockAdapter().adapter })` does not satisfy the `client` type of `RealtimeProvider`. Pass the registered adapter's three native types to `createMockAdapter`, as in Setup; do not cast. Source: docs/testing.md#registered-applications.

### MEDIUM: Observer calls outside `act()`

Updates fired from a test outside `act()` produce React warnings, and assertions run against a stale render. Wrap every observer call that changes what a component renders. Source: docs/testing.md#driving-state.

### MEDIUM: BroadcastChannel or a real SDK in unit tests

They are asynchronous and depend on the environment, while the mock delivers synchronously and records disposal. Keep real transports for integration tests. Source: docs/testing.md#choose-the-right-test-layer.

## Completion

- Run the tests. Each one should trigger the behavior through a recorded observer that it first proved exists. If a test reaches an observer through an optional chain, guard it and throw.
- Unmount and cleanup assertions should check that `disposeCount` is `1` on every subscription and connection the test created. If one is missing, add it after `unmount()` or the session cleanup.
- Search the test files for `vi.mock("@priemskiyyy/simulcast`. There should be no matches. If there is one, render the real provider with a mock adapter instead.
