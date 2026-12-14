---
name: realtime-devtools
description: "Use when inspecting or debugging a Simulcast application's
  realtime traffic with @priemskiyyy/simulcast-devtools: mounting the
  inspector in React, Vue, Solid, Svelte or without a framework, adding it to
  TanStack Devtools, embedding the panel in a page of your own, capturing and
  redacting payloads, and reading channel listener counts and the timeline
  to find why a message is missing. Not for diagnostics without a DOM, such
  as React Native (realtime-client)."
metadata:
  purpose: "Teach how to mount the inspector without changing the application's realtime behavior, and how to read it to locate a missing message: demand, channel state, connection and parsing."
  type: core
  library: "@priemskiyyy/simulcast-devtools"
  library_version: "0.4.0"
sources:
  - src/SimulcastDevtools.ts
  - src/SimulcastDevtoolsPanel.ts
  - src/simulcastDevtoolsPlugin.ts
  - src/react.ts
  - src/svelte.ts
  - src/utils/inspectContext.ts
  - priemskiyyy/simulcast:docs/devtools.md
  - priemskiyyy/simulcast:docs/client.md
requires:
  - "@priemskiyyy/simulcast#realtime-client"
---

# Realtime devtools

This skill builds on `@priemskiyyy/simulcast#realtime-client`. The inspector shows the connection, every channel with registered listeners, and a timeline of adapter and runtime events. It renders in a shadow root and only reads `client.diagnostics`, so opening it never subscribes to a channel or keeps one alive.

## Rules

- Render the framework wrapper inside `RealtimeProvider`, behind the bundler's development flag (Setup).
- Pass the client explicitly when the inspector lives outside the provider, as with the TanStack plugin or the core class ("Add it to TanStack Devtools").
- Pair every `mount` of the core class with `unmount` ("Mount without a framework").
- Keep payload capture off unless a debugging session needs it ("Capture payloads only when you need them").
- Follow the missing-message steps in order: demand, state, timeline, then the handler ("Find a missing message").

## Setup

```tsx
// src/Application.tsx
/// <reference types="vite/client" />
import type { ReactNode } from "react";
import { RealtimeProvider } from "@priemskiyyy/simulcast-react";
import { SimulcastDevtools } from "@priemskiyyy/simulcast-devtools/react";
import { realtime } from "src/realtime";

type ApplicationProps = { children: ReactNode };

export const Application = ({ children }: ApplicationProps) => (
  <RealtimeProvider client={realtime}>
    {children}
    {import.meta.env.DEV ? (
      <SimulcastDevtools initialIsOpen={false} maxEvents={500} />
    ) : null}
  </RealtimeProvider>
);
```

- Install `@priemskiyyy/simulcast-devtools` as a dev dependency.
- Render the wrapper inside the provider, behind your bundler's development flag. In Vite that is `import.meta.env.DEV`, typed by `vite/client`.
- The wrapper reads the client from the provider and mounts after hydration.

| Framework | Import                                                                                        |
| --------- | --------------------------------------------------------------------------------------------- |
| React     | `SimulcastDevtools` and `SimulcastDevtoolsPanel` from `@priemskiyyy/simulcast-devtools/react` |
| Vue       | `SimulcastDevtools` from `@priemskiyyy/simulcast-devtools/vue`                                |
| Solid     | `SimulcastDevtools` from `@priemskiyyy/simulcast-devtools/solid`                              |
| Svelte    | `createDevtools()` from `@priemskiyyy/simulcast-devtools/svelte`                              |
| None      | `new SimulcastDevtools({ client })` from `@priemskiyyy/simulcast-devtools`                    |

In Svelte, use the attachment as `<div {@attach devtools}>` in a child of the provider. It needs Svelte 5.29 or later.

Every wrapper takes two options:

- `initialIsOpen` defaults to `false` and applies only on the first visit. Open state, dock and size persist in `localStorage`.
- `maxEvents` defaults to `200` and is clamped between 1 and 1000.

## Core Patterns

### Mount without a framework

Use this in applications without a binding, or to control mounting yourself.

```ts
// src/devtools.ts
import { SimulcastDevtools } from "@priemskiyyy/simulcast-devtools";
import { realtime } from "src/realtime";

export const mountDevtools = () => {
  const devtools = new SimulcastDevtools({ client: realtime });
  const host = document.body.appendChild(document.createElement("div"));

  devtools.mount(host);

  return () => {
    devtools.unmount();
    host.remove();
  };
};
```

- A second `mount` call throws `Simulcast devtools are already mounted. Call unmount() first.`
- Recorded events survive `unmount` and reappear on the next mount.
- `setClient(client)` follows an application that replaces its client, and `setMaxEvents(n)` resizes the history.

### Add it to TanStack Devtools

Use this when the application already shows TanStack Devtools.

```tsx
// src/Devtools.tsx
import { TanStackDevtools } from "@tanstack/react-devtools";
import { simulcastDevtoolsPlugin } from "@priemskiyyy/simulcast-devtools/react";
import { realtime } from "src/realtime";

export const Devtools = () => (
  <TanStackDevtools plugins={[simulcastDevtoolsPlugin({ client: realtime })]} />
);
```

- The TanStack shell usually renders outside `RealtimeProvider`, so the plugin takes the client directly.
- Vue, Solid, Svelte and plain TypeScript pass `simulcastDevtoolsPlugin` from the package root to `TanStackDevtoolsCore`.
- Closing the tab unmounts the inspector and stops recording.
- To embed the inspector in a page of your own, use `SimulcastDevtoolsPanel`. It mounts with `mount(container, { theme })` and has no launcher or docking.

### Find a missing message

Use these steps, in order, when a publication never reaches the UI.

1. Find the channel in the sidebar. If it is missing or shows no publication listeners, nothing demands it. Only `useChannel`, `useChannelDemand` or `channel(name).subscribe` create demand; status observers do not.
2. Read its state:
   - `detached` with listeners means there is no active session, so check the provider's `session.enabled`.
   - `subscribing` means the provider is still trying.
   - `subscribed` means the provider is delivering, so go on to the timeline.
   - `unsubscribed` means the provider stopped and will not resume the channel. With an error, it rejected the channel, usually for authorization. Without one, the server ended the subscription or the transport stopped reconnecting, so read the timeline.
3. Filter the timeline to the channel. Connection events stay visible, since a disconnect often explains a stalled channel.
4. If publications arrive but the UI does not change, the handler or parser is failing. Parser errors surface in the global error handler, not here. For event maps, check that the provider sets `event` or that the hook has a `decode`.

### Capture payloads only when you need them

Use this when a debugging session needs the publication data.

- Payload capture is off initially. Turning it on in the panel records `data` for later events.
- Properties are replaced with `[Redacted]` when their names contain one of these words:
  - `token`
  - `authorization`
  - `password`
  - `secret`
  - `cookie`
- Other sensitive fields are recorded as they are.
- Contexts are copied into bounded text when captured, so history holds no SDK objects.

### Read diagnostics without a DOM

Use this in React Native and other environments without a DOM, where the inspector does not run.

Read the same data from `realtime.diagnostics`: `get()` and `subscribe()` for snapshots, and `events.subscribe()` for the event stream (realtime-client).

## Common Mistakes

### HIGH: Rendering the wrapper outside the provider

Wrong:

```tsx
/// <reference types="vite/client" />
import type { ReactNode } from "react";
import { RealtimeProvider } from "@priemskiyyy/simulcast-react";
import { SimulcastDevtools } from "@priemskiyyy/simulcast-devtools/react";
import { realtime } from "src/realtime";

type ApplicationProps = { children: ReactNode };

export const Application = ({ children }: ApplicationProps) => (
  <>
    <RealtimeProvider client={realtime}>{children}</RealtimeProvider>
    {import.meta.env.DEV ? <SimulcastDevtools /> : null}
  </>
);
```

Correct:

```tsx
// src/Application.tsx
/// <reference types="vite/client" />
import type { ReactNode } from "react";
import { RealtimeProvider } from "@priemskiyyy/simulcast-react";
import { SimulcastDevtools } from "@priemskiyyy/simulcast-devtools/react";
import { realtime } from "src/realtime";

type ApplicationProps = { children: ReactNode };

export const Application = ({ children }: ApplicationProps) => (
  <RealtimeProvider client={realtime}>
    {children}
    {import.meta.env.DEV ? (
      <SimulcastDevtools initialIsOpen={false} maxEvents={500} />
    ) : null}
  </RealtimeProvider>
);
```

`<SimulcastDevtools />` from a framework entry point reads the provider's client. Rendered beside `RealtimeProvider` instead of inside it, it throws the binding's provider-missing error, such as `Simulcast hooks must be used within a RealtimeProvider.` Move it inside, or use the TanStack plugin or the core class with an explicit client. Source: src/react.ts.

### HIGH: Mounting the core class twice

Wrong:

```ts
import { SimulcastDevtools } from "@priemskiyyy/simulcast-devtools";
import { realtime } from "src/realtime";

const devtools = new SimulcastDevtools({ client: realtime });

export const showDevtools = (host: HTMLElement) => {
  devtools.mount(host);
};
```

Correct:

```ts
import { SimulcastDevtools } from "@priemskiyyy/simulcast-devtools";
import { realtime } from "src/realtime";

const devtools = new SimulcastDevtools({ client: realtime });

export const showDevtools = (host: HTMLElement) => {
  devtools.mount(host);

  return () => devtools.unmount();
};
```

The second `showDevtools` call in the Wrong version throws, because nothing unmounted the first. Pair every `mount` with `unmount`, as in "Mount without a framework". Source: src/SimulcastDevtools.ts.

### MEDIUM: Expecting devtools to explain a channel nothing demands

A screen that only reads `useChannelStatus` shows its channel `detached` in devtools, correctly: the inspector reports demand and never creates it. Add a consumer. Source: docs/devtools.md#inspect-channels.

### MEDIUM: Reading StrictMode's double mount as a reconnect bug

In React development builds with `StrictMode`, the timeline starts with a session start, end and start, because React mounts the provider twice. Production mounts once. Source: docs/devtools.md#record-events.

### MEDIUM: Trusting redaction with payload capture on

Redaction matches property names only. A secret under another name, or inside a string, is recorded and visible to anyone who can open the panel. Keep capture off on shared screens, and keep devtools out of production builds. Source: src/utils/inspectContext.ts.

## Completion

- Run a production build and search its output for `simulcast-devtools`. It should not appear. If it does, put the wrapper behind the development flag.
- Open the inspector on a realtime screen. Each channel the screen uses should appear with the expected number of publication listeners and reach `subscribed`. If one is missing, follow "Find a missing message".
- Check the panel's payload capture toggle. It should be off unless a debugging session needs it. If it is on, turn it off.
