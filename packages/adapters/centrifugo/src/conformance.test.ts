import { testRealtimeAdapter } from "@priemskiyyy/simulcast/testing";
import { Centrifuge, State } from "centrifuge";
import { centrifugo } from "src/centrifugo";
import { beforeEach, vi } from "vitest";

beforeEach(() => {
  vi.spyOn(Centrifuge.prototype, "connect").mockImplementation(function (
    this: Centrifuge,
  ) {
    this.state = State.Connecting;
    this.emit("state", {
      oldState: State.Disconnected,
      newState: State.Connecting,
    });
  });
});

testRealtimeAdapter({
  name: "centrifugo",
  createAdapter: () =>
    centrifugo({ transport: "ws://localhost:8000/connection/websocket" }),
  publish: (connection, channel, data) => {
    const subscription = connection.native.getSubscription(channel);

    if (subscription !== null) {
      subscription.emit("publication", { channel, data });
    }
  },
});
