---
name: test-realtime
description: "Use when writing unit or component tests for code that uses
  Simulcast: createMockAdapter from @priemskiyyy/simulcast/mock, publishing
  test messages through recorded observers, driving connection and channel
  state, failing connect or subscribe, asserting that unmounting releases
  subscriptions and connections, late callbacks after cleanup, type arguments
  for an application that registered its client, and React Testing Library
  with act. Not for adapter conformance (write-adapter)."
metadata:
  purpose: "Teach deterministic tests that drive the real runtime and bindings through the mock adapter, so subscriptions, parsing, state and cleanup are exercised instead of mocked away."
  type: core
  library: "@priemskiyyy/simulcast"
  library_version: "0.4.0"
sources:
  - src/mock/createMockAdapter.ts
  - priemskiyyy/simulcast:docs/testing.md
  - priemskiyyy/simulcast:docs/integration-testing.md
requires:
  - realtime-client
---

# Testing code that uses Simulcast

Read realtime-client first. `@priemskiyyy/simulcast/mock` exports `createMockAdapter`, a deterministic adapter that records every connection and subscription and exposes the observers the runtime handed it. Calling those observers is exactly what a provider would do, so tests run the real client and the real hooks with no SDK and no network.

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

Run component tests in a DOM environment such as Vitest's `jsdom`. The type arguments are the native connection, publication and subscription types of the adapter the application registered, in the order `RealtimeClient` carries them; with them the mock's client satisfies `RealtimeProvider`. An application that does not register its client calls `createMockAdapter()` with none. The recorded observers keep their mock types, so tests emit `native: null` either way.

## Core Patterns

### Read what the runtime asked for

| Field                      | Holds                                                                                |
| -------------------------- | ------------------------------------------------------------------------------------ |
| `connections`              | every session `connect()` opened, in order                                           |
| `connection.subscriptions` | every native subscription requested on it, including released ones                   |
| `connection.observer`      | `state(state)` and `error({ error })` for the connection                             |
| `subscription.channel`     | the channel name                                                                     |
| `subscription.observer`    | `publication({ data, event?, native })`, `state(state, detail?)`, `error({ error })` |
| `disposeCount`             | how many times the runtime released it                                               |

Guard the recorded objects explicitly, as Setup does. An optional chain such as `connections[0]?.subscriptions[0]?.observer.publication(...)` silently skips the publication when setup never subscribed, and the test passes for the wrong reason.

### Test code outside components with the client alone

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

`onConnect` and `onSubscribe` run inside `connect` and `subscribe`, which is how real SDKs report their first state before returning. Throw from one to model a provider that fails while creating the resource: the runtime rolls back, the mock records nothing, and the error reaches the caller. Status and connection hooks update synchronously; wrap observer calls in `act()` when React renders the result. Report a recovered resubscription with `subscription.observer.state("subscribed", { recovered: true })`, and a rejected channel with `subscription.observer.error({ error })` followed by `state("unsubscribed")`.

### Prove late callbacks are ignored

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

The mock never guards its observers, so a test can emit after disposal, twice, or from inside another callback, and check that the application ignores it.

### Choose the right layer

| Layer                           | Verifies                                                    | Does not verify                  |
| ------------------------------- | ----------------------------------------------------------- | -------------------------------- |
| Mock adapter                    | UI updates, parsing, event routing, cleanup, late callbacks | an SDK or a network protocol     |
| Real SDK with controlled events | the adapter's state mapping and SDK lifecycle               | a real server                    |
| Local server                    | authentication, delivery, reconnects, cleanup               | a hosted vendor's exact behavior |
| Hosted service                  | one deployed service                                        | anything without credentials     |

A passing mock test is not evidence that a hosted connection works.

## Common Mistakes

### HIGH: Mocking the hooks or the client

`vi.mock("@priemskiyyy/simulcast-react")` replaces exactly what needs testing: subscription ownership, parsing, the handler's latest values and cleanup on unmount. Render the real provider with a mock adapter. Source: docs/testing.md.

### HIGH: Optional chaining the recorded observer

`connections[0]?.subscriptions[0]?.observer.publication(...)` does nothing when no subscription exists, so an assertion that nothing rendered passes even though the component never subscribed. Throw when the recorded object is missing. Source: docs/testing.md#a-component-test.

### HIGH: Counting `subscriptions` as active subscriptions

`connection.subscriptions` keeps released subscriptions. After a channel change or a re-subscribe, assert on `disposeCount === 0` entries, not on the array length. Source: src/mock/createMockAdapter.ts.

### MEDIUM: A mock without the registered types

In an application that registered its client, `new RealtimeClient({ adapter: createMockAdapter().adapter })` does not satisfy `RealtimeProvider`'s `client` type. Pass the registered adapter's three native types to `createMockAdapter`; do not cast. Source: docs/testing.md#registered-applications.

### MEDIUM: Observer calls outside `act()`

Updates fired from a test outside `act()` produce React warnings and assertions against a stale render. Wrap every observer call that changes what a component renders. Source: docs/testing.md#driving-state.

### MEDIUM: BroadcastChannel or a real SDK in unit tests

They are asynchronous and environment-dependent; the mock delivers synchronously and records disposal. Keep real transports for integration tests. Source: docs/testing.md#choose-the-right-test-layer.

## Completion

- Each test triggers the behavior through a recorded observer that it first proved exists.
- Unmount and cleanup assertions check `disposeCount === 1` on every subscription and connection the test created.
- The suite contains no mocks of Simulcast modules.
