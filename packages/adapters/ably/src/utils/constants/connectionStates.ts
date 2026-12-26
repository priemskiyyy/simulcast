import type { ConnectionState } from "@priemskiyyy/simulcast";
import type { ConnectionState as AblyConnectionState } from "ably";

// `disconnected` and `suspended` keep retrying on their own; `closed` and `failed` do not.
export const CONNECTION_STATES: Record<AblyConnectionState, ConnectionState> = {
  initialized: "disconnected",
  connecting: "connecting",
  connected: "connected",
  disconnected: "connecting",
  suspended: "connecting",
  closing: "disconnected",
  closed: "disconnected",
  failed: "disconnected",
};
