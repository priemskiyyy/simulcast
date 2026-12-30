// Mistakes that a test has to notice. Each one is a single place in the code, and says what goes wrong for a user.

const CHANNELS = "packages/core/src/utils/RealtimeChannels.ts";
const CLIENT = "packages/core/src/utils/RealtimeClient.ts";
const SCOPE = "packages/core/src/utils/internal/ResourceScope.ts";
const STORE = "packages/core/src/utils/internal/ValueStore.ts";
const DIAGNOSTICS = "packages/core/src/utils/internal/Diagnostics.ts";
const ADAPTER = "packages/core/src/utils/createRealtimeAdapter.ts";

const core = [
  {
    file: CHANNELS,
    describes: "a consumer that left still hears the publication",
    find: "if (!channel.consumers.publications.has(consumer)) {",
    replace: "if (false) {",
  },
  {
    file: CHANNELS,
    describes: "delivery goes on after the channel was closed",
    find: `    for (const consumer of [...channel.consumers.publications]) {
      if (!scope.isActive()) {`,
    replace: `    for (const consumer of [...channel.consumers.publications]) {
      if (false) {`,
  },
  {
    file: CHANNELS,
    describes: "a handler that throws stops the others",
    find: "invokeIsolated(() => consumer.handle(publication));",
    replace: "consumer.handle(publication);",
  },
  {
    file: CHANNELS,
    describes: "a consumer that joins during a delivery hears it too",
    find: "for (const consumer of [...channel.consumers.publications]) {",
    replace: "for (const consumer of channel.consumers.publications) {",
  },
  {
    file: CHANNELS,
    describes: "a closed channel keeps its old error",
    find: "channel.status.install(DETACHED_CHANNEL_STATUS);",
    replace:
      "channel.status.install({ ...DETACHED_CHANNEL_STATUS, error: channel.status.get().error });",
  },
  {
    file: CHANNELS,
    describes: "a closed channel keeps its native subscription",
    find: "const notifyNative = channel.native.install(null);",
    replace: "const notifyNative = () => {};",
  },
  {
    file: CHANNELS,
    describes: "the native subscription is never closed",
    find: "scope.addCleanup(subscription.dispose);",
    replace: "",
  },
  {
    file: CHANNELS,
    describes: "a late state of a closed subscription counts",
    find: `state: (state, detail = { recovered: false }) => {
            if (!scope.isActive()) {`,
    replace: `state: (state, detail = { recovered: false }) => {
            if (false) {`,
  },
  {
    file: CHANNELS,
    describes: "a late error of a closed subscription counts",
    find: `error: (error) => {
            if (!scope.isActive()) {`,
    replace: `error: (error) => {
            if (false) {`,
  },
  {
    file: CHANNELS,
    describes: "a repeated state notifies again",
    find: "current.state === next.state &&",
    replace: "false &&",
  },
  {
    file: CHANNELS,
    describes: "subscribing forgets the error",
    find: "return { state, error, recovered: false };",
    replace: "return { state, error: null, recovered: false };",
  },
  {
    file: CHANNELS,
    describes: "nobody hears that the provider replayed the gap",
    find: "return { state, error: null, recovered };",
    replace: "return { state, error: null, recovered: false };",
  },
  {
    file: CHANNELS,
    describes:
      "a listener of the diagnostics hears of a channel before it changed",
    find: `            this.#diagnostics.record("channel", "state", state, channel.name);
            notify();`,
    replace: `            this.#diagnostics.record("channel", "state", state, channel.name);
            channel.status.set(getReportedStatus(state, detail, channel.status.get()));`,
  },
  {
    file: CHANNELS,
    describes:
      "an error of the last session reaches the channel of the next one",
    find: `            this.#diagnostics.record("channel", "error", error, channel.name);
            notify();`,
    replace: `            this.#diagnostics.record("channel", "error", error, channel.name);
            channel.status.set({ ...channel.status.get(), error });`,
  },
  {
    file: CHANNELS,
    describes:
      "a channel that is used again while it closes says that it is detached",
    find: `      notifyNative();
      notifyStatus();`,
    replace: `      notifyNative();
      notifyStatus();
      channel.status.set(DETACHED_CHANNEL_STATUS);`,
  },
  {
    file: CHANNELS,
    describes: "a channel is told as added before anybody holds it",
    find: `    const channel = this.#getOrCreateChannel(name);
    const consumer = new ResourceScope();`,
    replace: `    const channel = this.#getOrCreateChannel(name);
    if (isAdded) {
      this.#diagnostics.record("runtime", "channel.added", {}, name);
    }
    const consumer = new ResourceScope();`,
  },
  {
    file: CHANNELS,
    describes: "a channel may open a second time while it still opens",
    find: 'progress === "opening" && isSameSession',
    replace: "false",
  },
  {
    file: CHANNELS,
    describes: "a consumer that came while the channel closed waits for ever",
    find: "invokeIsolated(() => this.#subscribe(channel));",
    replace: "",
  },
  {
    file: CHANNELS,
    describes: "a provider that refused is asked again at once",
    find: 'if (progress === "refused") {',
    replace: "if (false) {",
  },
  {
    file: CHANNELS,
    describes: "a subscription that was closed while it opened is exposed",
    find: `        try {
          subscription.dispose();
        } finally {
          detach();
        }

        return;`,
    replace: "subscription.dispose(); detach();",
  },
  {
    file: CHANNELS,
    describes: "a channel that nobody uses stays in the inspector",
    find: "this.#channels.delete(channel.name);",
    replace: "",
  },
  {
    file: CLIENT,
    describes: "the connection is never closed",
    find: "scope.addCleanup(connection.dispose);",
    replace: "",
  },
  {
    file: CLIENT,
    describes: "a new session leaves the old one open",
    find: "previous.scope.dispose();",
    replace: "",
  },
  {
    file: CLIENT,
    describes: "the old session writes its end over the state of the new one",
    find: "if (this.#sessions !== id) {",
    replace: "if (false) {",
  },
  {
    file: CLIENT,
    describes: "a listener that ends the session is left with its last state",
    find: `          this.#diagnostics.record("connection", "state", state);
          notify();`,
    replace: `          this.#diagnostics.record("connection", "state", state);
          this.#connection.set(state);`,
  },
  {
    file: CLIENT,
    describes: "a late state of an old session counts",
    find: `state: (state) => {
          if (!scope.isActive()) {`,
    replace: `state: (state) => {
          if (false) {`,
  },
  {
    file: CLIENT,
    describes: "channels that were there before the session are not opened",
    find: "this.#channels.subscribeAll();",
    replace: "",
  },
  {
    file: CLIENT,
    describes: "native hands out the client of a session that is over",
    find: "if (!session.scope.isActive()) {",
    replace: "if (false) {",
  },
  {
    file: SCOPE,
    describes: "one failed cleanup prevents the rest",
    find: "const errors = [...this.#cleanups].reverse().flatMap(captureError);",
    replace:
      "const errors: unknown[] = []; [...this.#cleanups].reverse().forEach((cleanup) => cleanup());",
  },
  {
    file: SCOPE,
    describes: "cleanups run in the order in which they were added",
    find: ".reverse()",
    replace: "",
  },
  {
    file: SCOPE,
    describes: "a failed setup keeps what it had opened",
    find: "[error, ...captureError(this.dispose)],",
    replace: "[error],",
  },
  {
    file: STORE,
    describes: "an old value is announced after a newer one",
    find: "if (snapshot !== this.#snapshot) {",
    replace: "if (false) {",
  },
  {
    file: STORE,
    describes: "a listener that stopped is told once more",
    find: "if (!this.#listeners.has(listener)) {",
    replace: "if (false) {",
  },
  {
    file: DIAGNOSTICS,
    describes: "the inspector shows an old snapshot",
    find: `  changed = () => {
    this.#snapshot = undefined;`,
    replace: "  changed = () => {",
  },
  {
    file: DIAGNOSTICS,
    describes: "every change is told on its own, and not once for each turn",
    find: "if (this.#scheduled) {",
    replace: "if (false) {",
  },
  {
    file: ADAPTER,
    describes: "an adapter speaks after it was disposed",
    find: `publication: (publication) => {
              if (released || disposed) {`,
    replace: `publication: (publication) => {
              if (false) {`,
  },
  {
    file: ADAPTER,
    describes: "a connection closes without its subscriptions",
    find: "...[...owned].flatMap((subscription) =>",
    replace: "...[].flatMap((subscription: { dispose: () => void }) =>",
  },
  {
    file: ADAPTER,
    describes: "a subscription can be opened on a closed connection",
    find: `        if (disposed) {
          throw new Error(`,
    replace: `        if (false) {
          throw new Error(`,
  },
  {
    file: ADAPTER,
    describes:
      "a subscription that arrives after its connection has ended stays open",
    find: `          released = true;
          subscription.dispose();
          return owner;`,
    replace: "          return owner;",
  },
  {
    file: "packages/core/src/utils/createChannelEventMatcher.ts",
    describes: "an event of another type reaches the handler",
    find: "event.eventType !== eventType",
    replace: "false",
  },
];

const bindings = [
  {
    file: "packages/react/src/hooks/useChannel.ts",
    describes: "React listens although it is not enabled",
    find: "if (!enabled) {",
    replace: "if (false) {",
  },
  {
    file: "packages/react/src/hooks/useChannel.ts",
    describes: "React stays on the old channel",
    find: "[client, channel, enabled]",
    replace: "[client, enabled]",
  },
  {
    file: "packages/react/src/hooks/internal/useObservableValue.ts",
    describes: "React never calls onChange",
    find: "return value.subscribe(() => handleChange(value));",
    replace: "return undefined;",
  },
  {
    file: "packages/vue/src/composables/useChannel.ts",
    describes: "Vue never leaves a channel",
    find: "onWatcherCleanup(\n          current.channel(name)",
    replace: "((leave) => leave)(\n          current.channel(name)",
  },
  {
    file: "packages/vue/src/composables/useChannel.ts",
    describes: "Vue hands a message of the last room to the next one",
    find: "if (!isEnabled() || toValue(channel) !== name) {",
    replace: "if (!isEnabled()) {",
  },
  {
    file: "packages/vue/src/composables/useChannel.ts",
    describes: "Vue hands a message to a handler that has just stopped",
    find: "if (!isEnabled() || toValue(channel) !== name) {",
    replace: "if (toValue(channel) !== name) {",
  },
  {
    file: "packages/vue/src/composables/internal/useObservableValue.ts",
    describes: "a late hydration starts from the live value",
    find: "isHydrating() ? serverValue : observable().get()",
    replace: "observable().get()",
  },
  {
    file: "packages/vue/src/composables/internal/useObservableValue.ts",
    describes: "a component that mounts starts from the server's value",
    find: "isHydrating() ? serverValue : observable().get()",
    replace: "serverValue",
  },
  {
    file: "packages/vue/src/composables/internal/useObservableValue.ts",
    describes: "Vue shows the value of the old client",
    find: "        value.value = current.get();\n        onWatcherCleanup(",
    replace: "        onWatcherCleanup(",
  },
  {
    file: "packages/vue/src/components/RealtimeProvider.ts",
    describes: "Vue connects a session that is not enabled",
    find: "if (!enabled) {",
    replace: "if (false) {",
  },
  {
    file: "packages/solid/src/primitives/useChannel.ts",
    describes: "Solid never leaves a channel",
    find: "onCleanup(untrack(() => current.subscribe(handlePublication)));",
    replace: "current.subscribe(handlePublication);",
  },
  {
    file: "packages/solid/src/primitives/internal/useObservableValue.ts",
    describes: "Solid shows the value of the old client",
    find: "    setValue(() => current.get());\n    onCleanup(",
    replace: "    onCleanup(",
  },
  {
    file: "packages/solid/src/components/RealtimeProvider.ts",
    describes: "Solid keeps the session when its ID changes",
    find: "on([client, id, enabled]",
    replace: "on([client, () => undefined, enabled]",
  },
  {
    file: "packages/svelte/src/utilities/useChannel.svelte.ts",
    describes: "Svelte listens although it is not enabled",
    find: "if (!enabled) {",
    replace: "if (false) {",
  },
  {
    file: "packages/svelte/src/utilities/internal/useObservableValue.svelte.ts",
    describes: "Svelte shows the value of the old client",
    find: "    value = current.get();\n\n    return",
    replace: "    return",
  },
  {
    file: "packages/svelte/src/components/RealtimeProvider.svelte",
    describes: "Svelte keeps the session when its ID changes",
    find: "enabled ? { client, id } : null",
    replace: "enabled ? { client } : null",
  },
];

const reentrant = [
  {
    file: "packages/react/src/hooks/useChannel.ts",
    describes: "React hands a message of the last room to the next one",
    find: "source.channel !== channel ||",
    replace: "",
  },
  {
    file: "packages/react/src/hooks/useChannel.ts",
    describes: "React hands a message for the last account to the next one",
    find: "!isSessionShown()",
    replace: "false",
  },
  {
    file: "packages/react/src/hooks/useChannel.ts",
    describes: "React hands a message of the last client to the next one",
    find: "source.client !== client ||",
    replace: "",
  },
  {
    file: "packages/react/src/hooks/useChannel.ts",
    describes:
      "React hands a message to a handler that is not enabled any more",
    find: "!enabled ||",
    replace: "",
  },
  {
    file: "packages/react/src/context/RealtimeProvider.tsx",
    describes: "React tells the next account nothing",
    find: "running.current = { id, enabled };",
    replace: "",
  },
  {
    file: "packages/react/src/context/RealtimeProvider.tsx",
    describes: "React hands a message to somebody who has signed out",
    find: "running.current.id === id && running.current.enabled === enabled",
    replace: "running.current.id === id",
  },
  {
    file: "packages/svelte/src/utilities/useChannel.svelte.ts",
    describes: "Svelte hands a message of the last room to the next one",
    find: "if (!enabled || source !== name) {",
    replace: "if (!enabled) {",
  },
  {
    file: "packages/svelte/src/utilities/useChannel.svelte.ts",
    describes: "Svelte hands a message to a handler that has just stopped",
    find: "if (!enabled || source !== name) {",
    replace: "if (source !== name) {",
  },
  {
    file: "packages/solid/src/primitives/useChannel.ts",
    describes: "Solid follows what a listener reads",
    find: "untrack(() => current.subscribe(handlePublication))",
    replace: "current.subscribe(handlePublication)",
  },
  {
    file: "packages/svelte/src/components/RealtimeProvider.svelte",
    describes: "Svelte connects again when a listener's prop changes",
    find: "return untrack(active.client.connect);",
    replace: "return active.client.connect();",
  },
];

const adapter = (name, file = name) =>
  `packages/adapters/${name}/src/${file}.ts`;

const adapters = [
  {
    file: adapter("ably"),
    describes: "Ably keeps its listener after the channel was left",
    find: "channel.unsubscribe(handleMessage);",
    replace: "",
  },
  {
    file: adapter("ably"),
    describes: "Ably reports a state that did not change",
    find: "if (change.current === change.previous) {",
    replace: "if (false) {",
  },
  {
    file: adapter("broadcast-channel", "broadcastChannel"),
    describes: "a BroadcastChannel stays open",
    find: "channel.close();",
    replace: "",
  },
  {
    file: adapter("broadcast-channel", "broadcastChannel"),
    describes: "BroadcastChannel ignores the prefix",
    find: "`${prefix}${name}`",
    replace: "name",
  },
  {
    file: adapter("centrifugo"),
    describes: "Centrifugo claims that every gap was replayed",
    find: "recovered: wasRecovering && recovered",
    replace: "recovered: true",
  },
  {
    file: adapter("centrifugo"),
    describes: "a Centrifugo subscription stays registered",
    find: "client.removeSubscription(subscription);",
    replace: "",
  },
  {
    file: adapter("centrifugo"),
    describes: "a channel waits for a connection that is over",
    find: `    CONNECTION_STATES[client.state] === "disconnected"
      ? "unsubscribed"`,
    replace: `    CONNECTION_STATES[client.state] === "disconnected"
      ? "subscribing"`,
  },
  {
    file: adapter("centrifugo"),
    describes: "a channel does not say that its connection is back",
    find: '  client.on("state", handleConnectionState);\n',
    replace: "",
  },
  {
    file: adapter("mqtt"),
    describes: "a filter that is asked for without a connection is lost",
    find: 'if (outcome === "waiting") {',
    replace: "if (false) {",
  },
  {
    file: adapter("mqtt"),
    describes: "a channel is said to be subscribed that nobody asked for again",
    find: "if (client.options.resubscribe === false) {",
    replace: "if (false) {",
  },
  {
    file: adapter("mqtt"),
    describes: "a connection that breaks is taken for the answer of the broker",
    find: "if (error !== null && !client.connected && isReconnecting(client)) {",
    replace: "if (false) {",
  },
  {
    file: adapter("mqtt"),
    describes: "without retries a lost connection is waited for",
    find: "if (error !== null && !client.connected && isReconnecting(client)) {",
    replace: "if (error !== null && !client.connected) {",
  },
  {
    file: adapter("mqtt"),
    describes: "a filter that mqtt.js still remembers is not asked for again",
    find: "    filters.resubscribe = true;\n",
    replace: "",
  },
  {
    file: adapter("phoenix"),
    describes: "a connection that the server ended is waited for",
    find: "isOver = code === NORMAL_CLOSE;",
    replace: "isOver = false;",
  },
  {
    file: adapter("phoenix"),
    describes:
      "a channel that the server closed comes back with the connection",
    find: 'if (!isOver() || channel.state === "closed") {',
    replace: "if (!isOver()) {",
  },
  {
    file: adapter("phoenix"),
    describes: "a channel does not say that its connection is back",
    find: "      isEnded = false;\n      reportWaiting();",
    replace: "      isEnded = false;",
  },
  {
    file: adapter("phoenix"),
    describes: "the timeout of a join without a name throws",
    find: "if (event === null || isProtocolEvent(event)) {",
    replace: "if (isProtocolEvent(event!)) {",
  },
  {
    file: adapter("pusher"),
    describes: "a channel waits for a connection that is over",
    find: 'CONNECTION_STATES[current] === "disconnected"\n    ? "unsubscribed"',
    replace:
      'CONNECTION_STATES[current] === "disconnected"\n    ? "subscribing"',
  },
  {
    file: adapter("pusher"),
    describes: "a refused channel waits again when the connection breaks",
    find: 'if (isRefused || current === "connected") {',
    replace: 'if (current === "connected") {',
  },
  {
    file: adapter("mqtt"),
    describes: "MQTT hears a filter that the broker rejected",
    find: 'if (outcome === "rejected") {',
    replace: "if (false) {",
  },
  {
    file: adapter("mqtt"),
    describes:
      "MQTT hands every copy of a message to every channel that matches",
    find: "if (!isMeantFor(options, packet)) {",
    replace: "if (false) {",
  },
  {
    file: adapter("mqtt"),
    describes: "a broker that knows no identifiers is given one",
    find: "properties?.subscriptionIdentifiersAvailable !== false",
    replace: "true",
  },
  {
    file: adapter("mqtt"),
    describes: "a refusal of MQTT 5 is taken for a grant",
    find: "grant.qos >= FIRST_REFUSAL",
    replace: "grant.qos === FIRST_REFUSAL",
  },
  {
    file: "packages/adapters/mqtt/src/utils/matchesTopic.ts",
    describes: "a shared subscription hears nothing",
    find: 'channel.replace(SHARED, "")',
    replace: "channel",
  },
  {
    file: adapter("mqtt"),
    describes: "MQTT hands every topic to every channel",
    find: "if (!matchesTopic(filter, topic)) {",
    replace: "if (false) {",
  },
  {
    file: adapter("partykit"),
    describes: "a room without retries left is still subscribing",
    find: "socket.shouldReconnect && hasRetriesLeft",
    replace: "socket.shouldReconnect",
  },
  {
    file: adapter("partykit"),
    describes: "a room socket stays open",
    find: "socket.close();",
    replace: "",
  },
  {
    file: adapter("phoenix"),
    describes: "Phoenix protocol frames arrive as publications",
    find: "if (event === null || isProtocolEvent(event)) {",
    replace: "if (event === null) {",
  },
  {
    file: adapter("phoenix"),
    describes: "a Phoenix channel is never left",
    find: "channel.leave();",
    replace: "",
  },
  {
    file: adapter("pusher"),
    describes: "Pusher protocol events arrive as publications",
    find: 'if (event.startsWith("pusher:")) {',
    replace: "if (false) {",
  },
  {
    file: adapter("pusher"),
    describes: "nobody hears that Pusher lost the connection",
    find: "    report(getWaitingState(current));",
    replace: "",
  },
  {
    file: adapter("socketio"),
    describes: "a Socket.IO event is heard after it was left",
    find: "socket.off(event, handleEvent);",
    replace: "",
  },
  {
    file: adapter("socketio"),
    describes: "a Socket.IO socket without reconnecting is still connecting",
    find: "socket.active && socket.io.reconnection()",
    replace: "true",
  },
  {
    file: adapter("sse"),
    describes: "a stream stays open",
    find: "source.close();",
    replace: "",
  },
  {
    file: adapter("sse"),
    describes: "a stream that the browser gave up is still subscribing",
    find: 'source.readyState === source.CLOSED ? "unsubscribed" : "subscribing"',
    replace: '"subscribing"',
  },
  {
    file: adapter("supabase"),
    describes: "a Supabase channel stays with the client",
    find: "client.removeChannel(channel).catch(ignoreRejection);",
    replace: "",
  },
  {
    file: adapter("supabase"),
    describes: "a closed Supabase connection is opened again by a channel",
    find: "  channel.subscribe((status, error) => {",
    replace: `  observer.state("subscribing");
  channel.subscribe((status, error) => {`,
  },
  {
    file: adapter("supabase"),
    describes: "nobody hears why a Supabase channel failed",
    find: "if (error !== undefined) {",
    replace: "if (false) {",
  },
  {
    file: adapter("websocket"),
    describes: "a new WebSocket forgets the channels",
    find: `            send(protocol.subscribe(channel));
            channelObserver.state("subscribed");`,
    replace: 'channelObserver.state("subscribed");',
  },
  {
    file: adapter("websocket"),
    describes: "a WebSocket channel is asked for twice",
    find: "const waiting = [...channels];",
    replace: "const waiting = channels;",
  },
  {
    file: adapter("websocket"),
    describes: "a WebSocket channel that was left is asked for",
    find: "if (channels.get(channel) !== channelObserver) {",
    replace: "if (false) {",
  },
  {
    file: adapter("websocket"),
    describes:
      "a WebSocket session that ended with its delay asks for an address",
    find: `          // The application can end the connection while it is asked for the delay.
          if (disposed) {`,
    replace: "          if (false) {",
  },
  {
    file: adapter("websocket"),
    describes: "a WebSocket session that ended with its address connects again",
    find: `        // The application can end the connection while it is asked for the address.
        if (disposed) {`,
    replace: "        if (false) {",
  },
  {
    file: adapter("websocket"),
    describes: "a closed WebSocket session connects again",
    find: "clearTimeout(timer);",
    replace: "",
  },
];

const tools = [
  {
    file: "packages/devtools/src/utils/inspectContext.ts",
    describes: "the inspector shows a payload although capture is off",
    find: "if (!capturePayloads && isPayload) {",
    replace: "if (false) {",
  },
  {
    file: "packages/devtools/src/utils/inspectContext.ts",
    describes: "the inspector shows a token",
    find: "/token|authorization|password|secret|cookie/i",
    replace: "/nothing/",
  },
  {
    file: "packages/codegen/src/utils/writeGeneratedFiles.ts",
    describes: "codegen overwrites a file that somebody wrote",
    find: "if (!current.startsWith(GENERATED_HEADER)) {",
    replace: "if (false) {",
  },
  {
    file: "packages/codegen/src/utils/writeGeneratedFiles.ts",
    describes: "check writes files",
    find: "if (check) {",
    replace: "if (false) {",
  },
];

export const mutants = [
  ...core,
  ...bindings,
  ...reentrant,
  ...adapters,
  ...tools,
];
