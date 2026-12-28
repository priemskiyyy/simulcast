---
description: "What Simulcast's tests establish, how each law of the runtime is checked, and what has never been run."
---

# What was checked, and what never ran

A green test says something about the place where it ran. This page says where
that was, and which claims rest on reading alone.

## The laws of the runtime

They come from [Client](client.md), [Sessions](sessions.md) and the
[architecture](internals/architecture.md), and are written down in
`packages/core/src/laws` without looking at the code.

| Law                                                                                              | Checked by                                    |
| ------------------------------------------------------------------------------------------------ | --------------------------------------------- |
| Somebody listens and there is a session: one native subscription for the channel. Otherwise none | every short story, long random stories        |
| One native subscription at a time, also while one opens or closes                                | every short story                             |
| Each connection and each subscription is closed once                                             | every short story                             |
| A publication reaches everybody who listens, once and in order, and nobody who has left          | every short story, long random stories        |
| A channel and the connection say what the provider of this session said last                     | every short story, long random stories        |
| A closed channel is `detached`, without an old error                                             | every short story, long random stories        |
| A provider that refuses leaves nothing behind                                                    | long random stories, `RealtimeClient.test.ts` |

A short story is up to three things that an application or a provider does with
one channel, with one or two more done inside of a callback, the listeners of the
diagnostics included, or a provider that throws there. `pnpm test:orders` plays all of them. A long story is up to forty
steps with three channels, compared with a list of who listens.

`pnpm test:mutation` plants one mistake at a time and expects a fixed test to
notice. `pnpm attack` runs all of this at a larger size, every night on GitHub
and whenever you call it.

## Where the adapters ran

| Provider         | The real SDK against                                                                         | Never ran                                                         |
| ---------------- | -------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Centrifugo       | a real server in Docker, three browsers                                                      | Centrifugo PRO, a cluster                                         |
| Pusher           | Soketi in Docker, and a small server of our own                                              | hosted Pusher                                                     |
| Ably             | a small server of our own that speaks the frames of attaching, written from the SDK's source | hosted Ably, delivery through it, continuity after a real gap     |
| Supabase         | the official Realtime server in Docker                                                       | hosted Supabase, Postgres changes, presence                       |
| Socket.IO        | a real server                                                                                | several servers behind one adapter, its own state recovery        |
| Phoenix          | a real Phoenix application in Docker                                                         | a cluster, presence                                               |
| MQTT             | Aedes over TCP                                                                               | WebSocket transport, MQTT 5, a hosted broker such as AWS IoT Core |
| WebSocket        | a `ws` server                                                                                | a deployed Durable Object                                         |
| SSE              | an HTTP server                                                                               | a proxy that buffers                                              |
| PartyKit         | the official local runtime                                                                   | a deployed room                                                   |
| BroadcastChannel | Node's own implementation                                                                    | several tabs of a browser                                         |

## Never ran anywhere

- **React Native on a device or a simulator, and Hermes.** The Expo example is
  typechecked and bundled. Its tests run in Node.
- **A phone that sleeps, changes its network, or is reopened from the
  background.** What the adapters do then is read from the SDKs.
- **Hot reload.** A reloaded module that creates a second client keeps the first
  one connected, unless the application ends its session.
- **Hours of use, load, and memory over time.**

## Known limits

- When Phoenix gives up on a heartbeat and the server still answers the close,
  the connection says `disconnected` until Phoenix has it back, a moment later.
  It closes with the same code as a server that ends a connection for good.
- Supabase closes a socket without channels after about 50 seconds, and opens it
  again with the next channel. The connection says `connecting` in between, so do
  not show that one as a problem while no channel is used.
- A Phoenix or Supabase session that is ended while its SDK is reconnecting can
  open one more socket, in a window of about a second, or for as long as an
  access token is pending.
- Pusher subscribes a channel again after a reconnect if its last consumer left
  before the server had answered. Nobody hears it.

## Ten minutes with a real phone

With the Expo example against your own server:

1. Open the app. Every channel says `subscribed`.
2. Switch to flight mode. The connection says `connecting` within a minute.
3. Switch it off again. Everything is `subscribed`, and one message arrives once.
4. Lock the phone for five minutes and unlock it. The same.
5. Change from Wi-Fi to mobile data while messages arrive. None arrives twice.
6. Sign out while offline, then go online. The server sees no connection.
