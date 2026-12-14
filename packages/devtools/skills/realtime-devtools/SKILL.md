---
name: realtime-devtools
description: "Use when inspecting or debugging a Simulcast application's
  realtime traffic: mounting the @priemskiyyy/simulcast-devtools inspector
  through the React, Vue, Solid or Svelte wrapper inside RealtimeProvider,
  the framework-free SimulcastDevtools class, the TanStack Devtools plugin,
  SimulcastDevtoolsPanel for a page of your own, payload capture and
  redaction, maxEvents, reading channel listener counts and the timeline to
  find why a message is missing, and core diagnostics where there is no DOM,
  such as React Native."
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

This skill builds on `@priemskiyyy/simulcast#realtime-client`. The inspector shows the connection, every channel with registered listeners, and a timeline of adapter and runtime events. It renders in a shadow root and only reads `client.diagnostics`: opening it never subscribes to a channel or keeps one alive.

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

Install `@priemskiyyy/simulcast-devtools` as a dev dependency and render the wrapper inside the provider, behind your bundler's development flag (`import.meta.env.DEV` in Vite, typed by `vite/client`). The wrapper reads the client from the provider and mounts after hydration.

| Framework | Import                                                                                                                                                      |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| React     | `SimulcastDevtools` and `SimulcastDevtoolsPanel` from `@priemskiyyy/simulcast-devtools/react`                                                               |
| Vue       | `SimulcastDevtools` from `@priemskiyyy/simulcast-devtools/vue`                                                                                              |
| Solid     | `SimulcastDevtools` from `@priemskiyyy/simulcast-devtools/solid`                                                                                            |
| Svelte    | `createDevtools()` from `@priemskiyyy/simulcast-devtools/svelte`, used as `<div {@attach devtools}>` in a child of the provider; needs Svelte 5.29 or later |
| None      | `new SimulcastDevtools({ client })` from `@priemskiyyy/simulcast-devtools`                                                                                  |

Every wrapper takes `initialIsOpen` (default `false`, used only on the first visit; open state, dock and size persist in `localStorage`) and `maxEvents` (default `200`, clamped to 1–1000).

## Core Patterns

### Mount without a framework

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

`mount` throws `Simulcast devtools are already mounted. Call unmount() first.` on a second call. Recorded events survive `unmount` and reappear on the next mount. `setClient(client)` follows an application that replaces its client; `setMaxEvents(n)` resizes the history.

### Add it to TanStack Devtools

```tsx
// src/Devtools.tsx
import { TanStackDevtools } from "@tanstack/react-devtools";
import { simulcastDevtoolsPlugin } from "@priemskiyyy/simulcast-devtools/react";
import { realtime } from "src/realtime";

export const Devtools = () => (
  <TanStackDevtools plugins={[simulcastDevtoolsPlugin({ client: realtime })]} />
);
```

The TanStack shell usually renders outside `RealtimeProvider`, so the plugin takes the client directly. Vue, Solid, Svelte and plain TypeScript pass `simulcastDevtoolsPlugin` from the package root to `TanStackDevtoolsCore`. Closing the tab unmounts the inspector and stops recording. To embed the inspector in a page of your own, use `SimulcastDevtoolsPanel` (`mount(container, { theme })`, no launcher or docking).

### Find a missing message

1. Find the channel in the sidebar. If it is missing or shows no publication listeners, nothing demands it: only `useChannel`, `useChannelDemand` or `channel(name).subscribe` create demand; status observers do not.
2. Read its state. `detached` with listeners means no active session (check the provider's `session.enabled`); `subscribing` means the provider is still trying; `unsubscribed` with an error means the provider rejected it, usually authorization.
3. Filter the timeline to the channel; connection events stay visible, since a disconnect often explains a stalled channel.
4. If publications arrive but the UI does not change, the handler or parser is failing: parser errors surface in the global error handler, not here. For event maps, check the provider sets `event` or the hook has a `decode`.

### Capture payloads only when you need them

Payload capture is off initially; turning it on in the panel records `data` for later events. Properties whose names contain `token`, `authorization`, `password`, `secret` or `cookie` are replaced with `[Redacted]`; other sensitive fields are recorded as they are. Contexts are copied into bounded text when captured, so history holds no SDK objects.

### Without a DOM

The inspector needs a DOM, so it does not run in React Native. Read the same data from `realtime.diagnostics`: `get()` and `subscribe()` for snapshots, `events.subscribe()` for the event stream (realtime-client).

## Common Mistakes

### HIGH: Rendering the wrapper outside the provider

`<SimulcastDevtools />` from a framework entry point reads the provider's client, so rendering it beside `RealtimeProvider` instead of inside throws the binding's provider-missing error, such as `Simulcast hooks must be used within a RealtimeProvider.` Move it inside, or use the TanStack plugin or the core class with an explicit client. Source: src/react.ts.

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

The second `showDevtools` call throws. Pair every `mount` with `unmount`, as in "Mount without a framework". Source: src/SimulcastDevtools.ts.

### MEDIUM: Expecting devtools to explain a channel nothing demands

A screen that only reads `useChannelStatus` shows its channel `detached` in devtools, correctly: the inspector reports demand, it never creates it. Add a consumer. Source: docs/devtools.md#inspect-channels.

### MEDIUM: Reading StrictMode's double mount as a reconnect bug

In React development builds with `StrictMode`, the timeline starts with a session start, end and start: React mounts the provider twice. Production mounts once. Source: docs/devtools.md#record-events.

### MEDIUM: Trusting redaction with payload capture on

Redaction matches property names only. A secret under another name, or inside a string, is recorded and visible to anyone who can open the panel. Keep capture off on shared screens and keep devtools out of production builds. Source: src/utils/inspectContext.ts.

## Completion

- The inspector renders inside the provider (or through the plugin or core class with an explicit client) only in development builds.
- Each channel the screen uses appears with the expected number of publication listeners, and reaches `subscribed`.
- Payload capture stays off unless a debugging session needs it.
