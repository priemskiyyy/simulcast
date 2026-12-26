import * as api from "src/index";
import { expect, test } from "vitest";

test("the package exposes the provider and composables without runtime internals", () => {
  expect(Object.keys(api).sort()).toEqual([
    "RealtimeProvider",
    "createChannelEventHooks",
    "useChannel",
    "useChannelDemand",
    "useChannelStatus",
    "useConnectionState",
    "useNativeChannel",
    "useNativeConnection",
    "useRealtimeClient",
  ]);
});
