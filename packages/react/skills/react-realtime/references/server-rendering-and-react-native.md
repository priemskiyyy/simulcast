# Render on the server and pause in React Native

Use this for server-rendered applications and for React Native apps that go to the background.

- The published bundle starts with `"use client"`, so server component trees can import the provider. The provider and the hooks run in client components.
- On the server and in the first hydration render, the hooks return their idle values. `useConnectionState()` is `"disconnected"`. `useChannelStatus()` is `detached`. The native hooks are `null`. The connection starts after hydration.
- In React Native, pause the session in the background with `session={{ enabled: appState === "active" }}`. Refetch when the app returns, because messages sent while it was inactive are not delivered.
- Read `AppState` through `useSyncExternalStore`: subscribe with `AppState.addEventListener("change", ...)` and take the snapshot from `AppState.currentState`. Do not copy it into `useState` from an effect.
