import type { ConnectionState } from "@priemskiyyy/simulcast";
import type { ProviderState } from "provider-sdk";

export const CONNECTION_STATES = {
  connecting: "connecting",
  open: "connected",
  reconnecting: "connecting",
  failed: "disconnected",
} satisfies Record<ProviderState, ConnectionState>;
